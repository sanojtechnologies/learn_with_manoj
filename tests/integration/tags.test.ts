import { describe, expect, it } from 'vitest';
import {
  $,
  $$,
  SERIES_TAGS,
  canonicalOf,
  dom,
  hrefs,
  jsonLdOfType,
  loadPosts,
  loadTags,
  meta,
  postHref,
  postsWithTag,
  text,
} from './helpers';

const PILLARS = ['system-design', 'design-patterns', 'ai', 'software-engineering'];
const SERIES_SLUGS = Object.values(SERIES_TAGS).flatMap((s) => s.tags);
const plural = (n: number) => (n === 1 ? 'post' : 'posts');

describe('src/pages/tags/index.astro', () => {
  const tags = () => dom('/tags');

  it('has one h1 and counts the real number of topics and posts', () => {
    expect($$(tags(), 'h1').map(text)).toEqual(['Topics']);
    expect(text($(tags(), '.tags-lead'))).toBe(
      `${loadTags().length} topics across ${loadPosts().length} posts. Start with a pillar or any topic.`,
    );
  });

  it('shows the pillar topics, each with the real post count', () => {
    const rows = $$(tags(), 'ol.pillars li.topic-row');
    const present = PILLARS.filter((slug) => loadTags().some((t) => t.slug === slug));
    expect(hrefs(rows.map((r) => $(r, '.row-title a')))).toEqual(present.map((s) => `/tags/${s}`));
    for (const [i, row] of rows.entries()) {
      const n = postsWithTag(present[i]).length;
      expect(text($(row, '.count'))).toBe(`${n} ${plural(n)}`);
      expect(text($(row, 'p')).length).toBeGreaterThan(40);
    }
  });

  it('lists every other topic once, with its count', () => {
    const links = $$(tags(), 'nav[aria-label="More topics"] a');
    const others = loadTags().filter((t) => !PILLARS.includes(t.slug));
    expect(hrefs(links).sort()).toEqual(others.map((t) => `/tags/${t.slug}`).sort());
    for (const a of links) {
      const slug = a.getAttribute('href')!.replace('/tags/', '');
      expect(text($(a, '.count'))).toBe(String(postsWithTag(slug).length));
    }
  });

  it('shows no topic twice across the pillars and the rest', () => {
    const all = hrefs([...$$(tags(), 'ol.pillars .row-title a'), ...$$(tags(), 'nav[aria-label="More topics"] a')]);
    expect(new Set(all).size).toBe(all.length);
    expect(all.slice().sort()).toEqual(loadTags().map((t) => `/tags/${t.slug}`).sort());
  });
});

describe('src/pages/tags/[tag].astro', () => {
  const infos = loadTags();

  it('builds a page for every tag', () => {
    expect(infos.length).toBeGreaterThan(0);
    for (const t of infos) expect(() => dom(`/tags/${t.slug}`)).not.toThrow();
  });

  it.each(infos.map((t) => [t.slug, t] as const))('%s: heading, title, canonical and breadcrumb', (slug, t) => {
    const doc = dom(`/tags/${slug}`);
    expect($$(doc, 'h1').map(text)).toEqual([`#${t.tag}`]);
    expect(doc.title).toContain(`#${t.tag}: posts and videos`);
    expect(canonicalOf(doc)).toBe(`https://learnwithmanoj.com/tags/${slug}`);
    expect(text($(doc, 'nav.breadcrumb li[aria-current="page"]'))).toBe(`#${t.tag}`);
    expect(hrefs($$(doc, 'nav.breadcrumb a'))).toEqual(['/tags']);
    const crumbs = jsonLdOfType(doc, 'BreadcrumbList')[0].itemListElement.map((i: { name: string }) => i.name);
    expect(crumbs).toEqual(['Home', 'Topics', `#${t.tag}`]);
  });

  it.each(infos.map((t) => [t.slug, t] as const))('%s: lists exactly its posts and states the real count', (slug, t) => {
    const doc = dom(`/tags/${slug}`);
    const listed = hrefs($$(doc, 'ol.syllabus--page a, ol.rows .row-title a').filter((a) => a.getAttribute('href')!.startsWith('/blog/')));
    expect(listed.slice().sort()).toEqual(t.posts.map(postHref).sort());
    const order = SERIES_SLUGS.includes(slug) ? 'in episode order' : 'newest first';
    expect(text($(doc, '.tag-head .meta'))).toBe(`${t.posts.length} ${plural(t.posts.length)} below, ${order}.`);
    const list = jsonLdOfType(doc, 'CollectionPage')[0];
    expect(list.mainEntity.numberOfItems).toBe(t.posts.length);
    expect(list.mainEntity.itemListElement.map((i: { url: string }) => i.url).sort()).toEqual(
      t.posts.map((p) => `https://learnwithmanoj.com${postHref(p)}`).sort(),
    );
    expect(meta(doc, 'description')!.length).toBeGreaterThan(40);
  });

  const seriesInfos = infos.filter((t) => SERIES_SLUGS.includes(t.slug));
  const plainInfos = infos.filter((t) => !SERIES_SLUGS.includes(t.slug));

  it('has all four series tags', () => {
    expect(seriesInfos.map((t) => t.slug).sort()).toEqual(SERIES_SLUGS.slice().sort());
  });

  it.each(seriesInfos.map((t) => [t.slug, t] as const))('%s: the series tag shows the numbered syllabus in ascending order', (slug) => {
    const doc = dom(`/tags/${slug}`);
    expect($$(doc, 'ol.syllabus--page')).toHaveLength(1);
    expect($$(doc, 'ol.rows .row-title a[href^="/blog/"]')).toHaveLength(0);
    const items = $$(doc, 'ol.syllabus--page > li');
    const nums = items.map((li) => text($(li, '.num')));
    const blank = nums.indexOf('');
    const numbered = (blank === -1 ? nums : nums.slice(0, blank)).map(Number);
    expect(numbered.length).toBeGreaterThan(0);
    expect(numbered.every((n) => Number.isInteger(n) && n > 0)).toBe(true);
    expect(numbered).toEqual(numbered.slice().sort((a, b) => a - b));
    if (blank !== -1) {
      expect(nums.slice(blank).every((n) => n === '')).toBe(true);
      // Unnumbered episodes follow in publication order.
      const dates = items.slice(blank).map((li) => postsWithTag(slug).find((p) => postHref(p) === $(li, 'a').getAttribute('href'))!.pubDate);
      expect(dates).toEqual(dates.slice().sort());
    }
    for (const li of $$(doc, 'ol.syllabus--page > li.is-start')) expect(text($(li, '.start'))).toBe('Start here');
  });

  it.each(plainInfos.map((t) => [t.slug, t] as const))('%s: a topic tag lists its posts newest first', (slug, t) => {
    const doc = dom(`/tags/${slug}`);
    expect($$(doc, 'ol.syllabus--page')).toHaveLength(0);
    const rows = $$(doc, 'ol.rows').find((ol) => ol.querySelector('.row-title a[href^="/blog/"]'));
    expect(rows).toBeDefined();
    const dates = $$(rows!, ':scope > li.row time').map((x) => x.getAttribute('datetime')!);
    expect(dates).toHaveLength(t.posts.length);
    expect(dates).toEqual(dates.slice().sort().reverse());
  });

  it.each(infos.map((t) => [t.slug, t] as const))('%s: related topics share a post with this one', (slug) => {
    const doc = dom(`/tags/${slug}`);
    const related = hrefs($$(doc, '[aria-labelledby="related-topics-heading"] .row-title a')).map((h) => h.replace('/tags/', ''));
    expect(related.length).toBeLessThanOrEqual(5);
    expect(related).not.toContain(slug);
    for (const r of related) {
      const shared = postsWithTag(slug).filter((p) => postsWithTag(r).includes(p));
      expect(shared.length, `${r} shares no post with ${slug}`).toBeGreaterThan(0);
    }
  });
});
