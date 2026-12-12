import { XMLParser } from 'fast-xml-parser';
import { describe, expect, it } from 'vitest';
import {
  $,
  $$,
  SITE,
  canonicalOf,
  dom,
  hrefs,
  jsonLdOf,
  jsonLdOfType,
  loadPosts,
  meta,
  postHref,
  readDist,
  readPage,
  text,
} from './helpers';

describe('src/pages/videos.astro', () => {
  const doc = () => dom('/videos');
  const cards = () => $$(doc(), '.video-grid article.video');

  it('has one h1 and a canonical', () => {
    expect($$(doc(), 'h1').map(text)).toEqual(['Videos']);
    expect(canonicalOf(doc())).toBe(`${SITE}/videos`);
  });

  it('states the number of uploads it shows, or says there are none', () => {
    const lead = text($(doc(), '.page-head .lead'));
    if (cards().length === 0) {
      // YouTube may have been unreachable during the build.
      expect(text($(doc(), 'main'))).toContain('No videos to show yet');
      expect(lead).toContain('All 0 uploads');
    } else {
      expect(lead).toMatch(new RegExp(`^All ${cards().length} uploads from the @LearnwithManoj channel, newest first\\.$`, 'u'));
    }
  });

  it('links the channel handle to YouTube in a new tab', () => {
    const link = $(doc(), '.page-head .lead a');
    expect(link.getAttribute('href')).toBe('https://www.youtube.com/@LearnwithManoj');
    expect(link.getAttribute('target')).toBe('_blank');
    expect(link.getAttribute('rel')).toContain('noopener');
  });

  it('lists each video once, newest first', () => {
    const ids = cards().map((c) => new URL($(c, '.video-title a').getAttribute('href')!).searchParams.get('v'));
    expect(new Set(ids).size).toBe(ids.length);
    const dates = cards().flatMap((c) => $$(c, 'time').map((t) => t.getAttribute('datetime')!));
    expect(dates).toEqual(dates.slice().sort().reverse());
  });

  it('emits a VideoObject for every dated video and nothing for the rest', () => {
    const graph = jsonLdOf(doc()).find((b) => b['@graph'])!['@graph'] as Array<Record<string, string>>;
    const dated = cards().filter((c) => c.querySelector('time'));
    expect(graph).toHaveLength(dated.length);
    for (const video of graph) {
      expect(video['@type']).toBe('VideoObject');
      expect(video.contentUrl).toMatch(/^https:\/\/www\.youtube\.com\/watch\?v=[\w-]{11}$/u);
    }
  });

  it('ends with the subscribe band', () => {
    expect($$(doc(), 'section.close')).toHaveLength(1);
  });
});

describe('src/pages/about.astro', () => {
  const doc = () => dom('/about');

  it('has one h1, a canonical and a breadcrumb', () => {
    expect($$(doc(), 'h1').map(text)).toEqual(['About LearnwithManoj']);
    expect(canonicalOf(doc())).toBe(`${SITE}/about`);
    const crumbs = jsonLdOfType(doc(), 'BreadcrumbList')[0];
    expect(crumbs.itemListElement.map((i: { name: string }) => i.name)).toEqual(['Home', 'About']);
  });

  it('introduces the site, the channel and the author', () => {
    const prose = text($(doc(), '.about-prose'));
    expect(prose).toContain('written companion to the @LearnwithManoj YouTube channel');
    expect(prose).toContain('Never stop Learning.');
    expect($$(doc(), '.about-prose h2').map(text)).toEqual([
      'How the blog and the channel work together',
      'What you’ll find here',
      'Where to follow along',
      '1:1 career coaching',
      'How this site is built',
    ]);
  });

  it('links the topic areas and the follow-along pages', () => {
    const links = hrefs($$(doc(), '.about-prose a'));
    for (const href of ['/tags/system-design', '/tags/design-patterns', '/tags/ai', '/tags/ai-masterclass', '/tags/ai-explained', '/tags/software-engineering', '/rss.xml', '/blog', '/videos', '/tags']) {
      expect(links).toContain(href);
    }
  });

  it('opens outside links in a new tab with noopener', () => {
    const external = $$(doc(), '.about-prose a').filter((a) => /^https?:/u.test(a.getAttribute('href')!));
    expect(external.length).toBeGreaterThanOrEqual(3);
    for (const a of external) {
      expect(a.getAttribute('target')).toBe('_blank');
      expect(a.getAttribute('rel')).toContain('noopener');
    }
  });

  it('makes only the privacy claims the site can keep', () => {
    const prose = text($(doc(), '.about-prose'));
    expect(prose).toContain('no ad trackers or cookies');
    expect(prose).toContain('Vercel Web Analytics');
  });

  it('ends with the subscribe band', () => {
    expect($$(doc(), 'section.close')).toHaveLength(1);
  });
});

describe('src/pages/404.astro', () => {
  const doc = () => dom('/404');

  it('has one h1 and offers ways back', () => {
    expect($$(doc(), 'h1').map(text)).toEqual(['404: page not found']);
    expect(hrefs($$(doc(), '.hero-actions a'))).toEqual(['/', '/blog']);
  });

  it('asks search engines not to index it', () => {
    expect(meta(doc(), 'robots')).toBe('noindex,nofollow');
    expect(doc().title).toContain('Page not found');
  });

  it('carries no structured data', () => {
    expect(jsonLdOf(doc())).toEqual([]);
  });

  it('keeps the normal header and footer', () => {
    expect($$(doc(), 'header.site-bar')).toHaveLength(1);
    expect($$(doc(), 'footer.site-foot')).toHaveLength(1);
  });
});

describe('src/pages/rss.xml.ts', () => {
  const xml = () => readDist('rss.xml');
  const feed = () => {
    const parsed = new XMLParser({ ignoreAttributes: false }).parse(xml());
    const channel = parsed.rss.channel;
    const items = (Array.isArray(channel.item) ? channel.item : [channel.item]) as Array<Record<string, any>>; // eslint-disable-line @typescript-eslint/no-explicit-any
    return { channel, items };
  };

  it('is well-formed RSS 2.0', () => {
    expect(xml().startsWith('<?xml')).toBe(true);
    expect(new XMLParser({ ignoreAttributes: false }).parse(xml()).rss['@_version']).toBe('2.0');
    expect(feed().channel.title).toBe('LearnwithManoj');
    expect(feed().channel.language).toBe('en-us');
  });

  it('has one item per post', () => {
    const { items } = feed();
    expect(items).toHaveLength(loadPosts().length);
    expect(items.map((i) => i.title).sort()).toEqual(loadPosts().map((p) => p.title).sort());
  });

  it('lists the newest posts first, each with a valid date and its tags', () => {
    const { items } = feed();
    const times = items.map((i) => Date.parse(i.pubDate));
    expect(times.every((t) => !Number.isNaN(t))).toBe(true);
    expect(times).toEqual(times.slice().sort((a, b) => b - a));
    const bySlug = new Map(loadPosts().map((p) => [p.title, p]));
    for (const item of items) {
      const post = bySlug.get(item.title)!;
      expect(new Date(item.pubDate).toISOString().slice(0, 10)).toBe(post.pubDate);
      expect(item.description).toBe(post.description);
      expect([item.category].flat()).toEqual(post.tags);
    }
  });

  // Known bug: rss() adds a trailing slash. Fixing it changes every guid, so feed
  // readers may show old posts as new; waiting for the owner's decision.
  it.fails('links every item to the same URL as the page canonical', () => {
    const { items } = feed();
    const byTitle = new Map(loadPosts().map((p) => [p.title, p]));
    for (const item of items) {
      expect(item.link, item.title).toBe(`${SITE}${postHref(byTitle.get(item.title)!)}`);
    }
  });

  it('is advertised from every page head', () => {
    expect($(dom('/'), 'link[rel="alternate"][type="application/rss+xml"]').getAttribute('href')).toBe(`${SITE}/rss.xml`);
    expect(readPage('/blog')).toContain('application/rss+xml');
  });
});
