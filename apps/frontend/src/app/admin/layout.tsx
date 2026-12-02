'use client';

import { useEffect, useState } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import Link from 'next/link';
import { useAuth } from '@/context/AuthContext';
import { adminFetch } from '@/lib/admin-client';

const NAV = [
  { href: '/admin', label: 'Dashboard' },
  { href: '/admin/products', label: 'Products' },
  { href: '/admin/inventory', label: 'Inventory' },
  { href: '/admin/categories', label: 'Categories' },
  { href: '/admin/brands', label: 'Brands' },
  { href: '/admin/attributes', label: 'Attributes' },
  { href: '/admin/orders', label: 'Orders' },
  { href: '/admin/blog', label: 'Blog' },
  { href: '/admin/coupons', label: 'Coupons' },
  { href: '/admin/shipping', label: 'Shipping' },
  { href: '/admin/payment', label: 'Payment' },
  { href: '/admin/themes', label: 'Themes' },
  { href: '/admin/settings', label: 'Settings' },
];

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  const { user, isLoading, logout } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const [openAlerts, setOpenAlerts] = useState(0);

  useEffect(() => {
    if (!isLoading && (!user || user.role !== 'ADMIN')) {
      router.replace('/login');
    }
  }, [isLoading, user, router]);

  // low-stock alert সংখ্যা sidebar-এ দেখানোর জন্য (পেজ বদলালে আবার আপডেট)
  useEffect(() => {
    if (!user || user.role !== 'ADMIN') return;
    adminFetch<{ openAlerts: number }>('/inventory/summary')
      .then((s) => setOpenAlerts(s.openAlerts))
      .catch(() => {});
  }, [user, pathname]);

  if (isLoading || !user || user.role !== 'ADMIN') {
    return (
      <div className="flex min-h-screen items-center justify-center text-[var(--color-stone)]">
        Loading…
      </div>
    );
  }

  return (
    <div className="flex min-h-screen">
      <aside className="w-56 flex-shrink-0 border-r border-[var(--color-ink)]/10 bg-[var(--color-ink)] px-6 py-8 text-[var(--color-paper)]">
        <Link href="/admin" className="font-[var(--font-display)] text-xl">
          Banika
        </Link>
        <p className="mt-1 text-xs text-[var(--color-paper)]/50">Admin</p>

        <nav className="mt-10 space-y-1">
          {NAV.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className={`flex items-center justify-between py-2 text-sm ${
                pathname === item.href
                  ? 'text-[var(--color-marigold)]'
                  : 'text-[var(--color-paper)]/70 hover:text-[var(--color-paper)]'
              }`}
            >
              <span>{item.label}</span>
              {item.href === '/admin/inventory' && openAlerts > 0 && (
                <span className="bg-[var(--color-clay)] px-1.5 text-xs text-[var(--color-paper)]">
                  {openAlerts}
                </span>
              )}
            </Link>
          ))}
        </nav>

        <button
          onClick={logout}
          className="mt-10 text-sm text-[var(--color-paper)]/50 hover:text-[var(--color-paper)]"
        >
          Log out
        </button>
      </aside>

      <main className="flex-1 px-10 py-8">{children}</main>
    </div>
  );
}
