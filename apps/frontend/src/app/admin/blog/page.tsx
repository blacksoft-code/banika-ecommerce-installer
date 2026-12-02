'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { adminFetch } from '@/lib/admin-client';

type Post = {
  id: string;
  title: string;
  slug: string;
  status: 'DRAFT' | 'PUBLISHED';
  publishedAt: string | null;
  updatedAt: string;
  category: { name: string } | null;
  author: { name: string } | null;
};

type Tab = 'all' | 'published' | 'scheduled' | 'draft';

function stateOf(p: Post): 'published' | 'scheduled' | 'draft' {
  if (p.status === 'DRAFT') return 'draft';
  return p.publishedAt && new Date(p.publishedAt) > new Date() ? 'scheduled' : 'published';
}

const STATE_LABEL = { published: 'Published', scheduled: 'Scheduled', draft: 'Draft' };
const STATE_COLOR = {
  published: 'text-[var(--color-bazaar-green)]',
  scheduled: 'text-[var(--color-marigold)]',
  draft: 'text-[var(--color-stone)]',
};

export default function AdminBlogPage() {
  const [posts, setPosts] = useState<Post[]>([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<Tab>('all');
  const [error, setError] = useState('');

  function loadAll() {
    setLoading(true);
    adminFetch<Post[]>('/blog/admin/posts')
      .then(setPosts)
      .finally(() => setLoading(false));
  }

  useEffect(loadAll, []);

  async function handleDelete(id: string) {
    if (!confirm('Delete this post permanently?')) return;
    setError('');
    try {
      await adminFetch(`/blog/admin/posts/${id}`, { method: 'DELETE' });
      loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete the post.');
    }
  }

  const count = (t: Tab) => (t === 'all' ? posts.length : posts.filter((p) => stateOf(p) === t).length);
  const visible = tab === 'all' ? posts : posts.filter((p) => stateOf(p) === tab);

  const tabs: [Tab, string][] = [
    ['all', 'All'],
    ['published', 'Published'],
    ['scheduled', 'Scheduled'],
    ['draft', 'Drafts'],
  ];

  return (
    <div>
      <div className="flex items-center justify-between">
        <h1 className="font-[var(--font-display)] text-2xl text-[var(--color-ink)]">Blog</h1>
        <Link
          href="/admin/blog/new"
          className="bg-[var(--color-ink)] px-4 py-2 text-sm text-[var(--color-paper)] hover:bg-[var(--color-marigold)] hover:text-[var(--color-ink)]"
        >
          + New post
        </Link>
      </div>

      <div className="mt-4 flex gap-5 text-sm">
        <span className="text-[var(--color-ink)]">Posts</span>
        <Link href="/admin/blog/categories" className="text-[var(--color-stone)] hover:text-[var(--color-marigold)]">
          Categories &amp; tags
        </Link>
        <Link href="/blog" target="_blank" className="ml-auto text-[var(--color-stone)] underline">
          View blog
        </Link>
      </div>

      <div className="mt-6 flex gap-6 border-b border-[var(--color-ink)]/10 text-sm">
        {tabs.map(([key, label]) => (
          <button
            key={key}
            onClick={() => setTab(key)}
            className={`pb-2 ${
              tab === key
                ? 'border-b-2 border-[var(--color-marigold)] text-[var(--color-ink)]'
                : 'text-[var(--color-stone)]'
            }`}
          >
            {label} ({count(key)})
          </button>
        ))}
      </div>

      {error && (
        <p className="mt-4 border-l-2 border-[var(--color-clay)] pl-3 text-sm text-[var(--color-clay)]">{error}</p>
      )}

      <div className="mt-4">
        {loading ? (
          <p className="text-[var(--color-stone)]">Loading…</p>
        ) : visible.length === 0 ? (
          <p className="text-[var(--color-stone)]">
            {posts.length === 0 ? 'No posts yet. Write your first one.' : 'Nothing here.'}
          </p>
        ) : (
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-[var(--color-ink)]/10 text-[var(--color-stone)]">
                <th className="py-2 font-normal">Title</th>
                <th className="py-2 font-normal">Category</th>
                <th className="py-2 font-normal">Status</th>
                <th className="py-2 font-normal">Date</th>
                <th className="py-2 font-normal"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--color-ink)]/10">
              {visible.map((p) => {
                const s = stateOf(p);
                return (
                  <tr key={p.id}>
                    <td className="py-3">
                      <Link href={`/admin/blog/${p.id}`} className="hover:text-[var(--color-marigold)]">
                        {p.title}
                      </Link>
                      {p.author && <p className="text-xs text-[var(--color-stone)]">by {p.author.name}</p>}
                    </td>
                    <td className="py-3 text-[var(--color-stone)]">{p.category?.name ?? '—'}</td>
                    <td className={`py-3 ${STATE_COLOR[s]}`}>{STATE_LABEL[s]}</td>
                    <td className="py-3 text-[var(--color-stone)]">
                      {new Date(p.publishedAt ?? p.updatedAt).toLocaleDateString('en-GB', {
                        day: 'numeric',
                        month: 'short',
                        year: 'numeric',
                      })}
                    </td>
                    <td className="py-3 text-right">
                      <Link href={`/admin/blog/${p.id}`} className="mr-3 underline">
                        Edit
                      </Link>
                      <button onClick={() => handleDelete(p.id)} className="text-[var(--color-clay)] underline">
                        Delete
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
