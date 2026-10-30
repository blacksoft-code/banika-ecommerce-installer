'use client';

import { useEffect, useState } from 'react';
import { adminFetch } from '@/lib/admin-client';

type Order = {
  id: string;
  orderNumber: string;
  status: string;
  isPaid: boolean;
  totalAmount: number;
  paymentMethod: string | null;
  cancelReason: string | null;
  refundReason: string | null;
  createdAt: string;
  user: { name: string; email: string };
  items: { id: string; quantity: number; variantLabel: string | null; product: { name: string } }[];
};

const STATUSES = ['PENDING', 'PROCESSING', 'SHIPPED', 'DELIVERED', 'CANCELLED'];

const statusColor: Record<string, string> = {
  PENDING: 'text-[var(--color-stone)]',
  PROCESSING: 'text-[var(--color-marigold)]',
  SHIPPED: 'text-[var(--color-marigold)]',
  DELIVERED: 'text-[var(--color-bazaar-green)]',
  CANCELLED: 'text-[var(--color-clay)]',
  REFUNDED: 'text-[var(--color-clay)]',
};

export default function AdminOrdersPage() {
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState('');

  function loadAll() {
    setLoading(true);
    adminFetch<Order[]>('/orders').then(setOrders).finally(() => setLoading(false));
  }

  useEffect(loadAll, []);

  async function run(id: string, action: () => Promise<unknown>) {
    setBusyId(id);
    setError('');
    try {
      await action();
      loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong.');
    } finally {
      setBusyId(null);
    }
  }

  function updateStatus(id: string, status: string) {
    run(id, () => adminFetch(`/orders/${id}/status`, { method: 'PATCH', body: { status } }));
  }

  function markPaid(id: string) {
    if (!confirm('Mark this order as paid?')) return;
    run(id, () => adminFetch(`/orders/${id}/mark-paid`, { method: 'PATCH' }));
  }

  function refund(id: string) {
    const reason = prompt('Refund reason (optional):');
    if (reason === null) return;
    const restock = confirm('Return the items to stock?\n\nOK = restock, Cancel = do not restock');
    run(id, () =>
      adminFetch(`/orders/${id}/refund`, {
        method: 'PATCH',
        body: { reason: reason.trim() || undefined, restock },
      }),
    );
  }

  return (
    <div>
      <h1 className="font-[var(--font-display)] text-2xl text-[var(--color-ink)]">Orders</h1>

      {error && (
        <p className="mt-4 border-l-2 border-[var(--color-clay)] pl-3 text-sm text-[var(--color-clay)]">
          {error}
        </p>
      )}

      <div className="mt-8">
        {loading ? (
          <p className="text-[var(--color-stone)]">Loading…</p>
        ) : orders.length === 0 ? (
          <p className="text-[var(--color-stone)]">No orders yet.</p>
        ) : (
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-[var(--color-ink)]/10 text-[var(--color-stone)]">
                <th className="py-2 font-normal">Order</th>
                <th className="py-2 font-normal">Customer</th>
                <th className="py-2 font-normal">Total</th>
                <th className="py-2 font-normal">Payment</th>
                <th className="py-2 font-normal">Status</th>
                <th className="py-2 font-normal">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--color-ink)]/10">
              {orders.map((o) => {
                const closed = o.status === 'CANCELLED' || o.status === 'REFUNDED';
                const busy = busyId === o.id;
                return (
                  <tr key={o.id} className="align-top">
                    <td className="py-3">
                      <p>{o.orderNumber}</p>
                      <p className="mt-1 max-w-xs text-xs text-[var(--color-stone)]">
                        {o.items
                          .map(
                            (i) =>
                              `${i.product.name}${i.variantLabel ? ` (${i.variantLabel})` : ''} × ${i.quantity}`,
                          )
                          .join(', ')}
                      </p>
                    </td>
                    <td className="py-3 text-[var(--color-stone)]">{o.user.name}</td>
                    <td className="py-3">৳{o.totalAmount}</td>
                    <td className="py-3">
                      <p className={o.isPaid ? 'text-[var(--color-bazaar-green)]' : 'text-[var(--color-stone)]'}>
                        {o.isPaid ? 'Paid' : 'Unpaid'}
                      </p>
                      <p className="text-xs text-[var(--color-stone)]">{o.paymentMethod ?? '—'}</p>
                    </td>
                    <td className={`py-3 font-medium ${statusColor[o.status] ?? ''}`}>
                      <p>{o.status}</p>
                      {o.cancelReason && (
                        <p className="text-xs font-normal text-[var(--color-stone)]">{o.cancelReason}</p>
                      )}
                      {o.refundReason && (
                        <p className="text-xs font-normal text-[var(--color-stone)]">{o.refundReason}</p>
                      )}
                    </td>
                    <td className="py-3">
                      {closed ? (
                        <span className="text-[var(--color-stone)]">—</span>
                      ) : (
                        <div className="flex flex-col items-start gap-2">
                          <select
                            disabled={busy}
                            value={o.status}
                            onChange={(e) => updateStatus(o.id, e.target.value)}
                            className="border-b border-[var(--color-ink)]/20 bg-transparent py-1 text-sm outline-none focus:border-[var(--color-marigold)]"
                          >
                            {STATUSES.map((s) => (
                              <option key={s} value={s}>
                                {s}
                              </option>
                            ))}
                          </select>
                          <div className="flex gap-3 text-xs">
                            {!o.isPaid && (
                              <button disabled={busy} onClick={() => markPaid(o.id)} className="underline">
                                Mark paid
                              </button>
                            )}
                            <button
                              disabled={busy}
                              onClick={() => refund(o.id)}
                              className="text-[var(--color-clay)] underline"
                            >
                              Refund
                            </button>
                          </div>
                        </div>
                      )}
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
