import type { ExtractMode, PageMetadata } from './types.js';

/**
 * ContentExtractor converts raw HTML into text or markdown.
 *
 * Uses regex-based extraction (no DOM dependency) suitable for
 * server-side use without jsdom or cheerio. Handles:
 * - Tag stripping with whitespace normalization
 * - Block element to paragraph conversion
 * - Link extraction for markdown mode
 * - Meta tag parsing for title/description/OG data
 */
export class ContentExtractor {
  /**
   * Extracts content from HTML string in the specified format.
   */
  extract(html: string, mode: ExtractMode): string {
    if (mode === 'html') return html;
    if (mode === 'text') return this.toText(html);
    return this.toMarkdown(html);
  }

  /**
   * Parses metadata from HTML <head> content.
   */
  extractMetadata(html: string): PageMetadata {
    const meta: PageMetadata = {};

    // Title
    const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    if (titleMatch) meta.title = this.decodeEntities(titleMatch[1].trim());

    // Meta tags
    const metaTags = html.matchAll(/<meta\s+([^>]+)\/?>/gi);
    for (const match of metaTags) {
      const attrs = match[1];
      const name = this.getAttr(attrs, 'name') ?? this.getAttr(attrs, 'property');
      const content = this.getAttr(attrs, 'content');
      if (!name || !content) continue;

      switch (name.toLowerCase()) {
        case 'description':
        case 'og:description':
          if (!meta.description) meta.description = content;
          break;
        case 'author':
          meta.author = content;
          break;
        case 'og:image':
          meta.ogImage = content;
          break;
      }
    }

    // Canonical
    const canonicalMatch = html.match(/<link\s+[^>]*rel=["']canonical["'][^>]*href=["']([^"']+)["']/i);
    if (canonicalMatch) meta.canonical = canonicalMatch[1];

    return meta;
  }

  /** Strips HTML tags and normalizes whitespace to plain text. */
  private toText(html: string): string {
    let text = html;

    // Remove script and style blocks entirely
    text = text.replace(/<script[\s\S]*?<\/script>/gi, '');
    text = text.replace(/<style[\s\S]*?<\/style>/gi, '');
    text = text.replace(/<noscript[\s\S]*?<\/noscript>/gi, '');

    // Convert block elements to newlines
    text = text.replace(/<\/?(p|div|br|hr|h[1-6]|li|tr|blockquote|pre|section|article|header|footer|nav|main|aside)[^>]*\/?>/gi, '\n');

    // Strip remaining tags
    text = text.replace(/<[^>]+>/g, '');

    // Decode HTML entities
    text = this.decodeEntities(text);

    // Normalize whitespace
    text = text.replace(/[ \t]+/g, ' ');
    text = text.replace(/\n\s*\n\s*\n/g, '\n\n');
    text = text.trim();

    return text;
  }

  /** Converts HTML to simplified markdown. */
  private toMarkdown(html: string): string {
    let md = html;

    // Remove script/style/noscript
    md = md.replace(/<script[\s\S]*?<\/script>/gi, '');
    md = md.replace(/<style[\s\S]*?<\/style>/gi, '');
    md = md.replace(/<noscript[\s\S]*?<\/noscript>/gi, '');

    // Headings
    for (let i = 1; i <= 6; i++) {
      const prefix = '#'.repeat(i);
      md = md.replace(
        new RegExp(`<h${i}[^>]*>([\\s\\S]*?)<\\/h${i}>`, 'gi'),
        `\n${prefix} $1\n`
      );
    }

    // Links
    md = md.replace(/<a\s+[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi, '[$2]($1)');

    // Images
    md = md.replace(/<img\s+[^>]*src=["']([^"']+)["'][^>]*alt=["']([^"']*?)["'][^>]*\/?>/gi, '![$2]($1)');
    md = md.replace(/<img\s+[^>]*src=["']([^"']+)["'][^>]*\/?>/gi, '![]($1)');

    // Bold / italic
    md = md.replace(/<(strong|b)[^>]*>([\s\S]*?)<\/\1>/gi, '**$2**');
    md = md.replace(/<(em|i)[^>]*>([\s\S]*?)<\/\1>/gi, '*$2*');

    // Code
    md = md.replace(/<code[^>]*>([\s\S]*?)<\/code>/gi, '`$1`');
    md = md.replace(/<pre[^>]*>([\s\S]*?)<\/pre>/gi, '\n```\n$1\n```\n');

    // Lists
    md = md.replace(/<li[^>]*>([\s\S]*?)<\/li>/gi, '- $1\n');
    md = md.replace(/<\/?(ul|ol)[^>]*>/gi, '\n');

    // Block elements to newlines
    md = md.replace(/<\/?(p|div|br|hr|blockquote|section|article|header|footer|nav|main|aside)[^>]*\/?>/gi, '\n');
    md = md.replace(/<hr[^>]*\/?>/gi, '\n---\n');

    // Strip remaining tags
    md = md.replace(/<[^>]+>/g, '');

    // Decode entities
    md = this.decodeEntities(md);

    // Normalize whitespace
    md = md.replace(/[ \t]+/g, ' ');
    md = md.replace(/\n\s*\n\s*\n/g, '\n\n');
    md = md.trim();

    return md;
  }

  /** Decodes common HTML entities. */
  private decodeEntities(text: string): string {
    return text
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'")
      .replace(/&nbsp;/g, ' ')
      .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(parseInt(code, 10)))
      .replace(/&#x([0-9a-fA-F]+);/g, (_, code) => String.fromCharCode(parseInt(code, 16)));
  }

  /** Extracts an attribute value from an attribute string. */
  private getAttr(attrs: string, name: string): string | undefined {
    const match = attrs.match(new RegExp(`${name}=["']([^"']*?)["']`, 'i'));
    return match ? match[1] : undefined;
  }
}
