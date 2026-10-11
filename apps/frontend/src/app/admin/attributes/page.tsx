'use client';

import { useEffect, useState } from 'react';
import { adminFetch } from '@/lib/admin-client';

type Value = { id: string; value: string; colorHex: string | null };
type Attribute = { id: string; name: string; values: Value[] };

export default function AdminAttributesPage() {
  const [attributes, setAttributes] = useState<Attribute[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [newName, setNewName] = useState('');
  const [newValues, setNewValues] = useState('');

  const [valueInputs, setValueInputs] = useState<Record<string, string>>({});
  const [colorInputs, setColorInputs] = useState<Record<string, string>>({});
  const [useColor, setUseColor] = useState<Record<string, boolean>>({});

  function loadAll() {
    setLoading(true);
    adminFetch<Attribute[]>('/attributes')
      .then(setAttributes)
      .finally(() => setLoading(false));
  }

  useEffect(loadAll, []);

  async function createAttribute(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    try {
      const values = newValues
        .split(',')
        .map((v) => v.trim())
        .filter(Boolean)
        .map((value) => ({ value }));
      await adminFetch('/attributes', { method: 'POST', body: { name: newName, values } });
      setNewName('');
      setNewValues('');
      loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create attribute.');
    }
  }

  async function addValue(attributeId: string) {
    const value = (valueInputs[attributeId] ?? '').trim();
    if (!value) return;
    setError('');
    try {
      await adminFetch(`/attributes/${attributeId}/values`, {
        method: 'POST',
        body: {
          value,
          colorHex: useColor[attributeId] ? (colorInputs[attributeId] ?? '#000000') : undefined,
        },
      });
      setValueInputs({ ...valueInputs, [attributeId]: '' });
      loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not add value.');
    }
  }

  async function removeValue(valueId: string) {
    setError('');
    try {
      await adminFetch(`/attributes/values/${valueId}`, { method: 'DELETE' });
      loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete value.');
    }
  }

  async function removeAttribute(id: string) {
    if (!confirm('Delete this attribute and all its values?')) return;
    setError('');
    try {
      await adminFetch(`/attributes/${id}`, { method: 'DELETE' });
      loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete attribute.');
    }
  }

  const inputClass =
    'mt-1 w-full border-b border-[var(--color-ink)]/20 bg-transparent py-1.5 text-sm outline-none focus:border-[var(--color-marigold)]';
  const labelClass = 'text-xs text-[var(--color-stone)]';

  return (
    <div>
      <h1 className="font-[var(--font-display)] text-2xl text-[var(--color-ink)]">
        Attributes
      </h1>
      <p className="mt-2 text-sm text-[var(--color-stone)]">
        Options like Size or Color that variable products are built from.
      </p>

      {error && (
        <p className="mt-4 border-l-2 border-[var(--color-clay)] pl-3 text-sm text-[var(--color-clay)]">
          {error}
        </p>
      )}

      <form onSubmit={createAttribute} className="mt-6 grid max-w-xl grid-cols-2 gap-4 border border-[var(--color-ink)]/10 p-5">
        <div>
          <label className={labelClass}>New attribute</label>
          <input
            required
            placeholder="Size"
            className={inputClass}
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
          />
        </div>
        <div>
          <label className={labelClass}>Values (comma separated)</label>
          <input
            placeholder="S, M, L, XL"
            className={inputClass}
            value={newValues}
            onChange={(e) => setNewValues(e.target.value)}
          />
        </div>
        <button
          type="submit"
          className="col-span-2 w-fit bg-[var(--color-ink)] px-5 py-2 text-sm text-[var(--color-paper)] hover:bg-[var(--color-marigold)] hover:text-[var(--color-ink)]"
        >
          Create attribute
        </button>
      </form>

      <div className="mt-8 space-y-6">
        {loading ? (
          <p className="text-[var(--color-stone)]">Loading…</p>
        ) : attributes.length === 0 ? (
          <p className="text-[var(--color-stone)]">No attributes yet.</p>
        ) : (
          attributes.map((attr) => (
            <div key={attr.id} className="border border-[var(--color-ink)]/10 p-5">
              <div className="flex items-center justify-between">
                <p className="font-[var(--font-display)] text-lg">{attr.name}</p>
                <button
                  onClick={() => removeAttribute(attr.id)}
                  className="text-sm text-[var(--color-clay)] underline"
                >
                  Delete
                </button>
              </div>

              <div className="mt-3 flex flex-wrap gap-3">
                {attr.values.map((v) => (
                  <span
                    key={v.id}
                    className="flex items-center gap-2 border border-[var(--color-ink)]/15 px-3 py-1 text-sm"
                  >
                    {v.colorHex && (
                      <span
                        className="h-3 w-3 rounded-full border border-[var(--color-ink)]/20"
                        style={{ backgroundColor: v.colorHex }}
                      />
                    )}
                    {v.value}
                    <button
                      onClick={() => removeValue(v.id)}
                      className="text-[var(--color-clay)]"
                      aria-label={`Remove ${v.value}`}
                    >
                      ×
                    </button>
                  </span>
                ))}
              </div>

              <div className="mt-4 flex flex-wrap items-end gap-4">
                <div>
                  <label className={labelClass}>Add value</label>
                  <input
                    className={inputClass}
                    value={valueInputs[attr.id] ?? ''}
                    onChange={(e) => setValueInputs({ ...valueInputs, [attr.id]: e.target.value })}
                  />
                </div>
                <label className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={!!useColor[attr.id]}
                    onChange={(e) => setUseColor({ ...useColor, [attr.id]: e.target.checked })}
                  />
                  Color swatch
                </label>
                {useColor[attr.id] && (
                  <input
                    type="color"
                    value={colorInputs[attr.id] ?? '#000000'}
                    onChange={(e) => setColorInputs({ ...colorInputs, [attr.id]: e.target.value })}
                    className="h-8 w-10"
                  />
                )}
                <button onClick={() => addValue(attr.id)} className="text-sm underline">
                  Add
                </button>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}