export interface ScrapeConfig {
  /** Target URL to scrape. */
  url: string;
  /** Request timeout in milliseconds. Default: 15000. */
  timeoutMs?: number;
  /** Maximum response body size in bytes. Default: 5MB. */
  maxBodyBytes?: number;
  /** Custom headers to send with the request. */
  headers?: Record<string, string>;
  /** Whether to follow redirects. Default: true. */
  followRedirects?: boolean;
  /** Maximum number of redirects to follow. Default: 5. */
  maxRedirects?: number;
  /** Extract mode: raw HTML, text-only, or markdown. Default: 'markdown'. */
  extractMode?: ExtractMode;
  /** CSS selectors to extract specific elements (applied before conversion). */
  selectors?: string[];
  /** User-Agent string. Default: standard bot identifier. */
  userAgent?: string;
}

export type ExtractMode = 'html' | 'text' | 'markdown';

export interface ScrapeResult {
  /** HTTP status code (0 if request failed before response). */
  statusCode: number;
  /** Extracted content in the requested format. */
  content: string;
  /** Final URL after redirects. */
  finalUrl: string;
  /** Content-Type header from the response. */
  contentType: string;
  /** Response size in bytes. */
  sizeBytes: number;
  /** Whether the response was truncated due to maxBodyBytes. */
  truncated: boolean;
  /** Duration of the request in milliseconds. */
  durationMs: number;
  /** Error message if the request failed. */
  error?: string;
  /** Extracted metadata (title, description, etc.). */
  metadata: PageMetadata;
}

export interface PageMetadata {
  title?: string;
  description?: string;
  author?: string;
  canonical?: string;
  ogImage?: string;
}

export const DEFAULT_USER_AGENT = 'SpecNode-Scraper/1.0 (+https://specnode.dev/bot)';
export const DEFAULT_TIMEOUT_MS = 15_000;
export const DEFAULT_MAX_BODY = 5_242_880; // 5 MB
export const DEFAULT_MAX_REDIRECTS = 5;
