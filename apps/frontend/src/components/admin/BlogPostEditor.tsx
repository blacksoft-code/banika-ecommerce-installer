'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { adminFetch, uploadMedia } from '@/lib/admin-client';
import { BlogContent } from '@/components/BlogContent';
import type { BlogBlock } from '@/lib/blog-api';

type EditorBlock = BlogBlock & { _id: string };
type BlockType = BlogBlock['type'];
type Category = { id: string; name: string };

type AdminPost = {
  id: string;
  title: string;
  slug: string;
  excerpt: string | null;
  coverImage: string | null;
  content: BlogBlock[];
  status: 'DRAFT' | 'PUBLISHED';
  layout: 'STANDARD' | 'WIDE' | 'MINIMAL';
  publishedAt: string | null;
  metaTitle: string | null;
  metaDescription: string | null;
  categoryId: string | null;
  tags: string[];
};

const uid = () => Math.random().toString(36).slice(2, 10);

function slugify(text: string) {
  return text
    .toLowerCase()
    .trim()
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '');
}

function toLocalInput(iso: string | null) {
  if (!iso) return '';
  const d = new Date(iso);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

function newBlock(type: BlockType): EditorBlock {
  const _id = uid();
  switch (type) {
    case 'heading':
      return { _id, type, level: 2, text: '' };
    case 'paragraph':
      return { _id, type, text: '' };
    case 'image':
      return { _id, type, url: '', caption: '' };
    case 'quote':
      return { _id, type, text: '', cite: '' };
    case 'list':
      return { _id, type, ordered: false, items: [''] };
    default:
      return { _id, type: 'divider' };
  }
}

function stripIds(blocks: EditorBlock[]): BlogBlock[] {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  return blocks.map(({ _id, ...rest }) => rest as BlogBlock);
}

const emptyForm = {
  title: '',
  slug: '',
  excerpt: '',
  coverImage: '',
  categoryId: '',
  tags: '',
  status: 'DRAFT' as 'DRAFT' | 'PUBLISHED',
  layout: 'STANDARD' as 'STANDARD' | 'WIDE' | 'MINIMAL',
  publishedAt: '',
  metaTitle: '',
  metaDescription: '',
};

const BLOCK_LABEL: Record<BlockType, string> = {
  heading: 'Heading',
  paragraph: 'Paragraph',
  image: 'Image',
  quote: 'Quote',
  list: 'List',
  divider: 'Divider',
};

export function BlogPostEditor({ postId }: { postId?: string }) {
  const router = useRouter();
  const [form, setForm] = useState(emptyForm);
  const [blocks, setBlocks] = useState<EditorBlock[]>([newBlock('paragraph')]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [slugTouched, setSlugTouched] = useState(false);
  const [loading, setLoading] = useState(!!postId);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [preview, setPreview] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  useEffect(() => {
    adminFetch<Category[]>('/blog/admin/categories').then(setCategories).catch(() => {});
  }, []);

  useEffect(() => {
    if (!postId) return;
    adminFetch<AdminPost>(`/blog/admin/posts/${postId}`)
      .then((p) => {
        setForm({
          title: p.title,
          slug: p.slug,
          excerpt: p.excerpt ?? '',
          coverImage: p.coverImage ?? '',
          categoryId: p.categoryId ?? '',
          tags: p.tags.join(', '),
          status: p.status,
          layout: p.layout,
          publishedAt: toLocalInput(p.publishedAt),
          metaTitle: p.metaTitle ?? '',
          metaDescription: p.metaDescription ?? '',
        });
        setSlugTouched(true);
        const loaded = (p.content ?? []).map((b) => ({ ...b, _id: uid() }) as EditorBlock);
        setBlocks(loaded.length ? loaded : [newBlock('paragraph')]);
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Could not load the post.'))
      .finally(() => setLoading(false));
  }, [postId]);

  // ---------------- Blocks ----------------
  function updateBlock(index: number, patch: Partial<EditorBlock>) {
    setBlocks((prev) =>
      prev.map((b, i) => (i === index ? ({ ...b, ...patch } as EditorBlock) : b)),
    );
  }

  function moveBlock(index: number, dir: -1 | 1) {
    setBlocks((prev) => {
      const target = index + dir;
      if (target < 0 || target >= prev.length) return prev;
      const next = [...prev];
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
  }

  function removeBlock(index: number) {
    setBlocks((prev) => prev.filter((_, i) => i !== index));
  }

  function addBlock(type: BlockType) {
    setBlocks((prev) => [...prev, newBlock(type)]);
  }

  // ---------------- Uploads ----------------
  async function uploadCover(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setError('');
    try {
      const result = await uploadMedia(file);
      setForm((f) => ({ ...f, coverImage: `${process.env.NEXT_PUBLIC_API_URL}${result.url}` }));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed.');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  }

  async function uploadBlockImage(index: number, e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setError('');
    try {
      const result = await uploadMedia(file);
      updateBlock(index, { url: `${process.env.NEXT_PUBLIC_API_URL}${result.url}` } as Partial<EditorBlock>);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed.');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  }

  // ---------------- Save / Delete ----------------
  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setMessage('');
    setSaving(true);
    try {
      const body = {
        title: form.title,
        slug: form.slug,
        excerpt: form.excerpt.trim() || null,
        coverImage: form.coverImage || null,
        categoryId: form.categoryId || null,
        tags: form.tags
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean),
        status: form.status,
        layout: form.layout,
        publishedAt:
          form.status === 'PUBLISHED' && form.publishedAt
            ? new Date(form.publishedAt).toISOString()
            : null,
        metaTitle: form.metaTitle.trim() || null,
        metaDescription: form.metaDescription.trim() || null,
        content: stripIds(blocks),
      };

      if (postId) {
        await adminFetch(`/blog/admin/posts/${postId}`, { method: 'PATCH', body });
        setMessage('Saved.');
      } else {
        await adminFetch('/blog/admin/posts', { method: 'POST', body });
        router.push('/admin/blog');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save the post.');
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    if (!postId || !confirm('Delete this post permanently?')) return;
    try {
      await adminFetch(`/blog/admin/posts/${postId}`, { method: 'DELETE' });
      router.push('/admin/blog');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete the post.');
    }
  }

  const inputClass =
    'mt-1 w-full border-b border-[var(--color-ink)]/20 bg-transparent py-1.5 text-sm outline-none focus:border-[var(--color-marigold)]';
  const labelClass = 'text-xs text-[var(--color-stone)]';
  const smallBtn = 'text-xs text-[var(--color-stone)] hover:text-[var(--color-ink)] disabled:opacity-30';

  if (loading) return <p className="text-[var(--color-stone)]">Loading…</p>;

  return (
    <form onSubmit={handleSave} className="max-w-3xl">
      <div className="flex items-center justify-between">
        <h1 className="font-[var(--font-display)] text-2xl text-[var(--color-ink)]">
          {postId ? 'Edit post' : 'New post'}
        </h1>
        <Link href="/admin/blog" className="text-sm text-[var(--color-stone)] underline">
          Back to posts
        </Link>
      </div>

      {error && (
        <p className="mt-4 border-l-2 border-[var(--color-clay)] pl-3 text-sm text-[var(--color-clay)]">
          {error}
        </p>
      )}
      {message && (
        <p className="mt-4 border-l-2 border-[var(--color-bazaar-green)] pl-3 text-sm text-[var(--color-bazaar-green)]">
          {message}
        </p>
      )}

      <div className="mt-6 grid grid-cols-2 gap-4">
        <div className="col-span-2">
          <label className={labelClass}>Title</label>
          <input
            required
            className={`${inputClass} text-lg`}
            value={form.title}
            onChange={(e) =>
              setForm((f) => ({
                ...f,
                title: e.target.value,
                slug: !postId && !slugTouched ? slugify(e.target.value) : f.slug,
              }))
            }
          />
        </div>
        <div className="col-span-2">
          <label className={labelClass}>Slug (the link: /blog/…)</label>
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
          <label className={labelClass}>Short summary (shown in the blog list)</label>
          <textarea
            rows={2}
            className={inputClass}
            value={form.excerpt}
            onChange={(e) => setForm({ ...form, excerpt: e.target.value })}
          />
        </div>

        <div className="col-span-2">
          <label className={labelClass}>Cover image</label>
          <div className="mt-1 flex items-center gap-4">
            {form.coverImage && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={form.coverImage} alt="Cover" className="h-16 w-24 object-cover" />
            )}
            <input type="file" accept="image/*" onChange={uploadCover} disabled={uploading} className="text-sm" />
            {form.coverImage && (
              <button
                type="button"
                onClick={() => setForm({ ...form, coverImage: '' })}
                className="text-xs text-[var(--color-clay)] underline"
              >
                Remove
              </button>
            )}
          </div>
        </div>

        <div>
          <label className={labelClass}>Category</label>
          <select
            className={inputClass}
            value={form.categoryId}
            onChange={(e) => setForm({ ...form, categoryId: e.target.value })}
          >
            <option value="">No category</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className={labelClass}>Tags (comma separated)</label>
          <input
            className={inputClass}
            placeholder="fashion, tips"
            value={form.tags}
            onChange={(e) => setForm({ ...form, tags: e.target.value })}
          />
        </div>

        <div>
          <label className={labelClass}>Layout</label>
          <select
            className={inputClass}
            value={form.layout}
            onChange={(e) => setForm({ ...form, layout: e.target.value as typeof form.layout })}
          >
            <option value="STANDARD">Standard (cover + readable column)</option>
            <option value="WIDE">Wide (more room for images)</option>
            <option value="MINIMAL">Minimal (no cover, narrow column)</option>
          </select>
        </div>
        <div>
          <label className={labelClass}>Status</label>
          <select
            className={inputClass}
            value={form.status}
            onChange={(e) => setForm({ ...form, status: e.target.value as typeof form.status })}
          >
            <option value="DRAFT">Draft (only you can see it)</option>
            <option value="PUBLISHED">Published</option>
          </select>
        </div>

        {form.status === 'PUBLISHED' && (
          <div className="col-span-2">
            <label className={labelClass}>Publish date (leave empty to publish now, pick a future time to schedule)</label>
            <input
              type="datetime-local"
              className={inputClass}
              value={form.publishedAt}
              onChange={(e) => setForm({ ...form, publishedAt: e.target.value })}
            />
          </div>
        )}
      </div>

      {/* ---------------- Content ---------------- */}
      <div className="mt-10 flex items-center justify-between border-t border-[var(--color-ink)]/10 pt-6">
        <p className="font-[var(--font-display)] text-lg text-[var(--color-ink)]">Content</p>
        <button type="button" onClick={() => setPreview((p) => !p)} className="text-sm underline">
          {preview ? 'Back to editing' : 'Preview'}
        </button>
      </div>

      {preview ? (
        <div className="mt-6 border border-[var(--color-ink)]/10 p-6">
          {form.coverImage && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={form.coverImage} alt="" className="mb-6 w-full" />
          )}
          <h2 className="mb-6 font-[var(--font-display)] text-3xl">{form.title || 'Untitled'}</h2>
          <BlogContent blocks={stripIds(blocks)} />
        </div>
      ) : (
        <>
          <div className="mt-4 space-y-4">
            {blocks.map((b, i) => (
              <div key={b._id} className="border border-[var(--color-ink)]/10 p-4">
                <div className="mb-3 flex items-center justify-between">
                  <span className="text-xs text-[var(--color-stone)]">{BLOCK_LABEL[b.type]}</span>
                  <div className="flex gap-3">
                    <button type="button" disabled={i === 0} onClick={() => moveBlock(i, -1)} className={smallBtn}>
                      Up
                    </button>
                    <button
                      type="button"
                      disabled={i === blocks.length - 1}
                      onClick={() => moveBlock(i, 1)}
                      className={smallBtn}
                    >
                      Down
                    </button>
                    <button
                      type="button"
                      onClick={() => removeBlock(i)}
                      className="text-xs text-[var(--color-clay)] underline"
                    >
                      Remove
                    </button>
                  </div>
                </div>

                {b.type === 'heading' && (
                  <div className="flex items-end gap-4">
                    <select
                      className={inputClass}
                      style={{ width: 110 }}
                      value={b.level}
                      onChange={(e) =>
                        updateBlock(i, { level: Number(e.target.value) as 2 | 3 } as Partial<EditorBlock>)
                      }
                    >
                      <option value={2}>Large</option>
                      <option value={3}>Small</option>
                    </select>
                    <input
                      className={inputClass}
                      placeholder="Heading text"
                      value={b.text}
                      onChange={(e) => updateBlock(i, { text: e.target.value } as Partial<EditorBlock>)}
                    />
                  </div>
                )}

                {b.type === 'paragraph' && (
                  <>
                    <textarea
                      rows={4}
                      className={inputClass}
                      placeholder="Write something…"
                      value={b.text}
                      onChange={(e) => updateBlock(i, { text: e.target.value } as Partial<EditorBlock>)}
                    />
                    <p className="mt-1 text-xs text-[var(--color-stone)]">
                      Formatting: **bold**, *italic*, [link text](https://…)
                    </p>
                  </>
                )}

                {b.type === 'image' && (
                  <div className="space-y-3">
                    <div className="flex items-center gap-4">
                      {b.url && (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={b.url} alt="" className="h-20 w-28 object-cover" />
                      )}
                      <input
                        type="file"
                        accept="image/*"
                        onChange={(e) => uploadBlockImage(i, e)}
                        disabled={uploading}
                        className="text-sm"
                      />
                    </div>
                    <input
                      className={inputClass}
                      placeholder="Caption (optional)"
                      value={b.caption ?? ''}
                      onChange={(e) => updateBlock(i, { caption: e.target.value } as Partial<EditorBlock>)}
                    />
                  </div>
                )}

                {b.type === 'quote' && (
                  <div className="space-y-3">
                    <textarea
                      rows={2}
                      className={inputClass}
                      placeholder="Quote"
                      value={b.text}
                      onChange={(e) => updateBlock(i, { text: e.target.value } as Partial<EditorBlock>)}
                    />
                    <input
                      className={inputClass}
                      placeholder="Who said it (optional)"
                      value={b.cite ?? ''}
                      onChange={(e) => updateBlock(i, { cite: e.target.value } as Partial<EditorBlock>)}
                    />
                  </div>
                )}

                {b.type === 'list' && (
                  <div className="space-y-2">
                    <textarea
                      rows={4}
                      className={inputClass}
                      placeholder="One item per line"
                      value={b.items.join('\n')}
                      onChange={(e) =>
                        updateBlock(i, { items: e.target.value.split('\n') } as Partial<EditorBlock>)
                      }
                    />
                    <label className="flex items-center gap-2 text-sm">
                      <input
                        type="checkbox"
                        checked={b.ordered}
                        onChange={(e) => updateBlock(i, { ordered: e.target.checked } as Partial<EditorBlock>)}
                      />
                      Numbered list
                    </label>
                  </div>
                )}

                {b.type === 'divider' && (
                  <hr className="border-[var(--color-ink)]/20" />
                )}
              </div>
            ))}
          </div>

          <div className="mt-4 flex flex-wrap gap-4 text-sm">
            <span className="text-[var(--color-stone)]">Add:</span>
            {(Object.keys(BLOCK_LABEL) as BlockType[]).map((t) => (
              <button key={t} type="button" onClick={() => addBlock(t)} className="underline">
                {BLOCK_LABEL[t]}
              </button>
            ))}
          </div>
        </>
      )}

      {/* ---------------- SEO ---------------- */}
      <div className="mt-10 border-t border-[var(--color-ink)]/10 pt-6">
        <p className="font-[var(--font-display)] text-lg text-[var(--color-ink)]">Search appearance</p>
        <div className="mt-3 grid grid-cols-1 gap-4">
          <div>
            <label className={labelClass}>SEO title (defaults to the post title)</label>
            <input
              className={inputClass}
              value={form.metaTitle}
              onChange={(e) => setForm({ ...form, metaTitle: e.target.value })}
            />
          </div>
          <div>
            <label className={labelClass}>SEO description (defaults to the short summary)</label>
            <textarea
              rows={2}
              className={inputClass}
              value={form.metaDescription}
              onChange={(e) => setForm({ ...form, metaDescription: e.target.value })}
            />
          </div>
        </div>
      </div>

      <div className="mt-10 flex items-center gap-5">
        <button
          type="submit"
          disabled={saving || uploading}
          className="bg-[var(--color-ink)] px-6 py-2 text-sm text-[var(--color-paper)] hover:bg-[var(--color-marigold)] hover:text-[var(--color-ink)] disabled:opacity-50"
        >
          {saving ? 'Saving…' : form.status === 'PUBLISHED' ? 'Save & publish' : 'Save draft'}
        </button>
        {postId && form.status === 'PUBLISHED' && (
          <a
            href={`/blog/${encodeURIComponent(form.slug)}`}
            target="_blank"
            rel="noopener noreferrer"
            className="text-sm underline"
          >
            View post
          </a>
        )}
        {postId && (
          <button type="button" onClick={handleDelete} className="ml-auto text-sm text-[var(--color-clay)] underline">
            Delete post
          </button>
        )}
      </div>
    </form>
  );
}
