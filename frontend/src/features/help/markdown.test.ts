import { describe, expect, it } from 'vitest';
import { inlineText, parseInline, parseMarkdown, safeLink, searchSections, splitSections, type Block, type Inline } from './markdown';
import source from './rehber.md?raw';
import docsSource from '../../../../docs/REHBER.md?raw';

/** Ağaçtaki bütün bağlantıları toplar. */
function links(nodes: Inline[]): { href: string; external: boolean }[] {
  return nodes.flatMap((n) => (n.t === 'link' ? [{ href: n.href, external: n.external }, ...links(n.c)] : n.t === 'strong' || n.t === 'em' ? links(n.c) : []));
}

describe('rehber dönüştürücüsü: güvenlik', () => {
  it('HTML etiketleri metin kalır, öge olmaz', () => {
    const nodes = parseInline('<script>alert(1)</script> <img src=x onerror=alert(1)>');
    expect(nodes.every((n) => n.t === 'text')).toBe(true);
    expect(inlineText(nodes)).toContain('<script>');
  });

  it('javascript: ve data: bağlantıları bağlantı olmaz', () => {
    expect(safeLink('javascript:alert(1)')).toBeNull();
    expect(safeLink('JaVaScRiPt:alert(1)')).toBeNull();
    expect(safeLink('data:text/html,<b>x</b>')).toBeNull();
    expect(safeLink('docs/API.md')).toBeNull();
    expect(links(parseInline('[tıkla](javascript:alert(1))'))).toEqual([]);
  });

  it('yalnız #bölüm ve http(s) bağlantıları açılır', () => {
    expect(safeLink('#teklif')).toEqual({ href: '#teklif', external: false });
    expect(safeLink('https://ornek.com/a')).toEqual({ href: 'https://ornek.com/a', external: true });
    expect(safeLink('https://x.com/"onmouseover="alert(1)')).toBeNull();
  });

  it('kod bloğundaki HTML olduğu gibi metindir', () => {
    const b = parseMarkdown('```\n<img src=x onerror=alert(1)>\n```');
    expect(b).toEqual([{ t: 'code', v: '<img src=x onerror=alert(1)>' }]);
  });

  it('başlıkta HTML etiketi öge olmaz', () => {
    const [h] = parseMarkdown('## <b onclick=x>Merhaba</b>');
    expect(h.t).toBe('heading');
    expect((h as Extract<Block, { t: 'heading' }>).c.every((n) => n.t === 'text')).toBe(true);
  });
});

describe('rehber dönüştürücüsü: biçim', () => {
  it('kalın, vurgu, kod, liste ve tabloyu çözer', () => {
    const b = parseMarkdown('**a** *b* `c`\n\n- bir\n- iki\n\n| x | y |\n|---|---|\n| 1 | 2 |');
    expect(b.map((x) => x.t)).toEqual(['paragraph', 'list', 'table']);
  });

  it('"göster" bölümleri özelliğe göre gizlenir', () => {
    const md = 'a\n\n<!-- göster: corel -->\ngizli\n<!-- /göster -->\n\nb';
    expect(JSON.stringify(parseMarkdown(md, { visible: () => false }))).not.toContain('gizli');
    expect(JSON.stringify(parseMarkdown(md, { visible: () => true }))).toContain('gizli');
  });
});

describe('docs/REHBER.md', () => {
  const { sections } = splitSections(parseMarkdown(source));

  it('uygulamaya gömülen kopya docs/REHBER.md ile aynıdır', () => {
    expect(source).toBe(docsSource);
  });

  it('on iki bölüm var ve yeni özellikler gerçek metinle yer alır', () => {
    expect(sections).toHaveLength(12);
    const yeni = sections.find((s) => s.id === 'yeni');
    expect(yeni?.subs.map((s) => s.id)).toEqual(['yeni-paketler', 'yeni-cihazlar', 'yeni-onay', 'yeni-musteri-kaydi', 'gelismis-mali', 'yeni-uyum', 'yeni-saha', 'yeni-bildirim', 'isletme-sahibi', 'olay-bildirimi', 'platform-paneli', 'yeni-yakinda']);
    expect(searchSections(sections, 'Seçilenleri kapat').length).toBeGreaterThan(0);
  });

  it('bütün # bağlantıları var olan bir başlığa gider', () => {
    const ids = new Set<string>();
    const hrefs: string[] = [];
    const walk = (bs: Block[]) => {
      for (const b of bs) {
        if (b.t === 'heading') ids.add(b.id);
        if (b.t === 'paragraph') hrefs.push(...links(b.c).map((l) => l.href));
        if (b.t === 'list') b.items.forEach(walk);
        if (b.t === 'quote') walk(b.c);
        if (b.t === 'table') [...b.head, ...b.rows.flat()].forEach((c) => hrefs.push(...links(c).map((l) => l.href)));
      }
    };
    walk(parseMarkdown(source));
    const broken = hrefs.filter((h) => h.startsWith('#') && !ids.has(h.slice(1)));
    expect(broken).toEqual([]);
  });
});
