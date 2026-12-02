import { BadRequestException } from '@nestjs/common';

export type BlogBlock =
  | { type: 'heading'; level: 2 | 3; text: string }
  | { type: 'paragraph'; text: string }
  | { type: 'image'; url: string; caption?: string }
  | { type: 'quote'; text: string; cite?: string }
  | { type: 'list'; ordered: boolean; items: string[] }
  | { type: 'divider' };

const MAX_BLOCKS = 500;
const MAX_TEXT = 20000;

export function slugify(text: string): string {
  return text
    .toLowerCase()
    .trim()
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '');
}

function isSafeUrl(url: string) {
  return /^https?:\/\//i.test(url) || url.startsWith('/');
}

function text(value: unknown): string {
  if (value === undefined || value === null) return '';
  if (typeof value !== 'string') {
    throw new BadRequestException('Invalid content: a block field must be text.');
  }
  const v = value.trim();
  if (v.length > MAX_TEXT) {
    throw new BadRequestException('A content block is too long.');
  }
  return v;
}

// admin থেকে আসা content ব্লকগুলো যাচাই করে পরিষ্কার করা (অজানা type বা অনিরাপদ URL ঢুকতে দেয় না)
export function sanitizeBlocks(input: unknown): BlogBlock[] {
  if (!Array.isArray(input)) {
    throw new BadRequestException('Content must be a list of blocks.');
  }
  if (input.length > MAX_BLOCKS) {
    throw new BadRequestException(`A post can have at most ${MAX_BLOCKS} blocks.`);
  }

  const out: BlogBlock[] = [];

  for (const raw of input) {
    if (!raw || typeof raw !== 'object') {
      throw new BadRequestException('Invalid content block.');
    }
    const b = raw as Record<string, unknown>;

    switch (b.type) {
      case 'heading': {
        const t = text(b.text);
        if (t) out.push({ type: 'heading', level: b.level === 3 ? 3 : 2, text: t });
        break;
      }
      case 'paragraph': {
        const t = text(b.text);
        if (t) out.push({ type: 'paragraph', text: t });
        break;
      }
      case 'image': {
        const url = text(b.url);
        if (!url) break;
        if (!isSafeUrl(url)) {
          throw new BadRequestException('Image URL is not allowed.');
        }
        const caption = text(b.caption);
        out.push({ type: 'image', url, ...(caption ? { caption } : {}) });
        break;
      }
      case 'quote': {
        const t = text(b.text);
        if (!t) break;
        const cite = text(b.cite);
        out.push({ type: 'quote', text: t, ...(cite ? { cite } : {}) });
        break;
      }
      case 'list': {
        const items = Array.isArray(b.items)
          ? b.items.map((i) => text(i)).filter(Boolean).slice(0, 200)
          : [];
        if (items.length) out.push({ type: 'list', ordered: b.ordered === true, items });
        break;
      }
      case 'divider':
        out.push({ type: 'divider' });
        break;
      default:
        throw new BadRequestException('Unknown content block type.');
    }
  }

  return out;
}

export function readingMinutes(blocks: BlogBlock[]): number {
  const words = blocks
    .map((b) => {
      switch (b.type) {
        case 'heading':
        case 'paragraph':
          return b.text;
        case 'quote':
          return b.text;
        case 'list':
          return b.items.join(' ');
        default:
          return '';
      }
    })
    .join(' ')
    .split(/\s+/)
    .filter(Boolean).length;
  return Math.max(1, Math.ceil(words / 200));
}
