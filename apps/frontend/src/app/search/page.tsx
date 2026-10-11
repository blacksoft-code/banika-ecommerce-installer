'use client';

import { Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { Navbar } from '@/components/Navbar';
import { ProductListing } from '@/components/ProductListing';

function SearchContent() {
  const params = useSearchParams();
  const query = params.get('q') ?? '';

  return (
    <div className="mx-auto max-w-6xl px-6 py-14">
      <h1 className="mb-8 font-[var(--font-display)] text-2xl text-[var(--color-ink)]">
        Results for &ldquo;{query}&rdquo;
      </h1>
      <ProductListing search={query} mode="pagination" />
    </div>
  );
}

export default function SearchPage() {
  return (
    <div>
      <Navbar />
      <Suspense fallback={<p className="px-6 py-14 text-[var(--color-stone)]">Loading…</p>}>
        <SearchContent />
      </Suspense>
    </div>
  );
}