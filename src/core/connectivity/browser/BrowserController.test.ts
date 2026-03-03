import { describe, it, expect, vi, beforeEach } from 'vitest';
import { BrowserController, type BrowserDriver } from './BrowserController.js';
import type { BrowserAction } from './types.js';

vi.mock('crypto', () => ({
  randomUUID: () => 'browser-session-uuid',
}));

beforeEach(() => {
  vi.clearAllMocks();
});

// ---------------------------------------------------------------------------
// Mock driver
// ---------------------------------------------------------------------------

function mockDriver(overrides: Partial<BrowserDriver> = {}): BrowserDriver {
  return {
    launch: vi.fn().mockResolvedValue(undefined),
    close: vi.fn().mockResolvedValue(undefined),
    navigate: vi.fn().mockResolvedValue({ url: 'https://example.com', title: 'Example' }),
    click: vi.fn().mockResolvedValue(undefined),
    type: vi.fn().mockResolvedValue(undefined),
    select: vi.fn().mockResolvedValue(undefined),
    scroll: vi.fn().mockResolvedValue(undefined),
    waitForSelector: vi.fn().mockResolvedValue(undefined),
    screenshot: vi.fn().mockResolvedValue('/tmp/screenshot.png'),
    evaluate: vi.fn().mockResolvedValue('42'),
    extractText: vi.fn().mockResolvedValue('Page text content'),
    getUrl: vi.fn().mockResolvedValue('https://example.com'),
    getTitle: vi.fn().mockResolvedValue('Example'),
    ...overrides,
  };
}

// ---------------------------------------------------------------------------
// Session lifecycle
// ---------------------------------------------------------------------------

describe('BrowserController — session lifecycle', () => {
  it('launches a session', async () => {
    const driver = mockDriver();
    const controller = new BrowserController(driver);
    const session = await controller.launch();

    expect(session.id).toBe('browser-session-uuid');
    expect(session.status).toBe('ready');
    expect(session.actionCount).toBe(0);
    expect(driver.launch).toHaveBeenCalled();
  });

  it('applies default config values', async () => {
    const driver = mockDriver();
    const controller = new BrowserController(driver);
    const session = await controller.launch();

    expect(session.config.headless).toBe(true);
    expect(session.config.viewportWidth).toBe(1280);
    expect(session.config.viewportHeight).toBe(720);
  });

  it('closes session', async () => {
    const driver = mockDriver();
    const controller = new BrowserController(driver);
    await controller.launch();
    await controller.close();

    const session = controller.getSession();
    expect(session?.status).toBe('closed');
    expect(driver.close).toHaveBeenCalled();
  });

  it('close on already-closed is no-op', async () => {
    const driver = mockDriver();
    const controller = new BrowserController(driver);
    await controller.launch();
    await controller.close();
    await controller.close(); // second call
    expect(driver.close).toHaveBeenCalledTimes(1);
  });

  it('emits session:launched event', async () => {
    const driver = mockDriver();
    const controller = new BrowserController(driver);
    const handler = vi.fn();
    controller.on('session:launched', handler);
    await controller.launch();
    expect(handler).toHaveBeenCalledWith({ id: 'browser-session-uuid' });
  });

  it('emits session:closed event', async () => {
    const driver = mockDriver();
    const controller = new BrowserController(driver);
    const handler = vi.fn();
    controller.on('session:closed', handler);
    await controller.launch();
    await controller.close();
    expect(handler).toHaveBeenCalled();
  });

  it('handles launch failure', async () => {
    const driver = mockDriver({ launch: vi.fn().mockRejectedValue(new Error('Browser not found')) });
    const controller = new BrowserController(driver);
    await expect(controller.launch()).rejects.toThrow('Browser not found');
    expect(controller.getSession()?.status).toBe('error');
  });

  it('auto-closes previous session on re-launch', async () => {
    const driver = mockDriver();
    const controller = new BrowserController(driver);
    await controller.launch();
    await controller.launch();
    expect(driver.close).toHaveBeenCalledTimes(1);
  });
});

// ---------------------------------------------------------------------------
// Action execution
// ---------------------------------------------------------------------------

describe('BrowserController — actions', () => {
  it('navigate action', async () => {
    const driver = mockDriver();
    const controller = new BrowserController(driver);
    await controller.launch();

    const result = await controller.executeAction({ type: 'navigate', target: 'https://example.com' });
    expect(result.success).toBe(true);
    expect(result.data).toBe('https://example.com');
    expect(driver.navigate).toHaveBeenCalledWith('https://example.com', 30000);
  });

  it('click action', async () => {
    const driver = mockDriver();
    const controller = new BrowserController(driver);
    await controller.launch();

    const result = await controller.executeAction({ type: 'click', target: '#button' });
    expect(result.success).toBe(true);
    expect(driver.click).toHaveBeenCalledWith('#button', 5000);
  });

  it('type action', async () => {
    const driver = mockDriver();
    const controller = new BrowserController(driver);
    await controller.launch();

    const result = await controller.executeAction({ type: 'type', target: '#input', value: 'hello' });
    expect(result.success).toBe(true);
    expect(driver.type).toHaveBeenCalledWith('#input', 'hello', 5000);
  });

  it('select action', async () => {
    const driver = mockDriver();
    const controller = new BrowserController(driver);
    await controller.launch();

    const result = await controller.executeAction({ type: 'select', target: '#dropdown', value: 'opt1' });
    expect(result.success).toBe(true);
    expect(driver.select).toHaveBeenCalledWith('#dropdown', 'opt1', 5000);
  });

  it('scroll action', async () => {
    const driver = mockDriver();
    const controller = new BrowserController(driver);
    await controller.launch();

    const result = await controller.executeAction({ type: 'scroll', target: 'down', value: '300' });
    expect(result.success).toBe(true);
    expect(driver.scroll).toHaveBeenCalledWith('down', 300);
  });

  it('wait action', async () => {
    const driver = mockDriver();
    const controller = new BrowserController(driver);
    await controller.launch();

    const result = await controller.executeAction({ type: 'wait', target: '.loaded' });
    expect(result.success).toBe(true);
    expect(driver.waitForSelector).toHaveBeenCalled();
  });

  it('screenshot action', async () => {
    const driver = mockDriver();
    const controller = new BrowserController(driver);
    await controller.launch();

    const result = await controller.executeAction({ type: 'screenshot', target: '/tmp/shot.png' });
    expect(result.success).toBe(true);
    expect(result.data).toBe('/tmp/screenshot.png');
  });

  it('evaluate action', async () => {
    const driver = mockDriver();
    const controller = new BrowserController(driver);
    await controller.launch();

    const result = await controller.executeAction({ type: 'evaluate', target: 'document.title' });
    expect(result.success).toBe(true);
    expect(result.data).toBe('42');
  });

  it('extract action', async () => {
    const driver = mockDriver();
    const controller = new BrowserController(driver);
    await controller.launch();

    const result = await controller.executeAction({ type: 'extract', target: '.content' });
    expect(result.success).toBe(true);
    expect(result.data).toBe('Page text content');
  });

  it('returns error without active session', async () => {
    const driver = mockDriver();
    const controller = new BrowserController(driver);
    const result = await controller.executeAction({ type: 'click', target: '#btn' });
    expect(result.success).toBe(false);
    expect(result.error).toContain('No active browser session');
  });

  it('handles action failure gracefully', async () => {
    const driver = mockDriver({ click: vi.fn().mockRejectedValue(new Error('Element not found')) });
    const controller = new BrowserController(driver);
    await controller.launch();

    const result = await controller.executeAction({ type: 'click', target: '#missing' });
    expect(result.success).toBe(false);
    expect(result.error).toBe('Element not found');
  });

  it('increments actionCount on success', async () => {
    const driver = mockDriver();
    const controller = new BrowserController(driver);
    await controller.launch();
    await controller.executeAction({ type: 'click', target: '#a' });
    await controller.executeAction({ type: 'click', target: '#b' });
    expect(controller.getSession()?.actionCount).toBe(2);
  });

  it('emits action:started and action:completed', async () => {
    const driver = mockDriver();
    const controller = new BrowserController(driver);
    const started = vi.fn();
    const completed = vi.fn();
    controller.on('action:started', started);
    controller.on('action:completed', completed);
    await controller.launch();
    await controller.executeAction({ type: 'click', target: '#btn' });
    expect(started).toHaveBeenCalled();
    expect(completed).toHaveBeenCalled();
  });

  it('emits action:failed on error', async () => {
    const driver = mockDriver({ click: vi.fn().mockRejectedValue(new Error('fail')) });
    const controller = new BrowserController(driver);
    const failed = vi.fn();
    controller.on('action:failed', failed);
    await controller.launch();
    await controller.executeAction({ type: 'click', target: '#x' });
    expect(failed).toHaveBeenCalled();
  });

  it('uses custom timeout per action', async () => {
    const driver = mockDriver();
    const controller = new BrowserController(driver);
    await controller.launch();
    await controller.executeAction({ type: 'click', target: '#btn', timeoutMs: 999 });
    expect(driver.click).toHaveBeenCalledWith('#btn', 999);
  });
});

// ---------------------------------------------------------------------------
// executeActions (batch)
// ---------------------------------------------------------------------------

describe('BrowserController — executeActions', () => {
  it('executes sequence and stops on failure', async () => {
    const driver = mockDriver({
      click: vi.fn()
        .mockResolvedValueOnce(undefined)
        .mockRejectedValueOnce(new Error('not found')),
    });
    const controller = new BrowserController(driver);
    await controller.launch();

    const actions: BrowserAction[] = [
      { type: 'click', target: '#a' },
      { type: 'click', target: '#b' },
      { type: 'click', target: '#c' },
    ];
    const results = await controller.executeActions(actions);
    expect(results).toHaveLength(2);
    expect(results[0].success).toBe(true);
    expect(results[1].success).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Page content
// ---------------------------------------------------------------------------

describe('BrowserController — getPageContent', () => {
  it('returns page content when session is active', async () => {
    const driver = mockDriver();
    const controller = new BrowserController(driver);
    await controller.launch();

    const content = await controller.getPageContent();
    expect(content).toBeDefined();
    expect(content!.url).toBe('https://example.com');
    expect(content!.title).toBe('Example');
    expect(content!.text).toBe('Page text content');
  });

  it('returns null without active session', async () => {
    const driver = mockDriver();
    const controller = new BrowserController(driver);
    const content = await controller.getPageContent();
    expect(content).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// Action history
// ---------------------------------------------------------------------------

describe('BrowserController — action history', () => {
  it('records action results', async () => {
    const driver = mockDriver();
    const controller = new BrowserController(driver);
    await controller.launch();
    await controller.executeAction({ type: 'click', target: '#a' });
    await controller.executeAction({ type: 'click', target: '#b' });
    expect(controller.getActionHistory()).toHaveLength(2);
  });

  it('respects maxHistory', async () => {
    const driver = mockDriver();
    const controller = new BrowserController(driver, { maxHistory: 2 });
    await controller.launch();
    await controller.executeAction({ type: 'click', target: '#a' });
    await controller.executeAction({ type: 'click', target: '#b' });
    await controller.executeAction({ type: 'click', target: '#c' });
    expect(controller.getActionHistory()).toHaveLength(2);
  });
});
