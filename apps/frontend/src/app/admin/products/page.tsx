'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { adminFetch, uploadMedia, uploadPrivateFile } from '@/lib/admin-client';

type ProductType = 'SIMPLE' | 'VARIABLE' | 'DIGITAL' | 'EXTERNAL';
type Tab = 'live' | 'hidden' | 'archived';

type Category = { id: string; name: string };
type Brand = { id: string; name: string };
type AttrValue = { id: string; value: string; colorHex: string | null };
type Attribute = { id: string; name: string; values: AttrValue[] };

type ApiVariant = {
  id: string;
  sku: string | null;
  price: number;
  discountPrice: number | null;
  stock: number;
  image: string | null;
  isActive: boolean;
  attributes: { attributeValueId: string }[];
};

type Product = {
  id: string;
  type: ProductType;
  name: string;
  slug: string;
  sku: string | null;
  shortDescription: string | null;
  description: string | null;
  price: number;
  discountPrice: number | null;
  stock: number;
  lowStockThreshold: number;
  weight: number | null;
  isActive: boolean;
  archivedAt: string | null;
  externalUrl: string | null;
  externalButtonText: string | null;
  digitalFileUrl: string | null;
  downloadLimit: number | null;
  categoryId: string;
  brandId: string | null;
  category: { name: string };
  images: string[];
  variants: ApiVariant[];
};

type VariantRow = {
  id?: string;
  key: string;
  attributeValueIds: string[];
  sku: string;
  price: string;
  discountPrice: string;
  stock: string;
  image: string;
  isActive: boolean;
};

const emptyForm = {
  type: 'SIMPLE' as ProductType,
  name: '',
  slug: '',
  sku: '',
  shortDescription: '',
  description: '',
  price: '',
  discountPrice: '',
  stock: '',
  lowStockThreshold: '5',
  weight: '',
  categoryId: '',
  brandId: '',
  isActive: true,
  externalUrl: '',
  externalButtonText: '',
  digitalFileUrl: '',
  downloadLimit: '',
  images: [] as string[],
};

const keyOf = (ids: string[]) => [...ids].sort().join('|');

function slugify(text: string) {
  return text
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export default function AdminProductsPage() {
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [brands, setBrands] = useState<Brand[]>([]);
  const [attributes, setAttributes] = useState<Attribute[]>([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<Tab>('live');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [slugTouched, setSlugTouched] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);

  const [attrSelection, setAttrSelection] = useState<Record<string, string[]>>({});
  const [variants, setVariants] = useState<VariantRow[]>([]);

  function loadAll() {
    setLoading(true);
    Promise.all([
      adminFetch<Product[]>('/products/admin/all'),
      adminFetch<Category[]>('/categories'),
      adminFetch<Brand[]>('/brands/admin'),
      adminFetch<Attribute[]>('/attributes'),
    ])
      .then(([p, c, b, a]) => {
        setProducts(p);
        setCategories(c);
        setBrands(b);
        setAttributes(a);
      })
      .finally(() => setLoading(false));
  }

  useEffect(loadAll, []);

  // value id -> "Color: Red" এবং value id -> attribute id
  const valueLabel: Record<string, string> = {};
  const valueToAttr: Record<string, string> = {};
  attributes.forEach((a) =>
    a.values.forEach((v) => {
      valueLabel[v.id] = `${a.name}: ${v.value}`;
      valueToAttr[v.id] = a.id;
    }),
  );

  function openCreate() {
    setEditingId(null);
    setForm(emptyForm);
    setSlugTouched(false);
    setAttrSelection({});
    setVariants([]);
    setShowForm(true);
    setError('');
  }

  function openEdit(p: Product) {
    setEditingId(p.id);
    setSlugTouched(true);
    setForm({
      type: p.type,
      name: p.name,
      slug: p.slug,
      sku: p.sku ?? '',
      shortDescription: p.shortDescription ?? '',
      description: p.description ?? '',
      price: String(p.price),
      discountPrice: p.discountPrice ? String(p.discountPrice) : '',
      stock: String(p.stock),
      lowStockThreshold: String(p.lowStockThreshold),
      weight: p.weight !== null ? String(p.weight) : '',
      categoryId: p.categoryId,
      brandId: p.brandId ?? '',
      isActive: p.isActive,
      externalUrl: p.externalUrl ?? '',
      externalButtonText: p.externalButtonText ?? '',
      digitalFileUrl: p.digitalFileUrl ?? '',
      downloadLimit: p.downloadLimit !== null ? String(p.downloadLimit) : '',
      images: p.images ?? [],
    });

    const rows: VariantRow[] = (p.variants ?? []).map((v) => {
      const ids = v.attributes.map((a) => a.attributeValueId);
      return {
        id: v.id,
        key: keyOf(ids),
        attributeValueIds: ids,
        sku: v.sku ?? '',
        price: String(v.price),
        discountPrice: v.discountPrice !== null ? String(v.discountPrice) : '',
        stock: String(v.stock),
        image: v.image ?? '',
        isActive: v.isActive,
      };
    });
    setVariants(rows);

    const selection: Record<string, string[]> = {};
    rows.forEach((r) =>
      r.attributeValueIds.forEach((id) => {
        const attrId = valueToAttr[id];
        if (!attrId) return;
        selection[attrId] = [...new Set([...(selection[attrId] ?? []), id])];
      }),
    );
    setAttrSelection(selection);

    setShowForm(true);
    setError('');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function handleNameChange(value: string) {
    setForm((f) => ({
      ...f,
      name: value,
      slug: !editingId && !slugTouched ? slugify(value) : f.slug,
    }));
  }

  // ---------------- Gallery ----------------
  async function handleImagesUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []);
    if (files.length === 0) return;
    setUploading(true);
    setError('');
    try {
      const urls: string[] = [];
      for (const file of files) {
        const result = await uploadMedia(file);
        urls.push(`${process.env.NEXT_PUBLIC_API_URL}${result.url}`);
      }
      setForm((f) => ({ ...f, images: [...f.images, ...urls] }));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed.');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  }

  function removeImage(index: number) {
    setForm((f) => ({ ...f, images: f.images.filter((_, i) => i !== index) }));
  }

  function makePrimary(index: number) {
    setForm((f) => {
      const next = [...f.images];
      const [picked] = next.splice(index, 1);
      return { ...f, images: [picked, ...next] };
    });
  }

  // ---------------- Digital file ----------------
  async function handleDigitalUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setError('');
    try {
      const result = await uploadPrivateFile(file);
      setForm((f) => ({ ...f, digitalFileUrl: result.fileName }));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed.');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  }

  // ---------------- Variants ----------------
  function toggleValue(attrId: string, valueId: string) {
    setAttrSelection((sel) => {
      const current = sel[attrId] ?? [];
      return {
        ...sel,
        [attrId]: current.includes(valueId)
          ? current.filter((v) => v !== valueId)
          : [...current, valueId],
      };
    });
  }

  function generateCombinations() {
    const groups = attributes
      .map((a) => attrSelection[a.id] ?? [])
      .filter((g) => g.length > 0);

    if (groups.length === 0) {
      setError('Select at least one option above first.');
      return;
    }
    setError('');

    let combos: string[][] = [[]];
    for (const group of groups) {
      combos = combos.flatMap((c) => group.map((id) => [...c, id]));
    }

    setVariants((prev) => {
      const existing = new Set(prev.map((r) => r.key));
      const added: VariantRow[] = combos
        .filter((c) => !existing.has(keyOf(c)))
        .map((c) => ({
          key: keyOf(c),
          attributeValueIds: c,
          sku: '',
          price: '',
          discountPrice: '',
          stock: '0',
          image: '',
          isActive: true,
        }));
      return [...prev, ...added];
    });
  }

  function updateVariant(index: number, patch: Partial<VariantRow>) {
    setVariants((rows) => rows.map((r, i) => (i === index ? { ...r, ...patch } : r)));
  }

  function removeVariant(index: number) {
    setVariants((rows) => rows.filter((_, i) => i !== index));
  }

  async function handleVariantImage(index: number, e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const result = await uploadMedia(file);
      updateVariant(index, { image: `${process.env.NEXT_PUBLIC_API_URL}${result.url}` });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed.');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  }

  // ---------------- Save ----------------
  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');

    const isVariableForm = form.type === 'VARIABLE';
    if (isVariableForm && variants.some((r) => r.price === '')) {
      setError('Every variant needs a price.');
      return;
    }

    setSaving(true);
    try {
      const isExternalForm = form.type === 'EXTERNAL';
      const isDigitalForm = form.type === 'DIGITAL';

      const body = {
        type: form.type,
        name: form.name,
        slug: form.slug,
        sku: form.sku.trim() || null,
        shortDescription: form.shortDescription.trim() || null,
        description: form.description.trim() || null,
        price: Number(form.price || 0),
        discountPrice: form.discountPrice ? Number(form.discountPrice) : null,
        stock: isExternalForm || isDigitalForm ? 0 : Number(form.stock || 0),
        lowStockThreshold: Number(form.lowStockThreshold || 5),
        weight: form.weight ? Number(form.weight) : null,
        categoryId: form.categoryId,
        brandId: form.brandId || null,
        isActive: form.isActive,
        images: form.images,
        externalUrl: isExternalForm ? form.externalUrl.trim() : null,
        externalButtonText: isExternalForm ? form.externalButtonText.trim() || null : null,
        digitalFileUrl: isDigitalForm ? form.digitalFileUrl || null : null,
        downloadLimit: isDigitalForm && form.downloadLimit ? Number(form.downloadLimit) : null,
      };

      let saved: { id: string };
      if (editingId) {
        saved = await adminFetch(`/products/${editingId}`, { method: 'PATCH', body });
      } else {
        saved = await adminFetch('/products', { method: 'POST', body });
        // variant save ব্যর্থ হলে পরেরবার duplicate না হয়ে edit হিসেবে যাবে
        setEditingId(saved.id);
      }

      if (isVariableForm) {
        await adminFetch(`/products/${saved.id}/variants`, {
          method: 'PUT',
          body: {
            variants: variants.map((r) => ({
              id: r.id,
              sku: r.sku.trim() || null,
              price: Number(r.price),
              discountPrice: r.discountPrice ? Number(r.discountPrice) : null,
              stock: Number(r.stock || 0),
              image: r.image || null,
              isActive: r.isActive,
              attributeValueIds: r.attributeValueIds,
            })),
          },
        });
      }

      setShowForm(false);
      loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save product.');
    } finally {
      setSaving(false);
    }
  }

  async function handleArchive(id: string) {
    if (!confirm('Archive this product? It will disappear from the store.')) return;
    await adminFetch(`/products/${id}/archive`, { method: 'PATCH' });
    loadAll();
  }

  async function handleRestore(id: string) {
    await adminFetch(`/products/${id}/restore`, { method: 'PATCH' });
    loadAll();
  }

  async function handleDelete(id: string) {
    if (!confirm('Delete this product permanently?')) return;
    try {
      await adminFetch(`/products/${id}`, { method: 'DELETE' });
      loadAll();
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Could not delete product.');
    }
  }

  // ---------------- Tabs ----------------
  const live = products.filter((p) => !p.archivedAt && p.isActive);
  const hidden = products.filter((p) => !p.archivedAt && !p.isActive);
  const archived = products.filter((p) => !!p.archivedAt);
  const visible = tab === 'live' ? live : tab === 'hidden' ? hidden : archived;

  const inputClass =
    'mt-1 w-full border-b border-[var(--color-ink)]/20 bg-transparent py-1.5 text-sm outline-none focus:border-[var(--color-marigold)]';
  const labelClass = 'text-xs text-[var(--color-stone)]';
  const isExternal = form.type === 'EXTERNAL';
  const isDigital = form.type === 'DIGITAL';
  const isVariable = form.type === 'VARIABLE';
  const typeLabel: Record<ProductType, string> = {
    SIMPLE: 'Simple',
    VARIABLE: 'Variable',
    DIGITAL: 'Digital',
    EXTERNAL: 'External',
  };

  return (
    <div>
      <div className="flex items-center justify-between">
        <h1 className="font-[var(--font-display)] text-2xl text-[var(--color-ink)]">
          Products
        </h1>
        <button
          onClick={openCreate}
          className="bg-[var(--color-ink)] px-4 py-2 text-sm text-[var(--color-paper)] hover:bg-[var(--color-marigold)] hover:text-[var(--color-ink)]"
        >
          + Add product
        </button>
      </div>

      {showForm && (
        <form
          onSubmit={handleSubmit}
          className="mt-6 grid grid-cols-2 gap-4 border border-[var(--color-ink)]/10 p-6"
        >
          <h2 className="col-span-2 font-[var(--font-display)] text-lg">
            {editingId ? 'Edit product' : 'New product'}
          </h2>

          {error && (
            <p className="col-span-2 border-l-2 border-[var(--color-clay)] pl-3 text-sm text-[var(--color-clay)]">
              {error}
            </p>
          )}

          <div className="col-span-2">
            <label className={labelClass}>Product type</label>
            <select
              className={inputClass}
              value={form.type}
              onChange={(e) => setForm({ ...form, type: e.target.value as ProductType })}
            >
              <option value="SIMPLE">Simple product</option>
              <option value="VARIABLE">Variable product (sizes, colors…)</option>
              <option value="DIGITAL">Digital product (downloadable file)</option>
              <option value="EXTERNAL">External / Affiliate product</option>
            </select>
          </div>

          <div>
            <label className={labelClass}>Name</label>
            <input
              required
              className={inputClass}
              value={form.name}
              onChange={(e) => handleNameChange(e.target.value)}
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

          <div>
            <label className={labelClass}>SKU (optional)</label>
            <input
              className={inputClass}
              value={form.sku}
              onChange={(e) => setForm({ ...form, sku: e.target.value })}
            />
          </div>
          <div>
            <label className={labelClass}>Weight in kg (optional)</label>
            <input
              type="number"
              step="0.01"
              className={inputClass}
              value={form.weight}
              onChange={(e) => setForm({ ...form, weight: e.target.value })}
            />
          </div>

          {!isVariable && (
            <>
              <div>
                <label className={labelClass}>Price</label>
                <input
                  type="number"
                  required
                  className={inputClass}
                  value={form.price}
                  onChange={(e) => setForm({ ...form, price: e.target.value })}
                />
              </div>
              <div>
                <label className={labelClass}>Discount price (optional)</label>
                <input
                  type="number"
                  className={inputClass}
                  value={form.discountPrice}
                  onChange={(e) => setForm({ ...form, discountPrice: e.target.value })}
                />
              </div>
            </>
          )}

          {!isExternal && !isDigital && !isVariable && (
            <>
              <div>
                <label className={labelClass}>Stock</label>
                <input
                  type="number"
                  required
                  className={inputClass}
                  value={form.stock}
                  onChange={(e) => setForm({ ...form, stock: e.target.value })}
                />
              </div>
              <div>
                <label className={labelClass}>Low-stock alert at</label>
                <input
                  type="number"
                  className={inputClass}
                  value={form.lowStockThreshold}
                  onChange={(e) => setForm({ ...form, lowStockThreshold: e.target.value })}
                />
              </div>
            </>
          )}

          {isVariable && (
            <p className="col-span-2 text-sm text-[var(--color-stone)]">
              Price and stock come from the variants below (the store shows the lowest price as
              &ldquo;From&rdquo;).
            </p>
          )}

          {isExternal && (
            <>
              <div className="col-span-2">
                <label className={labelClass}>External product URL</label>
                <input
                  required
                  type="url"
                  placeholder="https://"
                  className={inputClass}
                  value={form.externalUrl}
                  onChange={(e) => setForm({ ...form, externalUrl: e.target.value })}
                />
              </div>
              <div className="col-span-2">
                <label className={labelClass}>Button text (optional)</label>
                <input
                  placeholder="Buy on partner site"
                  className={inputClass}
                  value={form.externalButtonText}
                  onChange={(e) => setForm({ ...form, externalButtonText: e.target.value })}
                />
              </div>
            </>
          )}

          {isDigital && (
            <>
              <div className="col-span-2">
                <label className={labelClass}>Downloadable file (stored privately)</label>
                <input
                  type="file"
                  onChange={handleDigitalUpload}
                  disabled={uploading}
                  className="mt-1 text-sm"
                />
                {form.digitalFileUrl ? (
                  <p className="mt-1 text-xs text-[var(--color-bazaar-green)]">
                    File attached: {form.digitalFileUrl}
                  </p>
                ) : (
                  <p className="mt-1 text-xs text-[var(--color-stone)]">No file uploaded yet.</p>
                )}
              </div>
              <div className="col-span-2">
                <label className={labelClass}>Download limit per purchase (optional)</label>
                <input
                  type="number"
                  min={1}
                  className={inputClass}
                  value={form.downloadLimit}
                  onChange={(e) => setForm({ ...form, downloadLimit: e.target.value })}
                />
              </div>
            </>
          )}

          <div>
            <label className={labelClass}>Category</label>
            <select
              required
              className={inputClass}
              value={form.categoryId}
              onChange={(e) => setForm({ ...form, categoryId: e.target.value })}
            >
              <option value="">Select…</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className={labelClass}>Brand (optional)</label>
            <select
              className={inputClass}
              value={form.brandId}
              onChange={(e) => setForm({ ...form, brandId: e.target.value })}
            >
              <option value="">No brand</option>
              {brands.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          </div>

          {/* Variant editor */}
          {isVariable && (
            <div className="col-span-2 border-t border-[var(--color-ink)]/10 pt-4">
              <p className="font-[var(--font-display)] text-base">Variants</p>

              {attributes.length === 0 ? (
                <p className="mt-2 text-sm text-[var(--color-stone)]">
                  Create attributes (Size, Color…) first in{' '}
                  <Link href="/admin/attributes" className="underline">
                    Attributes
                  </Link>
                  .
                </p>
              ) : (
                <>
                  {attributes.map((attr) => (
                    <div key={attr.id} className="mt-3">
                      <p className="text-xs text-[var(--color-stone)]">{attr.name}</p>
                      <div className="mt-1 flex flex-wrap gap-4 text-sm">
                        {attr.values.map((v) => (
                          <label key={v.id} className="flex items-center gap-1.5">
                            <input
                              type="checkbox"
                              checked={(attrSelection[attr.id] ?? []).includes(v.id)}
                              onChange={() => toggleValue(attr.id, v.id)}
                            />
                            {v.colorHex && (
                              <span
                                className="h-3 w-3 rounded-full border border-[var(--color-ink)]/20"
                                style={{ backgroundColor: v.colorHex }}
                              />
                            )}
                            {v.value}
                          </label>
                        ))}
                      </div>
                    </div>
                  ))}
                  <button
                    type="button"
                    onClick={generateCombinations}
                    className="mt-4 text-sm underline"
                  >
                    Generate variants from selection
                  </button>
                </>
              )}

              {variants.length > 0 && (
                <div className="mt-4 space-y-3">
                  {variants.map((r, i) => (
                    <div
                      key={r.key}
                      className="grid grid-cols-6 items-end gap-3 border border-[var(--color-ink)]/10 p-3"
                    >
                      <p className="col-span-6 text-sm">
                        {r.attributeValueIds.map((id) => valueLabel[id] ?? id).join(', ')}
                      </p>
                      <div>
                        <label className={labelClass}>SKU</label>
                        <input
                          className={inputClass}
                          value={r.sku}
                          onChange={(e) => updateVariant(i, { sku: e.target.value })}
                        />
                      </div>
                      <div>
                        <label className={labelClass}>Price</label>
                        <input
                          type="number"
                          required
                          className={inputClass}
                          value={r.price}
                          onChange={(e) => updateVariant(i, { price: e.target.value })}
                        />
                      </div>
                      <div>
                        <label className={labelClass}>Discount</label>
                        <input
                          type="number"
                          className={inputClass}
                          value={r.discountPrice}
                          onChange={(e) => updateVariant(i, { discountPrice: e.target.value })}
                        />
                      </div>
                      <div>
                        <label className={labelClass}>Stock</label>
                        <input
                          type="number"
                          className={inputClass}
                          value={r.stock}
                          onChange={(e) => updateVariant(i, { stock: e.target.value })}
                        />
                      </div>
                      <div className="col-span-2">
                        <label className={labelClass}>Image (optional)</label>
                        <div className="mt-1 flex items-center gap-2">
                          {r.image && (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={r.image} alt="" className="h-8 w-8 object-cover" />
                          )}
                          <input
                            type="file"
                            accept="image/*"
                            onChange={(e) => handleVariantImage(i, e)}
                            className="text-xs"
                          />
                        </div>
                      </div>
                      <label className="col-span-3 flex items-center gap-2 text-sm">
                        <input
                          type="checkbox"
                          checked={r.isActive}
                          onChange={(e) => updateVariant(i, { isActive: e.target.checked })}
                        />
                        Active
                      </label>
                      <button
                        type="button"
                        onClick={() => removeVariant(i)}
                        className="col-span-3 text-right text-sm text-[var(--color-clay)] underline"
                      >
                        Remove variant
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Gallery */}
          <div className="col-span-2">
            <label className={labelClass}>Images (first one is the main image)</label>
            <div className="mt-2 flex flex-wrap gap-3">
              {form.images.map((url, i) => (
                <div key={url + i} className="w-24">
                  <div className="h-24 w-24 bg-[var(--color-ink)]/5">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={url} alt="" className="h-full w-full object-cover" />
                  </div>
                  <div className="mt-1 flex justify-between text-xs">
                    {i === 0 ? (
                      <span className="text-[var(--color-bazaar-green)]">Main</span>
                    ) : (
                      <button type="button" onClick={() => makePrimary(i)} className="underline">
                        Make main
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => removeImage(i)}
                      className="text-[var(--color-clay)] underline"
                    >
                      Remove
                    </button>
                  </div>
                </div>
              ))}
            </div>
            <input
              type="file"
              accept="image/*"
              multiple
              onChange={handleImagesUpload}
              disabled={uploading}
              className="mt-3 text-sm"
            />
            {uploading && <p className="mt-1 text-xs text-[var(--color-stone)]">Uploading…</p>}
          </div>

          <div className="col-span-2">
            <label className={labelClass}>Short description (optional)</label>
            <input
              className={inputClass}
              value={form.shortDescription}
              onChange={(e) => setForm({ ...form, shortDescription: e.target.value })}
            />
          </div>
          <div className="col-span-2">
            <label className={labelClass}>Full description (optional)</label>
            <textarea
              rows={4}
              className={inputClass}
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
            />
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

      {/* Tabs */}
      <div className="mt-8 flex gap-6 border-b border-[var(--color-ink)]/10 text-sm">
        {(
          [
            ['live', 'Live', live.length],
            ['hidden', 'Hidden', hidden.length],
            ['archived', 'Archived', archived.length],
          ] as [Tab, string, number][]
        ).map(([key, label, count]) => (
          <button
            key={key}
            onClick={() => setTab(key)}
            className={`pb-2 ${
              tab === key
                ? 'border-b-2 border-[var(--color-marigold)] text-[var(--color-ink)]'
                : 'text-[var(--color-stone)]'
            }`}
          >
            {label} ({count})
          </button>
        ))}
      </div>

      <div className="mt-4">
        {loading ? (
          <p className="text-[var(--color-stone)]">Loading…</p>
        ) : visible.length === 0 ? (
          <p className="text-[var(--color-stone)]">Nothing here.</p>
        ) : (
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-[var(--color-ink)]/10 text-[var(--color-stone)]">
                <th className="py-2 font-normal">Product</th>
                <th className="py-2 font-normal">Type</th>
                <th className="py-2 font-normal">Category</th>
                <th className="py-2 font-normal">Price</th>
                <th className="py-2 font-normal">Stock</th>
                <th className="py-2 font-normal"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--color-ink)]/10">
              {visible.map((p) => {
                const tracksStock = p.type === 'SIMPLE' || p.type === 'VARIABLE';
                const lowStock = tracksStock && p.stock <= p.lowStockThreshold;
                return (
                  <tr key={p.id}>
                    <td className="py-3">
                      <div className="flex items-center gap-3">
                        <div className="h-10 w-10 flex-shrink-0 bg-[var(--color-ink)]/5">
                          {p.images[0] && (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={p.images[0]} alt="" className="h-full w-full object-cover" />
                          )}
                        </div>
                        <div>
                          <p>{p.name}</p>
                          {p.sku && <p className="text-xs text-[var(--color-stone)]">{p.sku}</p>}
                        </div>
                      </div>
                    </td>
                    <td className="py-3 text-[var(--color-stone)]">
                      {typeLabel[p.type]}
                      {p.type === 'VARIABLE' && ` (${p.variants.length})`}
                    </td>
                    <td className="py-3 text-[var(--color-stone)]">{p.category.name}</td>
                    <td className="py-3 text-[var(--color-bazaar-green)]">
                      {p.type === 'VARIABLE' && 'From '}৳{p.discountPrice ?? p.price}
                    </td>
                    <td className={`py-3 ${lowStock ? 'text-[var(--color-clay)]' : ''}`}>
                      {tracksStock ? p.stock : '—'}
                    </td>
                    <td className="py-3 text-right">
                      {!p.archivedAt && (
                        <button onClick={() => openEdit(p)} className="mr-3 underline">
                          Edit
                        </button>
                      )}
                      {p.archivedAt ? (
                        <button onClick={() => handleRestore(p.id)} className="mr-3 underline">
                          Restore
                        </button>
                      ) : (
                        <button onClick={() => handleArchive(p.id)} className="mr-3 underline">
                          Archive
                        </button>
                      )}
                      <button
                        onClick={() => handleDelete(p.id)}
                        className="text-[var(--color-clay)] underline"
                      >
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