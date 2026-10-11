'use client';

import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { Navbar } from '@/components/Navbar';
import { ProductListing } from '@/components/ProductListing';

type Brand = { name: string; logo: string | null };

export default function BrandPage() {
  const params = useParams<{ slug: string }>();
  const [brand, setBrand] = useState<Brand | null>(null);

  useEffect(() => {
    fetch(`${process.env.NEXT_PUBLIC_API_URL}/api/brands/slug/${params.slug}`)
      .then((r) => (r.ok ? r.json() : null))
      .then(setBrand)
      .catch(() => {});
  }, [params.slug]);

  return (
    <div>
      <Navbar />
      <div className="mx-auto max-w-6xl px-6 py-14">
        <div className="mb-8 flex items-center gap-4">
          {brand?.logo && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={brand.logo} alt={brand.name} className="h-12 w-12 object-contain" />
          )}
          <h1 className="font-[var(--font-display)] text-3xl capitalize text-[var(--color-ink)]">
            {brand?.name ?? params.slug.replace(/-/g, ' ')}
          </h1>
        </div>
        <ProductListing brand={params.slug} mode="loadmore" />
      </div>
    </div>
  );
}