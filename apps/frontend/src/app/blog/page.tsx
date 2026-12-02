import Link from 'next/link';
import type { Metadata } from 'next';
import { Navbar } from '@/components/Navbar';
import { BlogCard } from '@/components/BlogCard';
import { blogFetch, type BlogList, type BlogTaxonomy } from '@/lib/blog-api';

export const metadata: Metadata = {
  title: 'Blog',
  description: 'Stories, guides and news from our store.',
};

type SearchParams = Promise<{ page?: string; category?: string; tag?: string; q?: string }>;

export default async function BlogPage({ searchParams }: { searchParams: SearchParams }) {
  const sp = await searchParams;
  const page = Math.max(1, parseInt(sp.page ?? '1', 10) || 1);

  const qs = new URLSearchParams({ page: String(page), limit: '9' });
  if (sp.category) qs.set('category', sp.category);
  if (sp.tag) qs.set('tag', sp.tag);
  if (sp.q) qs.set('search', sp.q);

  const [list, categories, tags] = await Promise.all([
    blogFetch<BlogList>(`/posts?${qs}`),
    blogFetch<BlogTaxonomy[]>('/categories'),
    blogFetch<BlogTaxonomy[]>('/tags'),
  ]);

  function href(overrides: Record<string, string | undefined>) {
    const params = new URLSearchParams();
    const merged = { category: sp.category, tag: sp.tag, q: sp.q, ...overrides };
    Object.entries(merged).forEach(([k, v]) => {
      if (v) params.set(k, v);
    });
    const s = params.toString();
    return s ? `/blog?${s}` : '/blog';
  }

  const totalPages = list?.totalPages ?? 1;
  const first = Math.max(1, page - 2);
  const last = Math.min(totalPages, page + 2);
  const numbers: number[] = [];
  for (let n = first; n <= last; n++) numbers.push(n);

  const filtered = !!(sp.category || sp.tag || sp.q);

  return (
    <div>
      <Navbar />
      <div className="mx-auto max-w-6xl px-6 py-14">
        <h1 className="font-[var(--font-display)] text-4xl text-[var(--color-ink)]">Blog</h1>
        <p className="mt-2 max-w-md text-[var(--color-stone)]">
          Stories, guides and news from our store.
        </p>

        <form action="/blog" className="mt-8 flex max-w-sm gap-3">
          <input
            name="q"
            defaultValue={sp.q ?? ''}
            placeholder="Search articles…"
            className="w-full border-b border-[var(--color-ink)]/20 bg-transparent py-1.5 text-sm outline-none focus:border-[var(--color-marigold)]"
          />
          <button type="submit" className="text-sm underline">
            Search
          </button>
        </form>

        {(categories?.length || tags?.length) ? (
          <div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm">
            <Link
              href="/blog"
              className={!filtered ? 'text-[var(--color-ink)]' : 'text-[var(--color-stone)] hover:text-[var(--color-marigold)]'}
            >
              All
            </Link>
            {categories?.map((c) => (
              <Link
                key={c.id}
                href={href({ category: c.slug, tag: undefined, page: undefined })}
                className={
                  sp.category === c.slug
                    ? 'text-[var(--color-marigold)]'
                    : 'text-[var(--color-stone)] hover:text-[var(--color-marigold)]'
                }
              >
                {c.name} ({c.count})
              </Link>
            ))}
            {tags?.map((t) => (
              <Link
                key={t.id}
                href={href({ tag: t.slug, category: undefined, page: undefined })}
                className={
                  sp.tag === t.slug
                    ? 'text-[var(--color-marigold)]'
                    : 'text-[var(--color-stone)] hover:text-[var(--color-marigold)]'
                }
              >
                #{t.name}
              </Link>
            ))}
          </div>
        ) : null}

        {!list ? (
          <p className="mt-12 text-[var(--color-stone)]">Could not load articles right now.</p>
        ) : list.items.length === 0 ? (
          <p className="mt-12 text-[var(--color-stone)]">
            {filtered ? 'No articles match this filter.' : 'No articles published yet. Check back soon.'}
          </p>
        ) : (
          <div className="mt-10 grid grid-cols-1 gap-x-8 gap-y-12 sm:grid-cols-2 lg:grid-cols-3">
            {list.items.map((post) => (
              <BlogCard key={post.id} post={post} />
            ))}
          </div>
        )}

        {totalPages > 1 && (
          <div className="mt-14 flex items-center justify-center gap-2 text-sm">
            {page > 1 && (
              <Link href={href({ page: String(page - 1) })} className="px-3 py-1">
                Prev
              </Link>
            )}
            {numbers.map((n) => (
              <Link
                key={n}
                href={href({ page: String(n) })}
                className={`flex h-8 w-8 items-center justify-center ${
                  n === page
                    ? 'bg-[var(--color-ink)] text-[var(--color-paper)]'
                    : 'hover:text-[var(--color-marigold)]'
                }`}
              >
                {n}
              </Link>
            ))}
            {page < totalPages && (
              <Link href={href({ page: String(page + 1) })} className="px-3 py-1">
                Next
              </Link>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
