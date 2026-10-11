'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { ProductCard, type ListProduct } from '@/components/ProductCard';

type Mode = 'pagination' | 'loadmore' | 'infinite';
type Option = { id: string; name: string; slug: string };

type Props = {
  category?: string;
  brand?: string;
  search?: string;
  mode?: Mode;
  pageSize?: number;
};

type Filters = { sort: string; minPrice: string; maxPrice: string; brand: string; category: string };
const emptyFilters: Filters = { sort: 'newest', minPrice: '', maxPrice: '', brand: '', category: '' };

export function ProductListing({ category, brand, search, mode = 'loadmore', pageSize = 12 }: Props) {
  const [filters, setFilters] = useState<Filters>(emptyFilters);
  const [applied, setApplied] = useState<Filters>(emptyFilters);
  const [brands, setBrands] = useState<Option[]>([]);
  const [categories, setCategories] = useState<Option[]>([]);

  const [items, setItems] = useState<ListProduct[]>([]);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);

  const requestId = useRef(0);
  const sentinelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const api = process.env.NEXT_PUBLIC_API_URL;
    if (!brand) {
      fetch(`${api}/api/brands`)
        .then((r) => r.json())
        .then((d) => Array.isArray(d) && setBrands(d))
        .catch(() => {});
    }
    if (!category) {
      fetch(`${api}/api/categories`)
        .then((r) => r.json())
        .then((d) => Array.isArray(d) && setCategories(d))
        .catch(() => {});
    }
  }, [brand, category]);

  const load = useCallback(
    async (targetPage: number, append: boolean) => {
      const id = ++requestId.current;
      setLoading(true);

      const params = new URLSearchParams();
      const c = category ?? applied.category;
      const b = brand ?? applied.brand;
      if (c) params.set('category', c);
      if (b) params.set('brand', b);
      if (search) params.set('search', search);
      if (applied.minPrice) params.set('minPrice', applied.minPrice);
      if (applied.maxPrice) params.set('maxPrice', applied.maxPrice);
      if (applied.sort !== 'newest') params.set('sort', applied.sort);
      params.set('page', String(targetPage));
      params.set('limit', String(pageSize));

      try {
        const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/api/products?${params}`);
        const data = await res.json();
        if (id !== requestId.current) return;
        const list: ListProduct[] = Array.isArray(data.items) ? data.items : [];
        setItems((prev) => (append ? [...prev, ...list] : list));
        setPage(data.page ?? 1);
        setTotalPages(data.totalPages ?? 1);
        setTotal(data.total ?? 0);
      } catch {
        if (id === requestId.current && !append) setItems([]);
      } finally {
        if (id === requestId.current) setLoading(false);
      }
    },
    [category, brand, search, applied, pageSize],
  );

  useEffect(() => {
    load(1, false);
  }, [load]);

  // Infinite scroll
  useEffect(() => {
    if (mode !== 'infinite') return;
    const el = sentinelRef.current;
    if (!el) return;
    const observer = new IntersectionObserver((entries) => {
      if (entries[0].isIntersecting && !loading && page < totalPages) {
        load(page + 1, true);
      }
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [mode, loading, page, totalPages, load]);

  function goToPage(n: number) {
    load(n, false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  const inputClass =
    'border-b border-[var(--color-ink)]/20 bg-transparent py-1 text-sm outline-none focus:border-[var(--color-marigold)]';

  const firstShown = Math.max(1, page - 2);
  const lastShown = Math.min(totalPages, page + 2);
  const pageNumbers: number[] = [];
  for (let n = firstShown; n <= lastShown; n++) pageNumbers.push(n);

  return (
    <div>
      {/* Filters */}
      <div className="flex flex-wrap items-end gap-5 border-b border-[var(--color-ink)]/10 pb-4 text-sm">
        <div>
          <p className="text-xs text-[var(--color-stone)]">Sort by</p>
          <select
            className={inputClass}
            value={filters.sort}
            onChange={(e) => setFilters({ ...filters, sort: e.target.value })}
          >
            <option value="newest">Newest</option>
            <option value="price_asc">Price: low to high</option>
            <option value="price_desc">Price: high to low</option>
            <option value="name_asc">Name: A to Z</option>
          </select>
        </div>

        <div>
          <p className="text-xs text-[var(--color-stone)]">Min price</p>
          <input
            type="number"
            min={0}
            className={`${inputClass} w-24`}
            value={filters.minPrice}
            onChange={(e) => setFilters({ ...filters, minPrice: e.target.value })}
          />
        </div>
        <div>
          <p className="text-xs text-[var(--color-stone)]">Max price</p>
          <input
            type="number"
            min={0}
            className={`${inputClass} w-24`}
            value={filters.maxPrice}
            onChange={(e) => setFilters({ ...filters, maxPrice: e.target.value })}
          />
        </div>

        {!brand && brands.length > 0 && (
          <div>
            <p className="text-xs text-[var(--color-stone)]">Brand</p>
            <select
              className={inputClass}
              value={filters.brand}
              onChange={(e) => setFilters({ ...filters, brand: e.target.value })}
            >
              <option value="">All brands</option>
              {brands.map((b) => (
                <option key={b.id} value={b.slug}>
                  {b.name}
                </option>
              ))}
            </select>
          </div>
        )}

        {!category && categories.length > 0 && (
          <div>
            <p className="text-xs text-[var(--color-stone)]">Category</p>
            <select
              className={inputClass}
              value={filters.category}
              onChange={(e) => setFilters({ ...filters, category: e.target.value })}
            >
              <option value="">All categories</option>
              {categories.map((c) => (
                <option key={c.id} value={c.slug}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
        )}

        <button
          onClick={() => setApplied(filters)}
          className="bg-[var(--color-ink)] px-4 py-1.5 text-[var(--color-paper)] hover:bg-[var(--color-marigold)] hover:text-[var(--color-ink)]"
        >
          Apply
        </button>
        <button
          onClick={() => {
            setFilters(emptyFilters);
            setApplied(emptyFilters);
          }}
          className="text-[var(--color-stone)] underline"
        >
          Reset
        </button>
      </div>

      <p className="mt-4 text-sm text-[var(--color-stone)]">
        {loading && items.length === 0 ? 'Loading…' : `${total} product${total === 1 ? '' : 's'}`}
      </p>

      {/* Grid */}
      {items.length === 0 && !loading ? (
        <p className="mt-8 text-[var(--color-stone)]">No products match these filters.</p>
      ) : (
        <div
          className={`mt-6 grid grid-cols-2 gap-x-8 gap-y-12 sm:grid-cols-3 lg:grid-cols-4 ${
            loading && mode === 'pagination' ? 'opacity-50' : ''
          }`}
        >
          {items.map((p) => (
            <ProductCard key={p.id} product={p} />
          ))}
        </div>
      )}

      {/* Load more */}
      {mode === 'loadmore' && page < totalPages && (
        <div className="mt-12 text-center">
          <button
            onClick={() => load(page + 1, true)}
            disabled={loading}
            className="border border-[var(--color-ink)] px-6 py-2 text-sm hover:bg-[var(--color-ink)] hover:text-[var(--color-paper)] disabled:opacity-50"
          >
            {loading ? 'Loading…' : 'Load more'}
          </button>
        </div>
      )}

      {/* Infinite scroll sentinel */}
      {mode === 'infinite' && (
        <div ref={sentinelRef} className="mt-10 h-8 text-center text-sm text-[var(--color-stone)]">
          {loading && items.length > 0 ? 'Loading more…' : ''}
        </div>
      )}

      {/* Numbered pagination */}
      {mode === 'pagination' && totalPages > 1 && (
        <div className="mt-12 flex items-center justify-center gap-2 text-sm">
          <button
            onClick={() => goToPage(page - 1)}
            disabled={page <= 1 || loading}
            className="px-3 py-1 disabled:opacity-40"
          >
            Prev
          </button>
          {pageNumbers.map((n) => (
            <button
              key={n}
              onClick={() => goToPage(n)}
              className={`h-8 w-8 ${
                n === page
                  ? 'bg-[var(--color-ink)] text-[var(--color-paper)]'
                  : 'hover:text-[var(--color-marigold)]'
              }`}
            >
              {n}
            </button>
          ))}
          <button
            onClick={() => goToPage(page + 1)}
            disabled={page >= totalPages || loading}
            className="px-3 py-1 disabled:opacity-40"
          >
            Next
          </button>
        </div>
      )}
    </div>
  );
}