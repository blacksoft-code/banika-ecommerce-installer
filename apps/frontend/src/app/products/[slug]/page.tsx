'use client';

import { useEffect, useMemo, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { apiClient } from '@/lib/api-client';
import { Navbar } from '@/components/Navbar';
import { useAuth } from '@/context/AuthContext';

type AttrValue = {
  id: string;
  value: string;
  colorHex: string | null;
  attribute: { id: string; name: string };
};

type Variant = {
  id: string;
  sku: string | null;
  price: number;
  discountPrice: number | null;
  stock: number;
  image: string | null;
  attributes: { attributeValue: AttrValue }[];
};

type Product = {
  id: string;
  type: 'SIMPLE' | 'VARIABLE' | 'DIGITAL' | 'EXTERNAL';
  name: string;
  slug: string;
  sku: string | null;
  shortDescription: string | null;
  description: string | null;
  price: number;
  discountPrice: number | null;
  images: string[];
  stock: number;
  lowStockThreshold: number;
  externalUrl: string | null;
  externalButtonText: string | null;
  category: { name: string };
  brand: { name: string; slug: string } | null;
  variants: Variant[];
};

type Group = { id: string; name: string; values: AttrValue[] };

export default function ProductDetailPage() {
  const params = useParams<{ slug: string }>();
  const router = useRouter();
  const { token } = useAuth();

  const [product, setProduct] = useState<Product | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [activeImage, setActiveImage] = useState(0);
  const [useVariantImage, setUseVariantImage] = useState(false);
  const [selected, setSelected] = useState<Record<string, string>>({});
  const [quantity, setQuantity] = useState(1);
  const [adding, setAdding] = useState(false);
  const [message, setMessage] = useState('');
  const [wishlistMsg, setWishlistMsg] = useState('');

  useEffect(() => {
    apiClient<Product>(`/products/slug/${params.slug}`)
      .then(setProduct)
      .catch(() => setNotFound(true));
  }, [params.slug]);

  // variants থেকে option-group তৈরি (Size: S/M/L, Color: Red/Blue …)
  const groups: Group[] = useMemo(() => {
    const map = new Map<string, Group>();
    (product?.variants ?? []).forEach((v) =>
      v.attributes.forEach(({ attributeValue }) => {
        const attr = attributeValue.attribute;
        if (!map.has(attr.id)) map.set(attr.id, { id: attr.id, name: attr.name, values: [] });
        const group = map.get(attr.id)!;
        if (!group.values.some((x) => x.id === attributeValue.id)) {
          group.values.push(attributeValue);
        }
      }),
    );
    return [...map.values()];
  }, [product]);

  const selectedVariant: Variant | null = useMemo(() => {
    if (!product || groups.length === 0 || !groups.every((g) => selected[g.id])) return null;
    return (
      product.variants.find((v) => {
        const ids = new Set(v.attributes.map((a) => a.attributeValue.id));
        return groups.every((g) => ids.has(selected[g.id]));
      }) ?? null
    );
  }, [product, groups, selected]);

  function isOptionAvailable(groupId: string, valueId: string) {
    return (product?.variants ?? []).some((v) => {
      if (v.stock <= 0) return false;
      const ids = new Set(v.attributes.map((a) => a.attributeValue.id));
      if (!ids.has(valueId)) return false;
      return groups.every((g) => g.id === groupId || !selected[g.id] || ids.has(selected[g.id]));
    });
  }

  function selectOption(groupId: string, valueId: string) {
    setSelected((prev) => ({ ...prev, [groupId]: valueId }));
    setUseVariantImage(true);
    setQuantity(1);
  }

  async function handleAddToCart() {
    if (!product) return;
    setAdding(true);
    setMessage('');
    try {
      const guestToken = localStorage.getItem('banika_guest_token');
      const authToken = localStorage.getItem('banika_token');

      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/api/cart/items`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
          ...(guestToken ? { 'x-guest-token': guestToken } : {}),
        },
        body: JSON.stringify({
          productId: product.id,
          quantity: product.type === 'DIGITAL' ? 1 : quantity,
          ...(selectedVariant ? { variantId: selectedVariant.id } : {}),
        }),
      });

      const newGuestToken = res.headers.get('x-guest-token');
      if (newGuestToken) {
        localStorage.setItem('banika_guest_token', newGuestToken);
      }

      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.message || 'Could not add to cart.');
      }

      setMessage('Added to cart.');
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Something went wrong.');
    } finally {
      setAdding(false);
    }
  }

  async function handleAddToWishlist() {
    if (!product) return;
    if (!token) {
      setWishlistMsg('Please log in to save items.');
      return;
    }
    try {
      const res = await fetch(
        `${process.env.NEXT_PUBLIC_API_URL}/api/wishlist/${product.id}`,
        { method: 'POST', headers: { Authorization: `Bearer ${token}` } },
      );
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.message);
      }
      setWishlistMsg('Saved to wishlist.');
    } catch (err) {
      setWishlistMsg(err instanceof Error ? err.message : 'Something went wrong.');
    }
  }

  if (notFound) {
    return (
      <div>
        <Navbar />
        <div className="mx-auto max-w-6xl px-6 py-20">
          <p className="text-[var(--color-stone)]">
            This product doesn&apos;t exist.{' '}
            <button onClick={() => router.push('/')} className="underline">
              Back to store
            </button>
          </p>
        </div>
      </div>
    );
  }

  if (!product) {
    return (
      <div>
        <Navbar />
        <div className="mx-auto max-w-6xl px-6 py-20 text-[var(--color-stone)]">Loading…</div>
      </div>
    );
  }

  const isExternal = product.type === 'EXTERNAL';
  const isDigital = product.type === 'DIGITAL';
  const isVariable = product.type === 'VARIABLE';

  const stock = isVariable ? (selectedVariant?.stock ?? 0) : product.stock;
  const lowStock = !isDigital && stock > 0 && stock <= product.lowStockThreshold;

  const base: { price: number; discountPrice: number | null } | null = isVariable
    ? selectedVariant
    : product;
  const priceNow = base ? (base.discountPrice ?? base.price) : product.price;
  const priceWas = base && base.discountPrice ? base.price : null;

  const mainImage =
    useVariantImage && selectedVariant?.image ? selectedVariant.image : product.images[activeImage];

  const canAdd = isVariable
    ? !!selectedVariant && selectedVariant.stock > 0
    : isDigital || product.stock > 0;

  return (
    <div>
      <Navbar />
      <div className="mx-auto grid max-w-6xl grid-cols-1 gap-12 px-6 py-14 lg:grid-cols-2">
        {/* Gallery */}
        <div>
          <div className="aspect-square bg-[var(--color-ink)]/5">
            {mainImage && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={mainImage} alt={product.name} className="h-full w-full object-cover" />
            )}
          </div>
          {product.images.length > 1 && (
            <div className="mt-3 flex gap-3">
              {product.images.map((url, i) => (
                <button
                  key={url + i}
                  onClick={() => {
                    setActiveImage(i);
                    setUseVariantImage(false);
                  }}
                  className={`h-16 w-16 bg-[var(--color-ink)]/5 ${
                    !useVariantImage && i === activeImage
                      ? 'outline outline-2 outline-[var(--color-marigold)]'
                      : ''
                  }`}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={url} alt="" className="h-full w-full object-cover" />
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Details */}
        <div>
          <p className="text-sm text-[var(--color-stone)]">{product.category.name}</p>
          {product.brand && (
            <p className="mt-1 text-sm">
              <span className="text-[var(--color-stone)]">Brand: </span>
              <Link
                href={`/brand/${product.brand.slug}`}
                className="underline underline-offset-4 hover:text-[var(--color-marigold)]"
              >
                {product.brand.name}
              </Link>
            </p>
          )}

          <h1 className="mt-2 font-[var(--font-display)] text-3xl text-[var(--color-ink)]">
            {product.name}
          </h1>

          {product.shortDescription && (
            <p className="mt-3 text-[var(--color-stone)]">{product.shortDescription}</p>
          )}

          <p className="mt-4 text-xl text-[var(--color-bazaar-green)]">
            {isVariable && !selectedVariant && (
              <span className="mr-2 text-base text-[var(--color-stone)]">From</span>
            )}
            ৳{priceNow}
            {priceWas && (
              <span className="ml-3 text-base text-[var(--color-stone)] line-through">
                ৳{priceWas}
              </span>
            )}
          </p>

          {product.description && (
            <p className="mt-6 max-w-md whitespace-pre-line text-sm leading-relaxed text-[var(--color-stone)]">
              {product.description}
            </p>
          )}

          {/* Variant picker */}
          {isVariable && groups.length === 0 && (
            <p className="mt-6 text-sm text-[var(--color-clay)]">Currently unavailable.</p>
          )}
          {isVariable &&
            groups.map((group) => (
              <div key={group.id} className="mt-6">
                <p className="text-sm text-[var(--color-stone)]">
                  {group.name}
                  {selected[group.id] && (
                    <span className="ml-2 text-[var(--color-ink)]">
                      {group.values.find((v) => v.id === selected[group.id])?.value}
                    </span>
                  )}
                </p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {group.values.map((v) => {
                    const isSelected = selected[group.id] === v.id;
                    const available = isOptionAvailable(group.id, v.id);
                    return (
                      <button
                        key={v.id}
                        onClick={() => selectOption(group.id, v.id)}
                        disabled={!available && !isSelected}
                        className={`flex items-center gap-2 border px-3 py-1.5 text-sm ${
                          isSelected
                            ? 'border-[var(--color-marigold)] text-[var(--color-ink)]'
                            : 'border-[var(--color-ink)]/20 text-[var(--color-ink)]'
                        } ${!available && !isSelected ? 'line-through opacity-40' : ''}`}
                      >
                        {v.colorHex && (
                          <span
                            className="h-3.5 w-3.5 rounded-full border border-[var(--color-ink)]/20"
                            style={{ backgroundColor: v.colorHex }}
                          />
                        )}
                        {v.value}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}

          {(selectedVariant?.sku || product.sku) && (
            <p className="mt-6 text-xs text-[var(--color-stone)]">
              SKU: {selectedVariant?.sku ?? product.sku}
            </p>
          )}

          {isExternal ? (
            <a
              href={product.externalUrl ?? '#'}
              target="_blank"
              rel="noopener noreferrer sponsored"
              className="mt-8 block bg-[var(--color-ink)] py-2.5 text-center text-sm font-medium text-[var(--color-paper)] transition hover:bg-[var(--color-marigold)] hover:text-[var(--color-ink)]"
            >
              {product.externalButtonText || 'Buy on partner site'}
            </a>
          ) : (
            <>
              {isDigital ? (
                <p className="mt-4 text-sm text-[var(--color-stone)]">
                  Digital product. Your download link appears in your order once it&apos;s
                  confirmed.
                </p>
              ) : (
                (!isVariable || selectedVariant) && (
                  <p
                    className={`mt-4 text-sm ${
                      stock === 0 || lowStock
                        ? 'text-[var(--color-clay)]'
                        : 'text-[var(--color-stone)]'
                    }`}
                  >
                    {stock === 0 ? 'Out of stock' : lowStock ? `Only ${stock} left` : 'In stock'}
                  </p>
                )
              )}

              {isVariable && groups.length > 0 && !selectedVariant && (
                <p className="mt-4 text-sm text-[var(--color-stone)]">Select your options.</p>
              )}

              <div className="mt-6 flex items-center gap-4">
                {!isDigital && (
                  <input
                    type="number"
                    min={1}
                    max={Math.max(1, stock)}
                    value={quantity}
                    onChange={(e) => setQuantity(Number(e.target.value))}
                    className="w-16 border-b border-[var(--color-ink)]/20 bg-transparent py-2 text-sm outline-none focus:border-[var(--color-marigold)]"
                  />
                )}
                <button
                  onClick={handleAddToCart}
                  disabled={adding || !canAdd}
                  className="flex-1 bg-[var(--color-ink)] py-2.5 text-sm font-medium text-[var(--color-paper)] transition hover:bg-[var(--color-marigold)] hover:text-[var(--color-ink)] disabled:opacity-50"
                >
                  {adding
                    ? 'Adding…'
                    : isVariable && !selectedVariant
                      ? 'Select options'
                      : !canAdd
                        ? 'Unavailable'
                        : 'Add to cart'}
                </button>
              </div>

              {message && (
                <p className="mt-4 text-sm text-[var(--color-bazaar-green)]">{message}</p>
              )}
            </>
          )}

          <button
            onClick={handleAddToWishlist}
            className="mt-4 text-sm text-[var(--color-ink)] underline underline-offset-4"
          >
            Save for later
          </button>
          {wishlistMsg && <p className="mt-2 text-sm text-[var(--color-stone)]">{wishlistMsg}</p>}
        </div>
      </div>
    </div>
  );
}