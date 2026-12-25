import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { XMLParser } from 'fast-xml-parser';
import { describe, expect, it } from 'vitest';
import { SERIES } from '@/lib/series';
import { $, $$, DIST, SITE, allRoutes, canonicalFor, canonicalOf, dom, loadPosts, meta, pageExists, postHref, readDist, text, walk } from './helpers';

const routes = allRoutes();

interface Ref {
  route: string;
  attr: string;
  value: string;
}

/** Every URL a page points at: anchors, link tags, images and the social image/url metas. */
function references(route: string): Ref[] {
  const doc = dom(route);
  const refs: Ref[] = [];
  const add = (selector: string, attr: string) => {
    for (const el of $$(doc, selector)) {
      const value = el.getAttribute(attr);
      if (value !== null) refs.push({ route, attr: `${el.tagName.toLowerCase()}[${attr}]`, value });
    }
  };
  add('a[href]', 'href');
  add('link[href]', 'href');
  add('img[src]', 'src');
  add('source[src]', 'src');
  add('script[src]', 'src');
  add('meta[property="og:image"], meta[property="og:url"], meta[name="twitter:image"]', 'content');
  return refs;
}

const isInternal = (value: string): boolean =>
  value.startsWith('#') || (value.startsWith('/') && !value.startsWith('//')) || value.startsWith(SITE);

const idsOf = (route: string): Set<string> =>
  new Set(
    $$(dom(route), '[id]')
      .map((e) => e.id)
      .concat($$(dom(route), 'a[name]').map((a) => a.getAttribute('name')!)),
  );

/** Why an internal reference does not resolve, or undefined when it does. */
function problem(ref: Ref): string | undefined {
  const url = new URL(ref.value, `${SITE}${ref.route === '/' ? '/' : ref.route}`);
  const path = decodeURIComponent(url.pathname);
  const fragment = decodeURIComponent(url.hash.slice(1));
  const last = path.split('/').pop() ?? '';
  if (last.includes('.')) {
    return existsSync(join(DIST, path)) ? undefined : `no built file ${path}`;
  }
  const target = path === '' ? '/' : path;
  if (!pageExists(target)) return `no built page ${target}`;
  if (fragment && !idsOf(target).has(fragment)) return `no element with id "${fragment}" on ${target}`;
  return undefined;
}

describe('site-wide: links and anchors', () => {
  it('has pages and links to check', () => {
    expect(routes.length).toBeGreaterThan(20);
    expect(routes.flatMap(references).filter((r) => isInternal(r.value)).length).toBeGreaterThan(500);
  });

  it.each(routes)('%s: every internal link, anchor and asset resolves', (route) => {
    const broken = references(route)
      .filter((r) => isInternal(r.value))
      .map((r) => ({ r, why: problem(r) }))
      .filter((x) => x.why)
      .map((x) => `${x.r.attr} ${x.r.value}: ${x.why}`);
    expect(broken).toEqual([]);
  });

  it.each(routes)('%s: no internal link ends in a trailing slash', (route) => {
    const slashed = references(route)
      .filter((r) => isInternal(r.value))
      .filter((r) => {
        const path = r.value.split(/[?#]/u)[0].replace(SITE, '');
        return path.length > 1 && path.endsWith('/');
      })
      .map((r) => `${r.attr} ${r.value}`);
    expect(slashed).toEqual([]);
  });

  it.each(routes)('%s: ids are unique', (route) => {
    const ids = $$(dom(route), '[id]').map((e) => e.id);
    expect(ids.filter((id, i) => ids.indexOf(id) !== i)).toEqual([]);
  });

  it.each(routes)('%s: links that open a new tab say noopener', (route) => {
    const unsafe = $$(dom(route), 'a[target="_blank"]').filter((a) => !(a.getAttribute('rel') ?? '').includes('noopener'));
    expect(unsafe.map((a) => a.getAttribute('href'))).toEqual([]);
  });

  it('the resolver itself can fail: it rejects a missing page, anchor and file', () => {
    expect(problem({ route: '/', attr: 'a[href]', value: '/no-such-page' })).toBe('no built page /no-such-page');
    expect(problem({ route: '/', attr: 'a[href]', value: '#no-such-id' })).toContain('no element with id');
    expect(problem({ route: '/', attr: 'a[href]', value: '/missing.png' })).toBe('no built file /missing.png');
    expect(problem({ route: '/', attr: 'a[href]', value: '#main' })).toBeUndefined();
  });
});

describe('site-wide: page metadata', () => {
  const duplicates = (values: string[]) => values.filter((v, i) => values.indexOf(v) !== i);

  it('gives every page its own title', () => {
    expect(duplicates(routes.map((r) => dom(r).title))).toEqual([]);
  });

  it('gives every page its own description', () => {
    expect(duplicates(routes.map((r) => meta(dom(r), 'description')!))).toEqual([]);
  });

  it('gives every page its own canonical, matching its route', () => {
    expect(duplicates(routes.map((r) => canonicalOf(dom(r))!))).toEqual([]);
    for (const route of routes) expect(canonicalOf(dom(route))).toBe(canonicalFor(route));
  });

  it.each(routes)('%s: every image has an alt attribute', (route) => {
    const missing = $$(dom(route), 'img').filter((img) => !img.hasAttribute('alt'));
    expect(missing.map((i) => i.getAttribute('src'))).toEqual([]);
  });

  it('has images to check', () => {
    expect(routes.flatMap((r) => $$(dom(r), 'img')).length).toBeGreaterThan(50);
  });
});

describe('site-wide: sitemap, robots and build hygiene', () => {
  const locs = (): string[] => {
    const xml = new XMLParser().parse(readDist('sitemap-0.xml'));
    return [xml.urlset.url].flat().map((u: { loc: string }) => u.loc);
  };

  it('lists every page except the 404, once', () => {
    const expected = routes.filter((r) => r !== '/404').map(canonicalFor).sort();
    expect(locs().slice().sort()).toEqual(expected);
    expect(locs()).not.toContain(`${SITE}/404`);
  });

  it('is announced by the sitemap index', () => {
    expect(readDist('sitemap-index.xml')).toContain(`<loc>${SITE}/sitemap-0.xml</loc>`);
  });

  it('has robots.txt allow crawling and point to the sitemap index', () => {
    const robots = readDist('robots.txt');
    expect(robots).toMatch(/^User-agent: \*$/mu);
    expect(robots).toMatch(/^Allow: \/$/mu);
    expect(robots).not.toMatch(/^Disallow:\s*\/\s*$/mu);
    expect(robots).toContain(`Sitemap: ${SITE}/sitemap-index.xml`);
    expect(existsSync(join(DIST, 'sitemap-index.xml'))).toBe(true);
  });

  it('leaves the Hallmark audit stamp out of every built file', () => {
    const offenders = walk(DIST)
      .filter((f) => /\.(html|css|js|mjs|svg|xml|txt|json|map)$/u.test(f))
      .filter((f) => /hallmark/iu.test(readFileSync(join(DIST, f), 'utf8')));
    expect(offenders).toEqual([]);
  });

  it('serves the favicon and social image the head points at', () => {
    for (const file of ['favicon.svg', 'apple-touch-icon.png', 'og-default.png']) expect(existsSync(join(DIST, file)), file).toBe(true);
  });

  it('shows no placeholder text on any page', () => {
    for (const route of routes) {
      const body = text(dom(route).body);
      for (const bad of ['undefined', 'NaN', '[object Object]', 'lorem ipsum']) expect(body, `${route}: ${bad}`).not.toContain(bad);
    }
  });
});

describe('typography', () => {
  it('sets curly quotes and apostrophes in post prose', () => {
    let curly = 0;
    for (const post of loadPosts()) {
      const prose = $(dom(postHref(post)), '.prose').cloneNode(true) as Element;
      for (const el of prose.querySelectorAll('code, pre, .player')) el.remove();
      const copy = text(prose);
      expect(copy.match(/\w'\w/gu) ?? [], post.slug).toEqual([]);
      curly += copy.match(/\w\u2019\w/gu)?.length ?? 0;
    }
    expect(curly).toBeGreaterThan(0);
  });
});

describe('stylesheet', () => {
  it('writes width queries in the form older Safari understands', () => {
    const css = walk(DIST).filter((f) => f.endsWith('.css')).map(readDist).join('\n');
    expect(css).toMatch(/\(max-width:\s*60rem\)/u);
    expect(css).not.toMatch(/\(width\s*[<>]/u);
  });

  it('lets long code in a table wrap, so tables fit on a phone', () => {
    const css = walk(DIST).filter((f) => f.endsWith('.css')).map(readDist).join('\n');
    expect(css).toMatch(/\.prose :where\(td code\)[^{]*\{\s*overflow-wrap:\s*anywhere/u);
  });
});

describe('redirects', () => {
  const { redirects } = JSON.parse(readFileSync('vercel.json', 'utf8')) as {
    redirects: { source: string; destination: string; permanent: boolean }[];
  };

  it('sends the old NiFi link from the video descriptions to the guide', () => {
    const rule = redirects.find((r) => r.source === '/apache-nifi-overview');
    expect(rule).toMatchObject({ permanent: true });
    expect(loadPosts().map(postHref)).toContain(rule!.destination);
  });
});

describe('series starting points', () => {
  it.each(SERIES.map((s) => [s.slug, s] as const))('%s starts with its first episode', (_, def) => {
    const start = loadPosts().find((p) => postHref(p) === `/blog/${def.start}`)!;
    const doc = dom(`/tags/${def.tags.find((t) => start.tags.includes(t))}`);
    const first = $(doc, 'ol.syllabus--page > li');
    expect(first?.classList.contains('is-start')).toBe(true);
    expect($(first!, 'a').getAttribute('href')).toBe(`/blog/${def.start}`);
  });
});

describe('links between episodes', () => {
  const byVideo = new Map(loadPosts().filter((p) => p.youtubeId).map((p) => [p.youtubeId!, postHref(p)]));

  it('never sends a reader to YouTube for an episode that has a post here', () => {
    const wrong = loadPosts().flatMap((post) =>
      $$(dom(postHref(post)), '.prose li')
        .filter((li) => /^(Previous|Next) episode:/u.test(text(li)))
        .flatMap((li) => $$(li, 'a').map((a) => a.getAttribute('href')!))
        .filter((href) => byVideo.has(href.match(/(?:youtu\.be\/|[?&]v=)([\w-]{11})/u)?.[1] ?? ''))
        .map((href) => `${post.file}: ${href}`),
    );
    expect(wrong).toEqual([]);
  });
});
