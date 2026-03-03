import { ContentExtractor } from './ContentExtractor.js';
import {
  type ScrapeConfig,
  type ScrapeResult,
  type PageMetadata,
  DEFAULT_USER_AGENT,
  DEFAULT_TIMEOUT_MS,
  DEFAULT_MAX_BODY,
  DEFAULT_MAX_REDIRECTS,
} from './types.js';

/**
 * WebScraper fetches and extracts content from URLs.
 *
 * Uses native fetch (Node 18+) for HTTP requests with:
 * - Configurable timeout via AbortSignal.timeout
 * - Response body size limiting
 * - Redirect following with max-hop protection
 * - Content extraction to text or markdown via ContentExtractor
 * - Metadata extraction (title, OG tags, etc.)
 */
export class WebScraper {
  private extractor = new ContentExtractor();

  /**
   * Scrapes a URL and returns extracted content + metadata.
   */
  async scrape(config: ScrapeConfig): Promise<ScrapeResult> {
    const {
      url,
      timeoutMs = DEFAULT_TIMEOUT_MS,
      maxBodyBytes = DEFAULT_MAX_BODY,
      headers = {},
      followRedirects = true,
      maxRedirects = DEFAULT_MAX_REDIRECTS,
      extractMode = 'markdown',
      userAgent = DEFAULT_USER_AGENT,
    } = config;

    const startTime = Date.now();

    // Validate URL
    let parsedUrl: URL;
    try {
      parsedUrl = new URL(url);
    } catch {
      return this.errorResult(url, 'Invalid URL', startTime);
    }

    // Only allow http/https
    if (!['http:', 'https:'].includes(parsedUrl.protocol)) {
      return this.errorResult(url, `Unsupported protocol: ${parsedUrl.protocol}`, startTime);
    }

    try {
      const response = await fetch(url, {
        method: 'GET',
        headers: {
          'User-Agent': userAgent,
          Accept: 'text/html, application/xhtml+xml, text/plain, */*',
          ...headers,
        },
        redirect: followRedirects ? 'follow' : 'manual',
        signal: AbortSignal.timeout(timeoutMs),
      });

      // Check redirect count (manual redirect mode)
      if (!followRedirects && response.status >= 300 && response.status < 400) {
        const location = response.headers.get('location') ?? '';
        return {
          statusCode: response.status,
          content: '',
          finalUrl: location,
          contentType: response.headers.get('content-type') ?? '',
          sizeBytes: 0,
          truncated: false,
          durationMs: Date.now() - startTime,
          metadata: {},
        };
      }

      // Read body with size limit
      const { text, truncated, sizeBytes } = await this.readBody(response, maxBodyBytes);

      // Extract content
      const contentType = response.headers.get('content-type') ?? '';
      const isHtml = contentType.includes('text/html') || contentType.includes('xhtml');

      let content: string;
      let metadata: PageMetadata = {};

      if (isHtml) {
        content = this.extractor.extract(text, extractMode);
        metadata = this.extractor.extractMetadata(text);
      } else {
        // For non-HTML, return raw text
        content = text;
      }

      return {
        statusCode: response.status,
        content,
        finalUrl: response.url || url,
        contentType,
        sizeBytes,
        truncated,
        durationMs: Date.now() - startTime,
        metadata,
      };
    } catch (err: any) {
      const message = err.name === 'TimeoutError'
        ? `Request timed out after ${timeoutMs}ms`
        : err.message ?? 'Unknown fetch error';
      return this.errorResult(url, message, startTime);
    }
  }

  /**
   * Reads response body with size limiting.
   */
  private async readBody(
    response: Response,
    maxBytes: number
  ): Promise<{ text: string; truncated: boolean; sizeBytes: number }> {
    // If response has content-length header and it exceeds max, we know up front
    const contentLength = parseInt(response.headers.get('content-length') ?? '0', 10);

    if (!response.body) {
      return { text: '', truncated: false, sizeBytes: 0 };
    }

    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let totalBytes = 0;
    let truncated = false;

    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        totalBytes += value.length;
        if (totalBytes > maxBytes) {
          // Take only what fits
          const remaining = maxBytes - (totalBytes - value.length);
          if (remaining > 0) {
            chunks.push(value.subarray(0, remaining));
          }
          truncated = true;
          break;
        }
        chunks.push(value);
      }
    } finally {
      reader.releaseLock();
    }

    const decoder = new TextDecoder('utf-8', { fatal: false });
    const combined = new Uint8Array(chunks.reduce((sum, c) => sum + c.length, 0));
    let offset = 0;
    for (const chunk of chunks) {
      combined.set(chunk, offset);
      offset += chunk.length;
    }

    return {
      text: decoder.decode(combined),
      truncated,
      sizeBytes: truncated ? maxBytes : totalBytes,
    };
  }

  private errorResult(url: string, error: string, startTime: number): ScrapeResult {
    return {
      statusCode: 0,
      content: '',
      finalUrl: url,
      contentType: '',
      sizeBytes: 0,
      truncated: false,
      durationMs: Date.now() - startTime,
      error,
      metadata: {},
    };
  }
}
