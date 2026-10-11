'use client';

import { useEffect, useState } from 'react';
import { adminFetch, uploadMedia } from '@/lib/admin-client';

type Brand = {
  id: string;
  name: string;
  slug: string;
  logo: string | null;
  isActive: boolean;
  _count: { products: number };
};

const emptyForm = { name: '', slug: '', logo: '', isActive: true };

export default function AdminBrandsPage() {
  const [brands, setBrands] = useState<Brand[]>([]);
  const [loading, setLoading] = useState(true);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [showForm, setShowForm] = useState(false);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);

  function loadAll() {
    setLoading(true);
    adminFetch<Brand[]>('/brands/admin')
      .then(setBrands)
      .finally(() => setLoading(false));
  }

  useEffect(loadAll, []);

  function openCreate() {
    setEditingId(null);
    setForm(emptyForm);
    setShowForm(true);
    setError('');
  }

  function openEdit(b: Brand) {
    setEditingId(b.id);
    setForm({ name: b.name, slug: b.slug, logo: b.logo ?? '', isActive: b.isActive });
    setShowForm(true);
    setError('');
  }

  async function handleLogoUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setError('');
    try {
      const result = await uploadMedia(file);
      setForm({ ...form, logo: `${process.env.NEXT_PUBLIC_API_URL}${result.url}` });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed.');
    } finally {
      setUploading(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setSaving(true);
    try {
      const body = {
        name: form.name,
        slug: form.slug,
        logo: form.logo || undefined,
        isActive: form.isActive,
      };
      if (editingId) {
        await adminFetch(`/brands/${editingId}`, { method: 'PATCH', body });
      } else {
        await adminFetch('/brands', { method: 'POST', body });
      }
      setShowForm(false);
      loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save brand.');
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(id: string) {
    if (!confirm('Delete this brand? Its products will stay, just without a brand.')) return;
    await adminFetch(`/brands/${id}`, { method: 'DELETE' });
    loadAll();
  }

  const inputClass =
    'mt-1 w-full border-b border-[var(--color-ink)]/20 bg-transparent py-1.5 text-sm outline-none focus:border-[var(--color-marigold)]';
  const labelClass = 'text-xs text-[var(--color-stone)]';

  return (
    <div>
      <div className="flex items-center justify-between">
        <h1 className="font-[var(--font-display)] text-2xl text-[var(--color-ink)]">
          Brands
        </h1>
        <button
          onClick={openCreate}
          className="bg-[var(--color-ink)] px-4 py-2 text-sm text-[var(--color-paper)] hover:bg-[var(--color-marigold)] hover:text-[var(--color-ink)]"
        >
          + Add brand
        </button>
      </div>

      {showForm && (
        <form
          onSubmit={handleSubmit}
          className="mt-6 grid grid-cols-2 gap-4 border border-[var(--color-ink)]/10 p-6"
        >
          <h2 className="col-span-2 font-[var(--font-display)] text-lg">
            {editingId ? 'Edit brand' : 'New brand'}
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
              onChange={(e) => setForm({ ...form, name: e.target.value })}
            />
          </div>
          <div>
            <label className={labelClass}>Slug</label>
            <input
              required
              className={inputClass}
              value={form.slug}
              onChange={(e) => setForm({ ...form, slug: e.target.value })}
            />
          </div>

          <div className="col-span-2">
            <label className={labelClass}>Logo</label>
            <div className="mt-1 flex items-center gap-4">
              {form.logo && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={form.logo} alt="Logo" className="h-12 w-12 object-contain" />
              )}
              <input
                type="file"
                accept="image/*"
                onChange={handleLogoUpload}
                disabled={uploading}
                className="text-sm"
              />
            </div>
            {uploading && <p className="mt-1 text-xs text-[var(--color-stone)]">Uploading…</p>}
          </div>

          <label className="col-span-2 flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={form.isActive}
              onChange={(e) => setForm({ ...form, isActive: e.target.checked })}
            />
            Active (visible in store)
          </label>

          <div className="col-span-2 flex gap-3">
            <button
              type="submit"
              disabled={saving || uploading}
              className="bg-[var(--color-ink)] px-5 py-2 text-sm text-[var(--color-paper)] hover:bg-[var(--color-marigold)] hover:text-[var(--color-ink)] disabled:opacity-50"
            >
              {saving ? 'Saving…' : 'Save'}
            </button>
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="text-sm text-[var(--color-stone)] underline"
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      <div className="mt-8">
        {loading ? (
          <p className="text-[var(--color-stone)]">Loading…</p>
        ) : brands.length === 0 ? (
          <p className="text-[var(--color-stone)]">No brands yet.</p>
        ) : (
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-[var(--color-ink)]/10 text-[var(--color-stone)]">
                <th className="py-2 font-normal">Brand</th>
                <th className="py-2 font-normal">Slug</th>
                <th className="py-2 font-normal">Products</th>
                <th className="py-2 font-normal">Status</th>
                <th className="py-2 font-normal"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--color-ink)]/10">
              {brands.map((b) => (
                <tr key={b.id}>
                  <td className="py-3">
                    <div className="flex items-center gap-3">
                      {b.logo && (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={b.logo} alt={b.name} className="h-7 w-7 object-contain" />
                      )}
                      {b.name}
                    </div>
                  </td>
                  <td className="py-3 text-[var(--color-stone)]">{b.slug}</td>
                  <td className="py-3">{b._count.products}</td>
                  <td className="py-3">
                    {b.isActive ? (
                      <span className="text-[var(--color-bazaar-green)]">Active</span>
                    ) : (
                      <span className="text-[var(--color-stone)]">Hidden</span>
                    )}
                  </td>
                  <td className="py-3 text-right">
                    <button onClick={() => openEdit(b)} className="mr-3 underline">
                      Edit
                    </button>
                    <button
                      onClick={() => handleDelete(b.id)}
                      className="text-[var(--color-clay)] underline"
                    >
                      Delete
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}