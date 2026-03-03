import { EventEmitter } from 'events';
import { randomUUID } from 'crypto';
import type {
  BrowserConfig,
  BrowserAction,
  BrowserActionResult,
  BrowserSession,
  BrowserSessionStatus,
  PageContent,
} from './types.js';
import {
  DEFAULT_VIEWPORT,
  DEFAULT_NAVIGATION_TIMEOUT_MS,
  DEFAULT_ACTION_TIMEOUT_MS,
} from './types.js';

/**
 * BrowserDriver abstracts the actual browser backend (Puppeteer, Playwright, etc.).
 * Injected at construction to keep BrowserController transport-agnostic.
 */
export interface BrowserDriver {
  launch(config: BrowserConfig): Promise<void>;
  close(): Promise<void>;
  navigate(url: string, timeoutMs: number): Promise<{ url: string; title: string }>;
  click(selector: string, timeoutMs: number): Promise<void>;
  type(selector: string, text: string, timeoutMs: number): Promise<void>;
  select(selector: string, value: string, timeoutMs: number): Promise<void>;
  scroll(direction: string, amount: number): Promise<void>;
  waitForSelector(selector: string, timeoutMs: number): Promise<void>;
  screenshot(path?: string): Promise<string>;
  evaluate(script: string): Promise<string>;
  extractText(selector?: string): Promise<string>;
  getUrl(): Promise<string>;
  getTitle(): Promise<string>;
}

/**
 * BrowserController manages browser automation sessions with:
 * - Session lifecycle (create, use, close)
 * - Action execution with per-action timeout
 * - Action history and replay capability
 * - Event emission for progress tracking
 * - Page content extraction
 *
 * The controller is backend-agnostic — actual browser commands are
 * provided by a BrowserDriver injected at construction.
 */
export class BrowserController extends EventEmitter {
  private driver: BrowserDriver;
  private session: BrowserSession | null = null;
  private actionHistory: BrowserActionResult[] = [];
  private readonly maxHistory: number;

  constructor(driver: BrowserDriver, options?: { maxHistory?: number }) {
    super();
    this.driver = driver;
    this.maxHistory = options?.maxHistory ?? 200;
  }

  /** Returns the current session, or null if no session is active. */
  getSession(): BrowserSession | null {
    return this.session;
  }

  /** Returns the action history for the current session. */
  getActionHistory(): ReadonlyArray<BrowserActionResult> {
    return this.actionHistory;
  }

  /**
   * Launches a new browser session with the given configuration.
   */
  async launch(config: BrowserConfig = {}): Promise<BrowserSession> {
    if (this.session && this.session.status !== 'closed') {
      await this.close();
    }

    const normalizedConfig: BrowserConfig = {
      headless: config.headless ?? true,
      viewportWidth: config.viewportWidth ?? DEFAULT_VIEWPORT.width,
      viewportHeight: config.viewportHeight ?? DEFAULT_VIEWPORT.height,
      navigationTimeoutMs: config.navigationTimeoutMs ?? DEFAULT_NAVIGATION_TIMEOUT_MS,
      actionTimeoutMs: config.actionTimeoutMs ?? DEFAULT_ACTION_TIMEOUT_MS,
      ...config,
    };

    this.session = {
      id: randomUUID(),
      status: 'idle',
      config: normalizedConfig,
      actionCount: 0,
      createdAt: new Date().toISOString(),
    };

    try {
      await this.driver.launch(normalizedConfig);
      this.session.status = 'ready';
      this.emit('session:launched', { id: this.session.id });
    } catch (err: any) {
      this.session.status = 'error';
      this.emit('session:error', { id: this.session.id, error: err.message });
      throw err;
    }

    return this.session;
  }

  /**
   * Executes a single browser action.
   */
  async executeAction(action: BrowserAction): Promise<BrowserActionResult> {
    if (!this.session || this.session.status === 'closed') {
      return {
        action,
        success: false,
        error: 'No active browser session',
        durationMs: 0,
      };
    }

    const timeoutMs = action.timeoutMs ??
      (action.type === 'navigate'
        ? this.session.config.navigationTimeoutMs ?? DEFAULT_NAVIGATION_TIMEOUT_MS
        : this.session.config.actionTimeoutMs ?? DEFAULT_ACTION_TIMEOUT_MS);

    const startTime = Date.now();
    this.emit('action:started', { action, sessionId: this.session.id });

    try {
      let data: string | undefined;

      switch (action.type) {
        case 'navigate': {
          this.session.status = 'navigating';
          const nav = await this.driver.navigate(action.target, timeoutMs);
          this.session.currentUrl = nav.url;
          this.session.title = nav.title;
          this.session.status = 'ready';
          data = nav.url;
          break;
        }
        case 'click':
          await this.driver.click(action.target, timeoutMs);
          break;
        case 'type':
          await this.driver.type(action.target, action.value ?? '', timeoutMs);
          break;
        case 'select':
          await this.driver.select(action.target, action.value ?? '', timeoutMs);
          break;
        case 'scroll': {
          const amount = parseInt(action.value ?? '500', 10);
          await this.driver.scroll(action.target, amount);
          break;
        }
        case 'wait':
          await this.driver.waitForSelector(action.target, timeoutMs);
          break;
        case 'screenshot':
          data = await this.driver.screenshot(action.target || undefined);
          break;
        case 'evaluate':
          data = await this.driver.evaluate(action.target);
          break;
        case 'extract':
          data = await this.driver.extractText(action.target || undefined);
          break;
        default:
          throw new Error(`Unknown action type: ${action.type}`);
      }

      const currentUrl = await this.driver.getUrl().catch(() => this.session?.currentUrl);
      this.session.actionCount++;
      this.session.lastActionAt = new Date().toISOString();

      const result: BrowserActionResult = {
        action,
        success: true,
        data,
        durationMs: Date.now() - startTime,
        currentUrl,
      };

      this.recordAction(result);
      this.emit('action:completed', result);
      return result;
    } catch (err: any) {
      if (this.session.status === 'navigating') {
        this.session.status = 'ready';
      }

      const result: BrowserActionResult = {
        action,
        success: false,
        error: err.message ?? 'Unknown error',
        durationMs: Date.now() - startTime,
        currentUrl: this.session.currentUrl,
      };

      this.recordAction(result);
      this.emit('action:failed', result);
      return result;
    }
  }

  /**
   * Executes a sequence of actions, stopping on first failure.
   */
  async executeActions(actions: BrowserAction[]): Promise<BrowserActionResult[]> {
    const results: BrowserActionResult[] = [];
    for (const action of actions) {
      const result = await this.executeAction(action);
      results.push(result);
      if (!result.success) break;
    }
    return results;
  }

  /**
   * Extracts the full page content.
   */
  async getPageContent(): Promise<PageContent | null> {
    if (!this.session || this.session.status === 'closed') return null;

    try {
      const [url, title, text] = await Promise.all([
        this.driver.getUrl(),
        this.driver.getTitle(),
        this.driver.extractText(),
      ]);

      return { url, title, text };
    } catch {
      return null;
    }
  }

  /**
   * Closes the current browser session.
   */
  async close(): Promise<void> {
    if (!this.session || this.session.status === 'closed') return;

    try {
      await this.driver.close();
    } finally {
      this.session.status = 'closed';
      this.emit('session:closed', { id: this.session.id });
    }
  }

  private recordAction(result: BrowserActionResult): void {
    this.actionHistory.push(result);
    if (this.actionHistory.length > this.maxHistory) {
      this.actionHistory.shift();
    }
  }
}
