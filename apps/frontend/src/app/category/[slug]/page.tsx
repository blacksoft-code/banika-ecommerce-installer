'use client';

import { useParams } from 'next/navigation';
import { Navbar } from '@/components/Navbar';
import { ProductListing } from '@/components/ProductListing';

export default function CategoryPage() {
  const params = useParams<{ slug: string }>();

  return (
    <div>
      <Navbar />
      <div className="mx-auto max-w-6xl px-6 py-14">
        <h1 className="mb-8 font-[var(--font-display)] text-3xl capitalize text-[var(--color-ink)]">
          {params.slug.replace(/-/g, ' ')}
        </h1>
        <ProductListing category={params.slug} mode="pagination" />
      </div>
    </div>
  );
}