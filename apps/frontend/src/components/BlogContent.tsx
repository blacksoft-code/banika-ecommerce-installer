import type { ReactNode } from 'react';
import type { BlogBlock } from '@/lib/blog-api';

function safeUrl(url: string): string | null {
  const u = url.trim();
  if (/^(https?:|mailto:)/i.test(u) || u.startsWith('/')) return u;
  return null;
}

// **bold**, *italic*, [text](link) — কোনো raw HTML ঢোকে না, তাই নিরাপদ
function renderInline(text: string): ReactNode[] {
  const parts = text.split(/(\*\*[^*]+\*\*|\*[^*]+\*|\[[^\]]+\]\([^)]+\))/g);
  return parts.map((part, i) => {
    if (/^\*\*[^*]+\*\*$/.test(part)) return <strong key={i}>{part.slice(2, -2)}</strong>;
    if (/^\*[^*]+\*$/.test(part)) return <em key={i}>{part.slice(1, -1)}</em>;
    const m = part.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
    if (m) {
      const href = safeUrl(m[2]);
      if (!href) return m[1];
      const external = /^https?:/i.test(href);
      return (
        <a
          key={i}
          href={href}
          {...(external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
          className="underline underline-offset-4 hover:text-[var(--color-marigold)]"
        >
          {m[1]}
        </a>
      );
    }
    return part;
  });
}

export function BlogContent({ blocks }: { blocks: BlogBlock[] }) {
  return (
    <div className="space-y-6 text-base leading-relaxed text-[var(--color-ink)]">
      {blocks.map((b, i) => {
        switch (b.type) {
          case 'heading':
            return b.level === 3 ? (
              <h3 key={i} className="pt-4 font-[var(--font-display)] text-xl">
                {b.text}
              </h3>
            ) : (
              <h2 key={i} className="pt-6 font-[var(--font-display)] text-2xl">
                {b.text}
              </h2>
            );
          case 'paragraph':
            return (
              <p key={i} className="whitespace-pre-line">
                {renderInline(b.text)}
              </p>
            );
          case 'image':
            return (
              <figure key={i}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={b.url} alt={b.caption ?? ''} className="w-full" />
                {b.caption && (
                  <figcaption className="mt-2 text-sm text-[var(--color-stone)]">
                    {b.caption}
                  </figcaption>
                )}
              </figure>
            );
          case 'quote':
            return (
              <blockquote key={i} className="border-l-2 border-[var(--color-marigold)] pl-5">
                <p className="font-[var(--font-display)] text-xl leading-snug">
                  {renderInline(b.text)}
                </p>
                {b.cite && <cite className="mt-2 block text-sm not-italic text-[var(--color-stone)]">{b.cite}</cite>}
              </blockquote>
            );
          case 'list': {
            const Tag = b.ordered ? 'ol' : 'ul';
            return (
              <Tag
                key={i}
                className={`space-y-1 pl-6 ${b.ordered ? 'list-decimal' : 'list-disc'}`}
              >
                {b.items.map((item, j) => (
                  <li key={j}>{renderInline(item)}</li>
                ))}
              </Tag>
            );
          }
          case 'divider':
            return <hr key={i} className="border-[var(--color-ink)]/10" />;
          default:
            return null;
        }
      })}
    </div>
  );
}
