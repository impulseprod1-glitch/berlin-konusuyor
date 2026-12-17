import { describe, expect, it } from 'vitest';
import { editionSlides, escapeHtml, sponsorHtml } from '../src/render/templates.ts';
import { SAMPLE_STORIES } from '../src/sample.ts';

/** Slide HTML without the numeral spans, for text assertions. */
const plain = (html: string) => html.replace(/<span class="n">(.*?)<\/span>/g, '$1');

describe('editionSlides', () => {
  it('renders a cover plus one slide per story, in order', () => {
    const slides = editionSlides(SAMPLE_STORIES, '2026-10-05');
    expect(slides.map((s) => s.name)).toEqual(['00-cover', '01-story', '02-story', '03-story', '04-story', '05-story']);
    expect(plain(slides[2]!.html)).toContain('02 / 05');
  });

  it('never lets story text inject markup', () => {
    const [, slide] = editionSlides([{ ...SAMPLE_STORIES[0]!, headline: '<script>x</script>' }], '2026-10-05');
    expect(slide!.html).not.toContain('<script>x</script>');
    expect(escapeHtml(`"a" & 'b'`)).toBe('&quot;a&quot; &amp; &#39;b&#39;');
  });
  it('marks the AI-written text on every slide', () => {
    const slides = editionSlides(
      [SAMPLE_STORIES[0]!, { ...SAMPLE_STORIES[1]!, image: undefined }],
      '2026-10-05',
    );
    for (const slide of slides) expect(slide.html).toContain('METİN: YAPAY ZEKÂ DESTEKLİ');
  });

  it('adds a labelled ad slide after the news when there is a sponsor', () => {
    const sponsor = { marka: 'eSIMurg', mesaj: '<b>Mesaj</b>', logo: '../../src/sample.ts', baslangic: '2026-10-01', bitis: '2026-10-31', bulten: 'ikisi' as const, isimGoster: true, dil: 'tr' as const };
    const slides = editionSlides(SAMPLE_STORIES, '2026-10-05', 'Sabah Bülteni', undefined, 'Günün özeti', sponsor);
    const last = slides.at(-1)!;
    expect(last.name).toBe('06-sponsor');
    expect(last.html).toContain('ANZEIGE · REKLAM');
    expect(last.html).not.toContain('<b>Mesaj</b>');
    expect(editionSlides(SAMPLE_STORIES, '2026-10-05').at(-1)!.name).toBe('05-story');
  });

  it('writes the sponsor slide in German when the booking asks for it', () => {
    const sponsor = { marka: 'Laden', mesaj: 'Hallo', logo: '../../src/sample.ts', baslangic: '2026-10-01', bitis: '2026-10-31', bulten: 'ikisi' as const, isimGoster: true, dil: 'de' as const };
    const html = editionSlides(SAMPLE_STORIES, '2026-10-05', 'Sabah Bülteni', undefined, 'Günün özeti', sponsor).at(-1)!.html;
    expect(html).toContain('SPONSOR DIESER AUSGABE');
    expect(html).toContain('ANZEIGE');
    expect(html).not.toContain('BU BÜLTENİN SPONSORU');
  });

  it('shows the campaign offer and code big on the sponsor slide', () => {
    const base = { marka: 'eSIMurg', mesaj: 'Mesaj', logo: '../../src/sample.ts', baslangic: '2026-10-01', bitis: '2026-10-31', bulten: 'ikisi' as const, isimGoster: false, dil: 'tr' as const };
    const html = sponsorHtml({ ...base, kampanya: { ust: 'TÜRKİYE', vurgu: '<5,90 €>', kod: 'BERLIN10' } });
    expect(html).toContain('class="frame sponsor offer"');
    expect(html).toContain('&lt;5,90 €&gt;');
    expect(html).toContain('BERLIN10');
    expect(html).toContain('ANZEIGE · REKLAM');
    expect(sponsorHtml(base)).not.toContain('class="deal"');
  });

  it('titles the evening cover "Akşam özeti"', () => {
    const [cover] = editionSlides(SAMPLE_STORIES, '2026-10-05', 'Akşam Bülteni', undefined, 'Akşam özeti');
    expect(cover!.html).toContain('Akşam<br>özeti');
    expect(cover!.html).toContain('Akşam Bülteni');
  });
});

describe('numerals', () => {
  it('sets digit runs apart and leaves entities alone', async () => {
    const { escNum } = await import('../src/render/templates.ts');
    expect(escNum("€39,90'dan · 20:00")).toBe('€<span class="n">39,90</span>&#39;dan · <span class="n">20:00</span>');
    expect(escNum('15–19 Ara')).toBe('<span class="n">15–19</span> Ara');
  });
});
