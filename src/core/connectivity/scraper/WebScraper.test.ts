import { describe, it, expect, vi, beforeEach } from 'vitest';
import { ContentExtractor } from './ContentExtractor.js';
import { WebScraper } from './WebScraper.js';

// ---------------------------------------------------------------------------
// ContentExtractor (pure, no mocks needed)
// ---------------------------------------------------------------------------

describe('ContentExtractor', () => {
  const extractor = new ContentExtractor();

  describe('extract — text mode', () => {
    it('strips all HTML tags', () => {
      const text = extractor.extract('<p>Hello <b>world</b></p>', 'text');
      expect(text).toBe('Hello world');
    });

    it('removes script and style blocks', () => {
      const html = '<p>Content</p><script>alert(1)</script><style>.x{}</style><p>More</p>';
      const text = extractor.extract(html, 'text');
      expect(text).not.toContain('alert');
      expect(text).not.toContain('.x');
      expect(text).toContain('Content');
      expect(text).toContain('More');
    });

    it('converts block elements to newlines', () => {
      const text = extractor.extract('<div>A</div><div>B</div>', 'text');
      expect(text).toContain('A');
      expect(text).toContain('B');
    });

    it('decodes HTML entities', () => {
      const text = extractor.extract('&amp; &lt; &gt; &quot; &#39;', 'text');
      expect(text).toBe('& < > " \'');
    });

    it('handles numeric entities', () => {
      const text = extractor.extract('&#169; &#x2764;', 'text');
      expect(text).toBe('\u00A9 \u2764');
    });
  });

  describe('extract — markdown mode', () => {
    it('converts headings', () => {
      const md = extractor.extract('<h1>Title</h1><h2>Sub</h2>', 'markdown');
      expect(md).toContain('# Title');
      expect(md).toContain('## Sub');
    });

    it('converts links', () => {
      const md = extractor.extract('<a href="https://example.com">Click</a>', 'markdown');
      expect(md).toContain('[Click](https://example.com)');
    });

    it('converts bold and italic', () => {
      const md = extractor.extract('<strong>bold</strong> <em>italic</em>', 'markdown');
      expect(md).toContain('**bold**');
      expect(md).toContain('*italic*');
    });

    it('converts inline code', () => {
      const md = extractor.extract('Use <code>npm install</code>', 'markdown');
      expect(md).toContain('`npm install`');
    });

    it('converts code blocks', () => {
      const md = extractor.extract('<pre>const x = 1;</pre>', 'markdown');
      expect(md).toContain('```');
      expect(md).toContain('const x = 1;');
    });

    it('converts list items', () => {
      const md = extractor.extract('<ul><li>One</li><li>Two</li></ul>', 'markdown');
      expect(md).toContain('- One');
      expect(md).toContain('- Two');
    });
  });

  describe('extract — html mode', () => {
    it('returns raw HTML unchanged', () => {
      const html = '<p>Hello <b>world</b></p>';
      expect(extractor.extract(html, 'html')).toBe(html);
    });
  });

  describe('extractMetadata', () => {
    it('extracts title', () => {
      const meta = extractor.extractMetadata('<html><head><title>My Page</title></head></html>');
      expect(meta.title).toBe('My Page');
    });

    it('extracts meta description', () => {
      const meta = extractor.extractMetadata('<meta name="description" content="A great page">');
      expect(meta.description).toBe('A great page');
    });

    it('extracts OG image', () => {
      const meta = extractor.extractMetadata('<meta property="og:image" content="https://img.example.com/pic.jpg">');
      expect(meta.ogImage).toBe('https://img.example.com/pic.jpg');
    });

    it('extracts canonical URL', () => {
      const meta = extractor.extractMetadata('<link rel="canonical" href="https://example.com/page">');
      expect(meta.canonical).toBe('https://example.com/page');
    });

    it('extracts author', () => {
      const meta = extractor.extractMetadata('<meta name="author" content="John Doe">');
      expect(meta.author).toBe('John Doe');
    });

    it('returns empty metadata for minimal HTML', () => {
      const meta = extractor.extractMetadata('<html><body>Hello</body></html>');
      expect(meta.title).toBeUndefined();
      expect(meta.description).toBeUndefined();
    });
  });
});

// ---------------------------------------------------------------------------
// WebScraper (mocked fetch)
// ---------------------------------------------------------------------------

describe('WebScraper', () => {
  const scraper = new WebScraper();

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  function mockFetch(body: string, options: { status?: number; contentType?: string; url?: string } = {}) {
    const { status = 200, contentType = 'text/html', url = 'https://example.com' } = options;
    const encoder = new TextEncoder();
    const encoded = encoder.encode(body);

    const stream = new ReadableStream({
      start(controller) {
        controller.enqueue(encoded);
        controller.close();
      },
    });

    vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      status,
      url,
      headers: new Headers({
        'content-type': contentType,
        'content-length': String(encoded.length),
      }),
      body: stream,
    } as Response);
  }

  it('scrapes HTML and extracts markdown content', async () => {
    mockFetch('<html><head><title>Test</title></head><body><h1>Hello</h1><p>World</p></body></html>');
    const result = await scraper.scrape({ url: 'https://example.com' });
    expect(result.statusCode).toBe(200);
    expect(result.content).toContain('# Hello');
    expect(result.content).toContain('World');
    expect(result.metadata.title).toBe('Test');
    expect(result.truncated).toBe(false);
  });

  it('extracts text when extractMode is text', async () => {
    mockFetch('<p>Hello <b>World</b></p>');
    const result = await scraper.scrape({ url: 'https://example.com', extractMode: 'text' });
    expect(result.content).toBe('Hello World');
  });

  it('returns raw HTML when extractMode is html', async () => {
    const html = '<p>Hello</p>';
    mockFetch(html);
    const result = await scraper.scrape({ url: 'https://example.com', extractMode: 'html' });
    expect(result.content).toBe(html);
  });

  it('returns error for invalid URL', async () => {
    const result = await scraper.scrape({ url: 'not-a-url' });
    expect(result.statusCode).toBe(0);
    expect(result.error).toContain('Invalid URL');
  });

  it('returns error for unsupported protocol', async () => {
    const result = await scraper.scrape({ url: 'ftp://example.com/file' });
    expect(result.statusCode).toBe(0);
    expect(result.error).toContain('Unsupported protocol');
  });

  it('handles fetch errors gracefully', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('Network error'));
    const result = await scraper.scrape({ url: 'https://example.com' });
    expect(result.statusCode).toBe(0);
    expect(result.error).toBe('Network error');
  });

  it('handles timeout errors', async () => {
    const err = new DOMException('The operation was aborted', 'TimeoutError');
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(err);
    const result = await scraper.scrape({ url: 'https://example.com', timeoutMs: 100 });
    expect(result.statusCode).toBe(0);
    expect(result.error).toContain('timed out');
  });

  it('truncates response beyond maxBodyBytes', async () => {
    const bigBody = '<p>' + 'x'.repeat(10000) + '</p>';
    mockFetch(bigBody);
    const result = await scraper.scrape({ url: 'https://example.com', maxBodyBytes: 500 });
    expect(result.truncated).toBe(true);
    expect(result.sizeBytes).toBe(500);
  });

  it('returns plain text for non-HTML content types', async () => {
    mockFetch('{"key":"value"}', { contentType: 'application/json' });
    const result = await scraper.scrape({ url: 'https://example.com/api' });
    expect(result.content).toBe('{"key":"value"}');
  });

  it('tracks durationMs', async () => {
    mockFetch('<p>Fast</p>');
    const result = await scraper.scrape({ url: 'https://example.com' });
    expect(result.durationMs).toBeGreaterThanOrEqual(0);
  });

  it('reports final URL', async () => {
    mockFetch('<p>Hello</p>', { url: 'https://example.com/final' });
    const result = await scraper.scrape({ url: 'https://example.com' });
    expect(result.finalUrl).toBe('https://example.com/final');
  });
});
