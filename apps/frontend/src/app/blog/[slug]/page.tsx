import Link from 'next/link';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Navbar } from '@/components/Navbar';
import { BlogCard } from '@/components/BlogCard';
import { BlogContent } from '@/components/BlogContent';
import { blogFetch, formatDate, safeDecode, type BlogPostFull } from '@/lib/blog-api';

type Props = { params: Promise<{ slug: string }> };

function load(slug: string) {
  return blogFetch<BlogPostFull>(`/posts/slug/${encodeURIComponent(safeDecode(slug))}`);
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const post = await load(slug);
  if (!post) return { title: 'Article not found' };

  const title = post.metaTitle || post.title;
  const description = post.metaDescription || post.excerpt || undefined;

  return {
    title,
    description,
    openGraph: {
      title,
      description,
      type: 'article',
      publishedTime: post.publishedAt,
      images: post.coverImage ? [post.coverImage] : undefined,
    },
  };
}

export default async function BlogPostPage({ params }: Props) {
  const { slug } = await params;
  const post = await load(slug);
  if (!post) notFound();

  const width =
    post.layout === 'WIDE' ? 'max-w-4xl' : post.layout === 'MINIMAL' ? 'max-w-xl' : 'max-w-2xl';
  const showCover = post.layout !== 'MINIMAL' && !!post.coverImage;

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'BlogPosting',
    headline: post.title,
    datePublished: post.publishedAt,
    description: post.metaDescription || post.excerpt || undefined,
    image: post.coverImage || undefined,
    author: post.author ? { '@type': 'Person', name: post.author.name } : undefined,
  };

  return (
    <div>
      <Navbar />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c') }}
      />

      <article className="mx-auto px-6 py-14">
        <header className={`mx-auto ${width}`}>
          {post.category && (
            <Link
              href={`/blog?category=${post.category.slug}`}
              className="text-sm text-[var(--color-stone)] hover:text-[var(--color-marigold)]"
            >
              {post.category.name}
            </Link>
          )}
          <h1 className="mt-2 font-[var(--font-display)] text-4xl leading-tight text-[var(--color-ink)]">
            {post.title}
          </h1>
          <p className="mt-4 text-sm text-[var(--color-stone)]">
            {post.author ? `${post.author.name} · ` : ''}
            {formatDate(post.publishedAt)} · {post.readingMinutes} min read
          </p>
        </header>

        {showCover && (
          <div className="mx-auto mt-10 max-w-4xl">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={post.coverImage as string} alt={post.title} className="w-full" />
          </div>
        )}

        <div className={`mx-auto mt-10 ${width}`}>
          <BlogContent blocks={post.content} />

          {post.tags.length > 0 && (
            <div className="mt-12 flex flex-wrap gap-3 border-t border-[var(--color-ink)]/10 pt-6 text-sm">
              {post.tags.map((t) => (
                <Link
                  key={t.slug}
                  href={`/blog?tag=${t.slug}`}
                  className="text-[var(--color-stone)] hover:text-[var(--color-marigold)]"
                >
                  #{t.name}
                </Link>
              ))}
            </div>
          )}
        </div>
      </article>

      {post.related.length > 0 && (
        <section className="border-t border-[var(--color-ink)]/10 py-14">
          <div className="mx-auto max-w-6xl px-6">
            <h2 className="font-[var(--font-display)] text-2xl text-[var(--color-ink)]">
              Keep reading
            </h2>
            <div className="mt-8 grid grid-cols-1 gap-x-8 gap-y-12 sm:grid-cols-2 lg:grid-cols-3">
              {post.related.map((p) => (
                <BlogCard key={p.id} post={p} />
              ))}
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
