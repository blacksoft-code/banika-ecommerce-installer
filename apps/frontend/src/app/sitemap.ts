import type { MetadataRoute } from 'next';

type Item = { slug: string; publishedAt?: string };
const api = process.env.NEXT_PUBLIC_API_URL;

async function fetchCategories(): Promise<Item[]> {
  try {
    const res = await fetch(`${api}/api/categories`, { cache: 'no-store' });
    if (!res.ok) return [];
    const data = await res.json();
    return Array.isArray(data) ? data : [];
  } catch {
    return [];
  }
}

async function fetchPaged(path: string): Promise<Item[]> {
  const all: Item[] = [];
  for (let page = 1; page <= 50; page++) {
    try {
      const res = await fetch(`${api}/api${path}?page=${page}&limit=50`, { cache: 'no-store' });
      if (!res.ok) break;
      const data = await res.json();
      all.push(...(Array.isArray(data.items) ? data.items : []));
      if (page >= (data.totalPages ?? 1)) break;
    } catch {
      break;
    }
  }
  return all;
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3001';

  const [products, categories, posts] = await Promise.all([
    fetchPaged('/products'),
    fetchCategories(),
    fetchPaged('/blog/posts'),
  ]);

  const staticPages = ['', '/blog', '/about', '/contact', '/privacy-policy', '/terms', '/refund-policy'].map(
    (path) => ({ url: `${base}${path}`, lastModified: new Date() }),
  );

  return [
    ...staticPages,
    ...categories.map((c) => ({ url: `${base}/category/${c.slug}`, lastModified: new Date() })),
    ...products.map((p) => ({ url: `${base}/products/${p.slug}`, lastModified: new Date() })),
    ...posts.map((p) => ({
      url: `${base}/blog/${encodeURIComponent(p.slug)}`,
      lastModified: p.publishedAt ? new Date(p.publishedAt) : new Date(),
    })),
  ];
}
