import Link from 'next/link';

export type ListProduct = {
  id: string;
  type: 'SIMPLE' | 'VARIABLE' | 'DIGITAL' | 'EXTERNAL';
  name: string;
  slug: string;
  price: number;
  discountPrice: number | null;
  stock: number;
  images: string[];
};

export function ProductCard({ product }: { product: ListProduct }) {
  const soldOut =
    (product.type === 'SIMPLE' || product.type === 'VARIABLE') && product.stock <= 0;
  const isVariable = product.type === 'VARIABLE';

  return (
    <Link href={`/products/${product.slug}`} className="group">
      <div className="relative aspect-square bg-[var(--color-ink)]/5">
        {product.images[0] && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={product.images[0]} alt={product.name} className="h-full w-full object-cover" />
        )}
        {soldOut && (
          <span className="absolute left-0 top-0 bg-[var(--color-ink)] px-2 py-1 text-xs text-[var(--color-paper)]">
            Sold out
          </span>
        )}
      </div>
      <p className="mt-3 text-sm text-[var(--color-ink)] group-hover:text-[var(--color-marigold)]">
        {product.name}
      </p>
      <p className="mt-1 text-sm text-[var(--color-bazaar-green)]">
        {isVariable && <span className="mr-1 text-[var(--color-stone)]">From</span>}৳
        {product.discountPrice ?? product.price}
        {!isVariable && product.discountPrice && (
          <span className="ml-2 text-[var(--color-stone)] line-through">৳{product.price}</span>
        )}
      </p>
    </Link>
  );
}