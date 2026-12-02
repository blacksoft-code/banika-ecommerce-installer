'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { adminFetch } from '@/lib/admin-client';

type Category = {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  _count: { posts: number };
};
type Tag = { id: string; name: string; slug: string; _count: { posts: number } };

const emptyForm = { name: '', slug: '', description: '' };

function slugify(text: string) {
  return text
    .toLowerCase()
    .trim()
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '');
}

export default function AdminBlogCategoriesPage() {
  const [categories, setCategories] = useState<Category[]>([]);
  const [tags, setTags] = useState<Tag[]>([]);
  const [loading, setLoading] = useState(true);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [slugTouched, setSlugTouched] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  function loadAll() {
    setLoading(true);
    Promise.all([
      adminFetch<Category[]>('/blog/admin/categories'),
      adminFetch<Tag[]>('/blog/admin/tags'),
    ])
      .then(([c, t]) => {
        setCategories(c);
        setTags(t);
      })
      .finally(() => setLoading(false));
  }

  useEffect(loadAll, []);

  function openCreate() {
    setEditingId(null);
    setForm(emptyForm);
    setSlugTouched(false);
    setShowForm(true);
    setError('');
  }

  function openEdit(c: Category) {
    setEditingId(c.id);
    setForm({ name: c.name, slug: c.slug, description: c.description ?? '' });
    setSlugTouched(true);
    setShowForm(true);
    setError('');
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setSaving(true);
    try {
      const body = {
        name: form.name,
        slug: form.slug,
        description: form.description.trim() || null,
      };
      if (editingId) {
        await adminFetch(`/blog/admin/categories/${editingId}`, { method: 'PATCH', body });
      } else {
        await adminFetch('/blog/admin/categories', { method: 'POST', body });
      }
      setShowForm(false);
      loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save the category.');
    } finally {
      setSaving(false);
    }
  }

  async function deleteCategory(id: string) {
    if (!confirm('Delete this category? Its posts stay, they just lose the category.')) return;
    await adminFetch(`/blog/admin/categories/${id}`, { method: 'DELETE' });
    loadAll();
  }

  async function deleteTag(id: string) {
    if (!confirm('Delete this tag from all posts?')) return;
    await adminFetch(`/blog/admin/tags/${id}`, { method: 'DELETE' });
    loadAll();
  }

  const inputClass =
    'mt-1 w-full border-b border-[var(--color-ink)]/20 bg-transparent py-1.5 text-sm outline-none focus:border-[var(--color-marigold)]';
  const labelClass = 'text-xs text-[var(--color-stone)]';

  return (
    <div>
      <div className="flex items-center justify-between">
        <h1 className="font-[var(--font-display)] text-2xl text-[var(--color-ink)]">Blog</h1>
        <button
          onClick={openCreate}
          className="bg-[var(--color-ink)] px-4 py-2 text-sm text-[var(--color-paper)] hover:bg-[var(--color-marigold)] hover:text-[var(--color-ink)]"
        >
          + Add category
        </button>
      </div>

      <div className="mt-4 flex gap-5 text-sm">
        <Link href="/admin/blog" className="text-[var(--color-stone)] hover:text-[var(--color-marigold)]">
          Posts
        </Link>
        <span className="text-[var(--color-ink)]">Categories &amp; tags</span>
      </div>

      {showForm && (
        <form
          onSubmit={handleSubmit}
          className="mt-6 grid max-w-xl grid-cols-2 gap-4 border border-[var(--color-ink)]/10 p-6"
        >
          <h2 className="col-span-2 font-[var(--font-display)] text-lg">
            {editingId ? 'Edit category' : 'New category'}
          </h2>
          {error && (
            <p className="col-span-2 border-l-2 border-[var(--color-clay)] pl-3 text-sm text-[var(--color-clay)]">
              {error}
            </p>
          )}
          <div>
            <label className={labelClass}>Name</label>
            <input
              required
              className={inputClass}
              value={form.name}
              onChange={(e) =>
                setForm((f) => ({
                  ...f,
                  name: e.target.value,
                  slug: !editingId && !slugTouched ? slugify(e.target.value) : f.slug,
                }))
              }
            />
          </div>
          <div>
            <label className={labelClass}>Slug</label>
            <input
              required
              className={inputClass}
              value={form.slug}
              onChange={(e) => {
                setSlugTouched(true);
                setForm({ ...form, slug: e.target.value });
              }}
            />
          </div>
          <div className="col-span-2">
            <label className={labelClass}>Description (optional)</label>
            <input
              className={inputClass}
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
            />
          </div>
          <div className="col-span-2 flex gap-3">
            <button
              type="submit"
              disabled={saving}
              className="bg-[var(--color-ink)] px-5 py-2 text-sm text-[var(--color-paper)] hover:bg-[var(--color-marigold)] hover:text-[var(--color-ink)] disabled:opacity-50"
            >
              {saving ? 'Saving…' : 'Save'}
            </button>
            <button type="button" onClick={() => setShowForm(false)} className="text-sm text-[var(--color-stone)] underline">
              Cancel
            </button>
          </div>
        </form>
      )}

      <div className="mt-8">
        <p className="font-[var(--font-display)] text-lg text-[var(--color-ink)]">Categories</p>
        {loading ? (
          <p className="mt-3 text-[var(--color-stone)]">Loading…</p>
        ) : categories.length === 0 ? (
          <p className="mt-3 text-[var(--color-stone)]">No categories yet.</p>
        ) : (
          <table className="mt-3 w-full text-left text-sm">
            <thead>
              <tr className="border-b border-[var(--color-ink)]/10 text-[var(--color-stone)]">
                <th className="py-2 font-normal">Name</th>
                <th className="py-2 font-normal">Slug</th>
                <th className="py-2 font-normal">Posts</th>
                <th className="py-2 font-normal"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--color-ink)]/10">
              {categories.map((c) => (
                <tr key={c.id}>
                  <td className="py-3">{c.name}</td>
                  <td className="py-3 text-[var(--color-stone)]">{c.slug}</td>
                  <td className="py-3">{c._count.posts}</td>
                  <td className="py-3 text-right">
                    <button onClick={() => openEdit(c)} className="mr-3 underline">
                      Edit
                    </button>
                    <button onClick={() => deleteCategory(c.id)} className="text-[var(--color-clay)] underline">
                      Delete
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <div className="mt-12">
        <p className="font-[var(--font-display)] text-lg text-[var(--color-ink)]">Tags</p>
        <p className="mt-1 text-sm text-[var(--color-stone)]">
          Tags are created when you type them in a post. You can remove unused ones here.
        </p>
        {tags.length === 0 ? (
          <p className="mt-3 text-[var(--color-stone)]">No tags yet.</p>
        ) : (
          <div className="mt-4 flex flex-wrap gap-3">
            {tags.map((t) => (
              <span key={t.id} className="flex items-center gap-2 border border-[var(--color-ink)]/15 px-3 py-1 text-sm">
                #{t.name}
                <span className="text-xs text-[var(--color-stone)]">{t._count.posts}</span>
                <button
                  onClick={() => deleteTag(t.id)}
                  className="text-[var(--color-clay)]"
                  aria-label={`Delete ${t.name}`}
                >
                  ×
                </button>
              </span>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
