import { Fragment, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useLocation } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { PageHeader } from '../../components/ui/PageHeader';
import { SearchInput } from '../../components/ui/SearchInput';
import { EmptyState } from '../../components/ui/EmptyState';
import type { ShopFeatureKey } from '../../types';
import { parseMarkdown, searchSections, splitSections, type Block, type Inline } from './markdown';
// Rehber derleme anında metin olarak gömülür (docs/REHBER.md'nin kopyası; bkz. rehber.test.ts).
import source from './rehber.md?raw';

const FEATURES: ShopFeatureKey[] = ['corel', 'network', 'directory', 'trade'];

function InlineView({ nodes }: { nodes: Inline[] }) {
  return (
    <>
      {nodes.map((n, i) => {
        switch (n.t) {
          case 'text':
            return <Fragment key={i}>{n.v}</Fragment>;
          case 'strong':
            return (
              <strong key={i} className="font-semibold text-slate-900">
                <InlineView nodes={n.c} />
              </strong>
            );
          case 'em':
            return (
              <em key={i}>
                <InlineView nodes={n.c} />
              </em>
            );
          case 'code':
            return (
              <code key={i} className="rounded bg-slate-100 px-1 py-0.5 text-[0.9em] dark:bg-slate-800">
                {n.v}
              </code>
            );
          case 'link':
            return n.external ? (
              <a key={i} href={n.href} target="_blank" rel="noopener noreferrer" className="text-blue-700 underline dark:text-blue-400">
                <InlineView nodes={n.c} />
              </a>
            ) : (
              <a key={i} href={n.href} className="text-blue-700 underline dark:text-blue-400">
                <InlineView nodes={n.c} />
              </a>
            );
        }
      })}
    </>
  );
}

const HEADING_CLASS: Record<number, string> = {
  1: 'text-xl font-bold',
  2: 'mt-2 text-lg font-bold border-b border-slate-200 pb-1 dark:border-slate-700',
  3: 'mt-3 text-base font-semibold',
  4: 'mt-2 text-sm font-semibold',
};

function BlockView({ block }: { block: Block }): ReactNode {
  switch (block.t) {
    case 'heading': {
      const Tag = `h${Math.min(block.level + 1, 6)}` as 'h2';
      return (
        <Tag id={block.id} className={`scroll-mt-20 text-slate-900 ${HEADING_CLASS[block.level]}`}>
          <InlineView nodes={block.c} />
        </Tag>
      );
    }
    case 'paragraph':
      return (
        <p className="text-sm leading-relaxed text-slate-700 dark:text-slate-300">
          <InlineView nodes={block.c} />
        </p>
      );
    case 'list': {
      const items = block.items.map((item, i) => (
        <li key={i} className="space-y-1">
          {/* Tek paragraflık madde satır içi yazılır (fazladan boşluk olmasın). */}
          {item.length === 1 && item[0].t === 'paragraph' ? (
            <InlineView nodes={item[0].c} />
          ) : (
            <BlocksView blocks={item} />
          )}
        </li>
      ));
      return block.ordered ? (
        <ol start={block.start} className="list-decimal space-y-1 pl-6 text-sm leading-relaxed text-slate-700 dark:text-slate-300">
          {items}
        </ol>
      ) : (
        <ul className="list-disc space-y-1 pl-6 text-sm leading-relaxed text-slate-700 dark:text-slate-300">{items}</ul>
      );
    }
    case 'table':
      return (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[28rem] border-collapse text-left text-sm">
            <thead>
              <tr>
                {block.head.map((c, i) => (
                  <th key={i} className="border-b border-slate-300 px-2 py-1.5 text-xs font-semibold text-slate-600 dark:border-slate-600 dark:text-slate-300">
                    <InlineView nodes={c} />
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {block.rows.map((row, r) => (
                <tr key={r} className="align-top">
                  {row.map((c, i) => (
                    <td key={i} className="border-b border-slate-100 px-2 py-1.5 text-slate-700 dark:border-slate-800 dark:text-slate-300">
                      <InlineView nodes={c} />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    case 'quote':
      return (
        <div className="space-y-1 rounded-lg border-l-4 border-blue-400 bg-blue-50 px-3 py-2 dark:bg-blue-950/30">
          <BlocksView blocks={block.c} />
        </div>
      );
    case 'code':
      return (
        <pre className="overflow-x-auto rounded-lg bg-slate-100 p-2 text-xs dark:bg-slate-800">
          <code>{block.v}</code>
        </pre>
      );
    case 'hr':
      return <hr className="border-slate-200 dark:border-slate-700" />;
  }
}

function BlocksView({ blocks }: { blocks: Block[] }) {
  return (
    <>
      {blocks.map((b, i) => (
        <BlockView key={i} block={b} />
      ))}
    </>
  );
}

/**
 * Yardım / kullanım rehberi. Rehber metni uygulamayla birlikte gelir (çevrimdışı da açılır). Ekranlardaki "?"
 * düğmeleri buraya bölüm adresiyle gelir (/help#teklif). Kapalı özelliklerin bölümleri bu işletmede görünmez.
 */
export function HelpPage() {
  const { hasFeature, isOwner } = useAuth();
  const { hash } = useLocation();
  const [query, setQuery] = useState('');

  const enabledKey = FEATURES.map((f) => (hasFeature(f) ? f : '')).join(',') + (isOwner ? ',sahip' : '');
  const { intro, sections } = useMemo(() => {
    const on = new Set(enabledKey.split(',').filter(Boolean));
    return splitSections(parseMarkdown(source, { visible: (key) => on.has(key) }));
  }, [enabledKey]);
  const shown = useMemo(() => searchSections(sections, query), [sections, query]);

  // Adresteki bölüme git (ekranlardaki "?" bağlantıları ve içindekiler).
  useEffect(() => {
    if (!hash || query) return;
    const el = document.getElementById(decodeURIComponent(hash.slice(1)));
    el?.scrollIntoView({ block: 'start' });
  }, [hash, query, sections]);

  return (
    <div className="space-y-3">
      <PageHeader
        icon="❓"
        title="Kullanım rehberi"
        subtitle="İlk kurulumdan teklife, işe, tahsilata kadar bütün iş akışları. Ekranlardaki “?” düğmesi rehberin ilgili bölümünü açar."
      />
      <SearchInput
        value={query}
        onChange={setQuery}
        placeholder="Rehberde ara… (ör. kapora, fire, m², portal)"
        aria-label="Rehberde ara"
      />
      <div className="grid items-start gap-4 lg:grid-cols-[16rem_minmax(0,1fr)]">
        <nav aria-label="İçindekiler" className="card !p-3 lg:sticky lg:top-4 lg:max-h-[calc(100vh-2rem)] lg:overflow-y-auto">
          <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">İçindekiler</p>
          <ol className="space-y-1 text-sm">
            {shown.map((s) => (
              <li key={s.id}>
                <a href={`#${s.id}`} className="font-medium text-slate-800 hover:underline dark:text-slate-200">
                  {s.title}
                </a>
                {s.subs.length > 0 && (
                  <ul className="mt-0.5 hidden space-y-0.5 border-l border-slate-200 pl-2 text-xs lg:block dark:border-slate-700">
                    {s.subs.map((sub) => (
                      <li key={sub.id}>
                        <a href={`#${sub.id}`} className="text-slate-500 hover:text-slate-800 hover:underline dark:hover:text-slate-200">
                          {sub.title}
                        </a>
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            ))}
          </ol>
        </nav>
        <article className="card min-w-0 space-y-3">
          {!query && <BlocksView blocks={intro.filter((b) => !(b.t === 'heading' && b.level === 1))} />}
          {shown.length === 0 ? (
            <EmptyState always icon="🔍" title="Bu sözcüklerle bölüm bulunamadı" hint="Daha kısa ya da farklı bir sözcük deneyin." />
          ) : (
            shown.map((s) => (
              <section key={s.id} className="space-y-3">
                <BlocksView blocks={s.blocks} />
              </section>
            ))
          )}
        </article>
      </div>
    </div>
  );
}
