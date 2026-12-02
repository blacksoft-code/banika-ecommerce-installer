const API = process.env.NEXT_PUBLIC_API_URL;

export type BlogBlock =
  | { type: 'heading'; level: 2 | 3; text: string }
  | { type: 'paragraph'; text: string }
  | { type: 'image'; url: string; caption?: string }
  | { type: 'quote'; text: string; cite?: string }
  | { type: 'list'; ordered: boolean; items: string[] }
  | { type: 'divider' };

export type BlogCardPost = {
  id: string;
  title: string;
  slug: string;
  excerpt: string | null;
  coverImage: string | null;
  publishedAt: string;
  readingMinutes: number;
  category: { name: string; slug: string } | null;
  tags: { name: string; slug: string }[];
  author: { name: string } | null;
};

export type BlogPostFull = BlogCardPost & {
  content: BlogBlock[];
  layout: 'STANDARD' | 'WIDE' | 'MINIMAL';
  metaTitle: string | null;
  metaDescription: string | null;
  related: BlogCardPost[];
};

export type BlogList = {
  items: BlogCardPost[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
};

export type BlogTaxonomy = { id: string; name: string; slug: string; count: number };

// server component থেকে ব্যবহারের জন্য; ব্যর্থ হলে null
export async function blogFetch<T>(path: string): Promise<T | null> {
  try {
    const res = await fetch(`${API}/api/blog${path}`, { cache: 'no-store' });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

export function safeDecode(value: string) {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

export function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}
