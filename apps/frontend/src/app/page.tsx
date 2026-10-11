'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useInstallStatus } from '@/hooks/useInstallStatus';
import { Navbar } from '@/components/Navbar';
import { ProductListing } from '@/components/ProductListing';

export default function Home() {
  const { isInstalled, isLoading } = useInstallStatus();
  const router = useRouter();

  useEffect(() => {
    if (!isLoading && isInstalled === false) {
      router.replace('/install');
    }
  }, [isLoading, isInstalled, router]);

  if (isLoading || isInstalled === false) return null;

  return (
    <div>
      <Navbar />

      <section className="mx-auto max-w-6xl px-6 py-16">
        <h1 className="font-[var(--font-display)] text-4xl text-[var(--color-ink)]">
          Everything for everyday.
        </h1>
        <p className="mt-2 max-w-md text-[var(--color-stone)]">
          Browse what&apos;s in stock today.
        </p>
      </section>

      <section className="mx-auto max-w-6xl px-6 pb-20">
        <ProductListing mode="infinite" />
      </section>
    </div>
  );
}