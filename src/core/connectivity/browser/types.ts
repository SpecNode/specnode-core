export type BrowserSessionStatus = 'idle' | 'navigating' | 'ready' | 'closed' | 'error';

export interface BrowserConfig {
  /** Whether to run in headless mode. Default: true. */
  headless?: boolean;
  /** Viewport width in pixels. Default: 1280. */
  viewportWidth?: number;
  /** Viewport height in pixels. Default: 720. */
  viewportHeight?: number;
  /** Default navigation timeout in milliseconds. Default: 30000. */
  navigationTimeoutMs?: number;
  /** Default action timeout in milliseconds. Default: 5000. */
  actionTimeoutMs?: number;
  /** User-Agent override. */
  userAgent?: string;
  /** Extra HTTP headers sent with every request. */
  extraHeaders?: Record<string, string>;
  /** Whether to block images for faster loading. Default: false. */
  blockImages?: boolean;
  /** Proxy URL (e.g., http://proxy:8080). */
  proxy?: string;
}

export type BrowserActionType =
  | 'navigate'
  | 'click'
  | 'type'
  | 'select'
  | 'scroll'
  | 'wait'
  | 'screenshot'
  | 'evaluate'
  | 'extract';

export interface BrowserAction {
  type: BrowserActionType;
  /** URL for navigate, selector for click/type/select/extract, JS for evaluate. */
  target: string;
  /** Value for type/select actions, scroll amount for scroll. */
  value?: string;
  /** Timeout override for this action in milliseconds. */
  timeoutMs?: number;
  /** Description for logging. */
  description?: string;
}

export interface BrowserActionResult {
  action: BrowserAction;
  success: boolean;
  /** Extracted text, evaluated result, or screenshot path. */
  data?: string;
  /** Error message if success is false. */
  error?: string;
  /** Duration of this action in milliseconds. */
  durationMs: number;
  /** Page URL after the action. */
  currentUrl?: string;
}

export interface BrowserSession {
  id: string;
  status: BrowserSessionStatus;
  config: BrowserConfig;
  currentUrl?: string;
  title?: string;
  actionCount: number;
  createdAt: string;
  lastActionAt?: string;
}

export interface PageContent {
  url: string;
  title: string;
  /** Full text content of the page. */
  text: string;
  /** Selected elements matching a CSS selector. */
  elements?: ExtractedElement[];
}

export interface ExtractedElement {
  selector: string;
  text: string;
  attributes: Record<string, string>;
  tagName: string;
}

export const DEFAULT_VIEWPORT = { width: 1280, height: 720 };
export const DEFAULT_NAVIGATION_TIMEOUT_MS = 30_000;
export const DEFAULT_ACTION_TIMEOUT_MS = 5_000;
