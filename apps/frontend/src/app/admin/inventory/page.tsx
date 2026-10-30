'use client';

import { useEffect, useState } from 'react';
import { adminFetch } from '@/lib/admin-client';

type Tab = 'stock' | 'alerts' | 'movements' | 'reservations' | 'settings';

type Row = {
  key: string;
  productId: string;
  variantId: string | null;
  name: string;
  variantLabel: string | null;
  sku: string | null;
  stock: number;
  reserved: number;
  available: number;
  threshold: number;
  isActive: boolean;
  status: 'OUT' | 'LOW' | 'OK';
};

type Movement = {
  id: string;
  createdAt: string;
  type: string;
  change: number;
  stockAfter: number;
  reason: string | null;
  name: string;
  variantLabel: string | null;
  orderNumber: string | null;
};

type Alert = {
  id: string;
  createdAt: string;
  stock: number;
  threshold: number;
  name: string;
  variantLabel: string | null;
};

type Reservation = {
  id: string;
  quantity: number;
  expiresAt: string | null;
  createdAt: string;
  orderNumber: string;
  paymentMethod: string | null;
  name: string;
  variantLabel: string | null;
};

type Settings = {
  stockDeductionMode: 'CHECKOUT' | 'PAYMENT';
  reservationTimeoutMinutes: number;
};

type AdjustState = {
  key: string;
  mode: 'SET' | 'ADD' | 'REMOVE';
  quantity: string;
  reason: string;
};

const TYPE_LABEL: Record<string, string> = {
  ADJUSTMENT: 'Manual adjustment',
  SALE: 'Sale',
  CANCEL_RESTOCK: 'Cancelled order',
  REFUND_RESTOCK: 'Refunded order',
  TIMEOUT_RESTOCK: 'Payment timeout',
};

function fmt(date: string) {
  return new Date(date).toLocaleString('en-GB', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export default function AdminInventoryPage() {
  const [tab, setTab] = useState<Tab>('stock');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(true);

  const [rows, setRows] = useState<Row[]>([]);
  const [search, setSearch] = useState('');
  const [lowOnly, setLowOnly] = useState(false);
  const [adjust, setAdjust] = useState<AdjustState | null>(null);
  const [saving, setSaving] = useState(false);

  const [alerts, setAlerts] = useState<Alert[]>([]);
  const [movements, setMovements] = useState<Movement[]>([]);
  const [reservations, setReservations] = useState<Reservation[]>([]);
  const [settings, setSettings] = useState<Settings | null>(null);

  async function load(current: Tab = tab) {
    setLoading(true);
    setError('');
    try {
      if (current === 'stock') {
        const params = new URLSearchParams();
        if (search.trim()) params.set('search', search.trim());
        if (lowOnly) params.set('status', 'low');
        setRows(await adminFetch<Row[]>(`/inventory/stock?${params}`));
      } else if (current === 'alerts') {
        setAlerts(await adminFetch<Alert[]>('/inventory/alerts'));
      } else if (current === 'movements') {
        setMovements(await adminFetch<Movement[]>('/inventory/movements?limit=100'));
      } else if (current === 'reservations') {
        setReservations(await adminFetch<Reservation[]>('/inventory/reservations'));
      } else {
        setSettings(await adminFetch<Settings>('/inventory/settings'));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load data.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load(tab);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, lowOnly]);

  function startAdjust(row: Row) {
    setMessage('');
    setAdjust({ key: row.key, mode: 'ADD', quantity: '', reason: '' });
  }

  async function submitAdjust(row: Row) {
    if (!adjust || adjust.quantity === '') return;
    setSaving(true);
    setError('');
    setMessage('');
    try {
      await adminFetch('/inventory/adjust', {
        method: 'POST',
        body: {
          productId: row.productId,
          variantId: row.variantId ?? undefined,
          mode: adjust.mode,
          quantity: Number(adjust.quantity),
          reason: adjust.reason.trim() || undefined,
        },
      });
      setAdjust(null);
      setMessage('Stock updated.');
      load('stock');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update stock.');
    } finally {
      setSaving(false);
    }
  }

  async function dismissAlert(id: string) {
    await adminFetch(`/inventory/alerts/${id}/resolve`, { method: 'PATCH' });
    load('alerts');
  }

  async function saveSettings(e: React.FormEvent) {
    e.preventDefault();
    if (!settings) return;
    setSaving(true);
    setError('');
    setMessage('');
    try {
      const saved = await adminFetch<Settings>('/inventory/settings', {
        method: 'PATCH',
        body: {
          stockDeductionMode: settings.stockDeductionMode,
          reservationTimeoutMinutes: Number(settings.reservationTimeoutMinutes),
        },
      });
      setSettings(saved);
      setMessage('Inventory settings saved.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save settings.');
    } finally {
      setSaving(false);
    }
  }

  async function runSweep() {
    setError('');
    setMessage('');
    try {
      const res = await adminFetch<{ cancelled: number }>('/inventory/sweep', { method: 'POST' });
      setMessage(`Timeout check done. ${res.cancelled} order(s) auto-cancelled.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not run the check.');
    }
  }

  const inputClass =
    'border-b border-[var(--color-ink)]/20 bg-transparent py-1 text-sm outline-none focus:border-[var(--color-marigold)]';
  const labelClass = 'text-xs text-[var(--color-stone)]';

  const statusStyle = {
    OUT: 'text-[var(--color-clay)]',
    LOW: 'text-[var(--color-marigold)]',
    OK: 'text-[var(--color-bazaar-green)]',
  };

  const tabs: [Tab, string][] = [
    ['stock', 'Stock'],
    ['alerts', 'Alerts'],
    ['movements', 'History'],
    ['reservations', 'Reservations'],
    ['settings', 'Rules'],
  ];

  return (
    <div>
      <h1 className="font-[var(--font-display)] text-2xl text-[var(--color-ink)]">Inventory</h1>
      <p className="mt-2 text-sm text-[var(--color-stone)]">
        Track stock, low-stock alerts, reservations and every stock change.
      </p>

      <div className="mt-6 flex gap-6 border-b border-[var(--color-ink)]/10 text-sm">
        {tabs.map(([key, label]) => (
          <button
            key={key}
            onClick={() => {
              setMessage('');
              setTab(key);
            }}
            className={`pb-2 ${
              tab === key
                ? 'border-b-2 border-[var(--color-marigold)] text-[var(--color-ink)]'
                : 'text-[var(--color-stone)]'
            }`}
          >
            {label}
          </button>
        ))}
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

      {/* ---------------- Stock ---------------- */}
      {tab === 'stock' && (
        <div className="mt-6">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              load('stock');
            }}
            className="flex flex-wrap items-end gap-5"
          >
            <div>
              <p className={labelClass}>Search</p>
              <input
                className={`${inputClass} w-60`}
                placeholder="Name, variant or SKU"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={lowOnly}
                onChange={(e) => setLowOnly(e.target.checked)}
              />
              Low or out of stock only
            </label>
            <button type="submit" className="text-sm underline">
              Search
            </button>
          </form>

          {loading ? (
            <p className="mt-6 text-[var(--color-stone)]">Loading…</p>
          ) : rows.length === 0 ? (
            <p className="mt-6 text-[var(--color-stone)]">No stock-tracked items found.</p>
          ) : (
            <table className="mt-6 w-full text-left text-sm">
              <thead>
                <tr className="border-b border-[var(--color-ink)]/10 text-[var(--color-stone)]">
                  <th className="py-2 font-normal">Item</th>
                  <th className="py-2 font-normal">On hand</th>
                  <th className="py-2 font-normal">Reserved</th>
                  <th className="py-2 font-normal">Available</th>
                  <th className="py-2 font-normal">Alert at</th>
                  <th className="py-2 font-normal">Status</th>
                  <th className="py-2 font-normal"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--color-ink)]/10">
                {rows.map((r) => (
                  <>
                    <tr key={r.key}>
                      <td className="py-3">
                        <p>
                          {r.name}
                          {r.variantLabel && (
                            <span className="text-[var(--color-stone)]"> ({r.variantLabel})</span>
                          )}
                        </p>
                        {r.sku && <p className="text-xs text-[var(--color-stone)]">{r.sku}</p>}
                        {!r.isActive && (
                          <p className="text-xs text-[var(--color-stone)]">Hidden in store</p>
                        )}
                      </td>
                      <td className="py-3">{r.stock}</td>
                      <td className="py-3 text-[var(--color-stone)]">{r.reserved}</td>
                      <td className="py-3">{r.available}</td>
                      <td className="py-3 text-[var(--color-stone)]">{r.threshold}</td>
                      <td className={`py-3 font-medium ${statusStyle[r.status]}`}>
                        {r.status === 'OUT' ? 'Out of stock' : r.status === 'LOW' ? 'Low' : 'OK'}
                      </td>
                      <td className="py-3 text-right">
                        <button onClick={() => startAdjust(r)} className="underline">
                          Adjust
                        </button>
                      </td>
                    </tr>
                    {adjust?.key === r.key && (
                      <tr key={`${r.key}-adjust`}>
                        <td colSpan={7} className="bg-[var(--color-ink)]/[0.03] px-3 py-4">
                          <div className="flex flex-wrap items-end gap-5">
                            <div>
                              <p className={labelClass}>Action</p>
                              <select
                                className={inputClass}
                                value={adjust.mode}
                                onChange={(e) =>
                                  setAdjust({ ...adjust, mode: e.target.value as AdjustState['mode'] })
                                }
                              >
                                <option value="ADD">Add stock</option>
                                <option value="REMOVE">Remove stock</option>
                                <option value="SET">Set exact stock</option>
                              </select>
                            </div>
                            <div>
                              <p className={labelClass}>Quantity</p>
                              <input
                                type="number"
                                min={0}
                                className={`${inputClass} w-24`}
                                value={adjust.quantity}
                                onChange={(e) => setAdjust({ ...adjust, quantity: e.target.value })}
                              />
                            </div>
                            <div className="flex-1">
                              <p className={labelClass}>Reason (optional)</p>
                              <input
                                className={`${inputClass} w-full`}
                                placeholder="e.g. New shipment, damaged goods"
                                value={adjust.reason}
                                onChange={(e) => setAdjust({ ...adjust, reason: e.target.value })}
                              />
                            </div>
                            <button
                              disabled={saving || adjust.quantity === ''}
                              onClick={() => submitAdjust(r)}
                              className="bg-[var(--color-ink)] px-4 py-1.5 text-sm text-[var(--color-paper)] hover:bg-[var(--color-marigold)] hover:text-[var(--color-ink)] disabled:opacity-50"
                            >
                              {saving ? 'Saving…' : 'Apply'}
                            </button>
                            <button
                              onClick={() => setAdjust(null)}
                              className="text-sm text-[var(--color-stone)] underline"
                            >
                              Cancel
                            </button>
                          </div>
                        </td>
                      </tr>
                    )}
                  </>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      {/* ---------------- Alerts ---------------- */}
      {tab === 'alerts' && (
        <div className="mt-6">
          <p className="text-sm text-[var(--color-stone)]">
            An alert opens when an item drops to its low-stock level and closes by itself once it is
            restocked.
          </p>
          {loading ? (
            <p className="mt-6 text-[var(--color-stone)]">Loading…</p>
          ) : alerts.length === 0 ? (
            <p className="mt-6 text-[var(--color-stone)]">No open alerts. Stock levels look healthy.</p>
          ) : (
            <table className="mt-6 w-full text-left text-sm">
              <thead>
                <tr className="border-b border-[var(--color-ink)]/10 text-[var(--color-stone)]">
                  <th className="py-2 font-normal">Item</th>
                  <th className="py-2 font-normal">Stock now</th>
                  <th className="py-2 font-normal">Alert level</th>
                  <th className="py-2 font-normal">Since</th>
                  <th className="py-2 font-normal"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--color-ink)]/10">
                {alerts.map((a) => (
                  <tr key={a.id}>
                    <td className="py-3">
                      {a.name}
                      {a.variantLabel && (
                        <span className="text-[var(--color-stone)]"> ({a.variantLabel})</span>
                      )}
                    </td>
                    <td
                      className={`py-3 ${
                        a.stock <= 0 ? 'text-[var(--color-clay)]' : 'text-[var(--color-marigold)]'
                      }`}
                    >
                      {a.stock}
                    </td>
                    <td className="py-3 text-[var(--color-stone)]">{a.threshold}</td>
                    <td className="py-3 text-[var(--color-stone)]">{fmt(a.createdAt)}</td>
                    <td className="py-3 text-right">
                      <button onClick={() => dismissAlert(a.id)} className="underline">
                        Dismiss
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      {/* ---------------- Movements ---------------- */}
      {tab === 'movements' && (
        <div className="mt-6">
          {loading ? (
            <p className="text-[var(--color-stone)]">Loading…</p>
          ) : movements.length === 0 ? (
            <p className="text-[var(--color-stone)]">No stock changes recorded yet.</p>
          ) : (
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-[var(--color-ink)]/10 text-[var(--color-stone)]">
                  <th className="py-2 font-normal">When</th>
                  <th className="py-2 font-normal">Item</th>
                  <th className="py-2 font-normal">Type</th>
                  <th className="py-2 font-normal">Change</th>
                  <th className="py-2 font-normal">Stock after</th>
                  <th className="py-2 font-normal">Note</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--color-ink)]/10">
                {movements.map((m) => (
                  <tr key={m.id}>
                    <td className="py-3 text-[var(--color-stone)]">{fmt(m.createdAt)}</td>
                    <td className="py-3">
                      {m.name}
                      {m.variantLabel && (
                        <span className="text-[var(--color-stone)]"> ({m.variantLabel})</span>
                      )}
                    </td>
                    <td className="py-3 text-[var(--color-stone)]">{TYPE_LABEL[m.type] ?? m.type}</td>
                    <td
                      className={`py-3 font-medium ${
                        m.change > 0 ? 'text-[var(--color-bazaar-green)]' : 'text-[var(--color-clay)]'
                      }`}
                    >
                      {m.change > 0 ? `+${m.change}` : m.change}
                    </td>
                    <td className="py-3">{m.stockAfter}</td>
                    <td className="py-3 text-[var(--color-stone)]">
                      {m.orderNumber ?? ''}
                      {m.orderNumber && m.reason ? ' · ' : ''}
                      {m.reason ?? ''}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      {/* ---------------- Reservations ---------------- */}
      {tab === 'reservations' && (
        <div className="mt-6">
          <p className="text-sm text-[var(--color-stone)]">
            Stock held for orders that are waiting for payment or confirmation. It is deducted when
            the order is paid or confirmed, and released if the order is cancelled or times out.
          </p>
          {loading ? (
            <p className="mt-6 text-[var(--color-stone)]">Loading…</p>
          ) : reservations.length === 0 ? (
            <p className="mt-6 text-[var(--color-stone)]">Nothing is reserved right now.</p>
          ) : (
            <table className="mt-6 w-full text-left text-sm">
              <thead>
                <tr className="border-b border-[var(--color-ink)]/10 text-[var(--color-stone)]">
                  <th className="py-2 font-normal">Order</th>
                  <th className="py-2 font-normal">Item</th>
                  <th className="py-2 font-normal">Qty</th>
                  <th className="py-2 font-normal">Payment</th>
                  <th className="py-2 font-normal">Held until</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--color-ink)]/10">
                {reservations.map((r) => (
                  <tr key={r.id}>
                    <td className="py-3">{r.orderNumber}</td>
                    <td className="py-3">
                      {r.name}
                      {r.variantLabel && (
                        <span className="text-[var(--color-stone)]"> ({r.variantLabel})</span>
                      )}
                    </td>
                    <td className="py-3">{r.quantity}</td>
                    <td className="py-3 text-[var(--color-stone)]">{r.paymentMethod ?? '—'}</td>
                    <td className="py-3 text-[var(--color-stone)]">
                      {r.expiresAt ? fmt(r.expiresAt) : 'Until confirmed'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      {/* ---------------- Rules / Settings ---------------- */}
      {tab === 'settings' && (
        <div className="mt-6 max-w-xl">
          {loading || !settings ? (
            <p className="text-[var(--color-stone)]">Loading…</p>
          ) : (
            <form onSubmit={saveSettings} className="space-y-6">
              <div>
                <p className="font-[var(--font-display)] text-base text-[var(--color-ink)]">
                  When should stock be deducted?
                </p>
                <label className="mt-3 flex items-start gap-3 text-sm">
                  <input
                    type="radio"
                    name="mode"
                    className="mt-1"
                    checked={settings.stockDeductionMode === 'CHECKOUT'}
                    onChange={() => setSettings({ ...settings, stockDeductionMode: 'CHECKOUT' })}
                  />
                  <span>
                    <span className="text-[var(--color-ink)]">At checkout</span>
                    <span className="block text-[var(--color-stone)]">
                      Stock goes down the moment an order is placed. Simple and the default.
                    </span>
                  </span>
                </label>
                <label className="mt-3 flex items-start gap-3 text-sm">
                  <input
                    type="radio"
                    name="mode"
                    className="mt-1"
                    checked={settings.stockDeductionMode === 'PAYMENT'}
                    onChange={() => setSettings({ ...settings, stockDeductionMode: 'PAYMENT' })}
                  />
                  <span>
                    <span className="text-[var(--color-ink)]">On payment / confirmation</span>
                    <span className="block text-[var(--color-stone)]">
                      Stock is only reserved at checkout and deducted when the order is marked paid
                      or moved to Processing or later.
                    </span>
                  </span>
                </label>
              </div>

              <div>
                <p className={labelClass}>Auto-cancel unpaid online orders after (minutes)</p>
                <input
                  type="number"
                  min={0}
                  className={`${inputClass} mt-1 w-32`}
                  value={settings.reservationTimeoutMinutes}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      reservationTimeoutMinutes: Number(e.target.value),
                    })
                  }
                />
                <p className="mt-2 text-xs text-[var(--color-stone)]">
                  Applies only to orders that use an online payment method and are still unpaid.
                  Cash on Delivery orders never time out. Enter 0 to switch this off. Stock from a
                  timed-out order returns automatically.
                </p>
              </div>

              <div className="flex items-center gap-5">
                <button
                  type="submit"
                  disabled={saving}
                  className="bg-[var(--color-ink)] px-5 py-2 text-sm text-[var(--color-paper)] hover:bg-[var(--color-marigold)] hover:text-[var(--color-ink)] disabled:opacity-50"
                >
                  {saving ? 'Saving…' : 'Save rules'}
                </button>
                <button type="button" onClick={runSweep} className="text-sm underline">
                  Run timeout check now
                </button>
              </div>
            </form>
          )}
        </div>
      )}
    </div>
  );
}
