import Link from 'next/link';
import { formatDate, type BlogCardPost } from '@/lib/blog-api';

export function BlogCard({ post }: { post: BlogCardPost }) {
  return (
    <article className="group">
      <Link href={`/blog/${post.slug}`} className="block">
        <div className="aspect-[16/10] bg-[var(--color-ink)]/5">
          {post.coverImage && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={post.coverImage} alt={post.title} className="h-full w-full object-cover" />
          )}
        </div>
      </Link>
      <div className="mt-4">
        {post.category && (
          <Link
            href={`/blog?category=${post.category.slug}`}
            className="text-sm text-[var(--color-stone)] hover:text-[var(--color-marigold)]"
          >
            {post.category.name}
          </Link>
        )}
        <h2 className="mt-1 font-[var(--font-display)] text-xl text-[var(--color-ink)]">
          <Link href={`/blog/${post.slug}`} className="group-hover:text-[var(--color-marigold)]">
            {post.title}
          </Link>
        </h2>
        {post.excerpt && (
          <p className="mt-2 line-clamp-3 text-sm text-[var(--color-stone)]">{post.excerpt}</p>
        )}
        <p className="mt-3 text-xs text-[var(--color-stone)]">
          {formatDate(post.publishedAt)} · {post.readingMinutes} min read
        </p>
      </div>
    </article>
  );
}
