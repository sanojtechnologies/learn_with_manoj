import { describe, expect, it } from 'vitest';
import { NAV_LINKS, YT_SUBSCRIBE_URL } from '@/consts';
import {
  $,
  $$,
  SITE,
  allRoutes,
  canonicalFor,
  canonicalOf,
  dom,
  hrefs,
  isoDate,
  jsonLdOf,
  loadPosts,
  meta,
  postHref,
  postsWithVideo,
  readPage,
  slugifyTag,
  text,
  walk,
  DIST,
} from './helpers';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const routes = allRoutes();
const posts = loadPosts();
const latest = () => {
  const href = $(dom('/'), '.episode-title a').getAttribute('href')!;
  return posts.find((p) => postHref(p) === href)!;
};

describe('src/components/BaseHead.astro', () => {
  it.each(routes)('%s: sets title, description, canonical and charset/viewport', (route) => {
    const doc = dom(route);
    expect(doc.title.length).toBeGreaterThan(5);
    expect(doc.title.length).toBeLessThan(120);
    expect(meta(doc, 'description')!.length).toBeGreaterThan(30);
    expect(canonicalOf(doc)).toBe(canonicalFor(route));
    expect($(doc, 'meta[charset]').getAttribute('charset')).toBe('utf-8');
    expect(meta(doc, 'viewport')).toContain('width=device-width');
  });

  it.each(routes)('%s: Open Graph and Twitter tags mirror the page', (route) => {
    const doc = dom(route);
    expect(meta(doc, 'og:title')).toBeTruthy();
    expect(meta(doc, 'og:description')).toBe(meta(doc, 'description'));
    expect(meta(doc, 'og:url')).toBe(canonicalOf(doc));
    expect(meta(doc, 'og:image')).toMatch(/^https:\/\/learnwithmanoj\.com\/.+\.(png|jpg|svg)$/u);
    expect(meta(doc, 'og:image:alt')).toBeTruthy();
    expect(meta(doc, 'twitter:card')).toBe('summary_large_image');
    expect(meta(doc, 'twitter:title')).toBe(meta(doc, 'og:title'));
    expect(meta(doc, 'twitter:image')).toBe(meta(doc, 'og:image'));
  });

  it('indexes every page except the 404', () => {
    for (const route of routes) {
      const robots = meta(dom(route), 'robots');
      if (route === '/404') expect(robots).toBe('noindex,nofollow');
      else expect(robots).toMatch(/^index,follow/u);
    }
  });

  it('marks posts as articles with their publish date and tags, and everything else as a website', () => {
    for (const post of posts) {
      const doc = dom(postHref(post));
      expect(meta(doc, 'article:published_time')).toBe(isoDate(post));
      expect($$(doc, 'meta[property="article:tag"]').map((m) => m.getAttribute('content'))).toEqual(post.tags);
    }
    for (const route of ['/', '/blog', '/about', '/tags', '/videos']) {
      expect(meta(dom(route), 'og:type')).toBe('website');
      expect(meta(dom(route), 'article:published_time')).toBeNull();
    }
  });

  it('links the feed, the sitemap and the icons', () => {
    const doc = dom('/');
    expect($(doc, 'link[rel="alternate"]').getAttribute('href')).toBe(`${SITE}/rss.xml`);
    expect($(doc, 'link[rel="sitemap"]').getAttribute('href')).toBe(`${SITE}/sitemap-index.xml`);
    expect($(doc, 'link[rel="icon"]').getAttribute('href')).toBe('/favicon.svg');
    expect($(doc, 'link[rel="apple-touch-icon"]').getAttribute('href')).toBe('/apple-touch-icon.png');
  });

  it('preconnects to the YouTube hosts the page uses', () => {
    expect($(dom('/'), 'link[rel="preconnect"]').getAttribute('href')).toBe('https://i.ytimg.com');
    expect($(dom('/'), 'link[rel="dns-prefetch"]').getAttribute('href')).toBe('https://www.youtube-nocookie.com');
  });
});

describe('src/components/Footer.astro', () => {
  it.each(routes)('%s: has one footer with the four links', (route) => {
    const doc = dom(route);
    expect($$(doc, 'footer.site-foot')).toHaveLength(1);
    const links = $$(doc, 'footer nav[aria-label="Footer"] a');
    expect(hrefs(links)).toEqual(['/rss.xml', '/sitemap-index.xml', 'https://www.youtube.com/@LearnwithManoj', 'https://sanojtechnologies.com/']);
    expect(links.map(text)).toEqual(['RSS', 'Sitemap', 'YouTube', 'Coaching']);
    for (const a of links.slice(2)) {
      expect(a.getAttribute('target')).toBe('_blank');
      expect(a.getAttribute('rel')).toContain('noopener');
    }
  });

  it('carries the tagline and a dated copyright line', () => {
    const foot = text($(dom('/'), 'footer'));
    expect(foot).toContain('Never stop Learning.');
    expect(foot).toMatch(/© 20\d\d LearnwithManoj\. All rights reserved\./u);
  });
});

describe('src/components/Header.astro', () => {
  const navFor = (route: string): string | undefined => {
    if (route === '/404') return undefined;
    if (route === '/') return '/';
    const section = `/${route.split('/')[1]}`;
    return NAV_LINKS.some((l) => l.href === section) ? section : undefined;
  };

  it.each(routes)('%s: marks the right primary link with aria-current', (route) => {
    const links = $$(dom(route), 'nav[aria-label="Primary"] a');
    expect(hrefs(links)).toEqual(NAV_LINKS.map((l) => l.href));
    expect(links.map(text)).toEqual(NAV_LINKS.map((l) => l.label));
    const current = links.filter((a) => a.hasAttribute('aria-current'));
    const expected = navFor(route);
    expect(hrefs(current)).toEqual(expected ? [expected] : []);
    for (const a of current) expect(a.getAttribute('aria-current')).toBe('page');
  });

  it('puts the wordmark home and a Subscribe button in the bar', () => {
    const doc = dom('/about');
    expect($(doc, 'a.wordmark').getAttribute('href')).toBe('/');
    expect($(doc, 'a.wordmark').getAttribute('aria-label')).toBe('LearnwithManoj: Never stop Learning.');
    const subscribe = $(doc, 'header .btn--signal');
    expect(subscribe.getAttribute('href')).toBe(YT_SUBSCRIBE_URL);
    expect(text(subscribe)).toBe('Subscribe');
  });

  it('hides the new-episode banner on the homepage', () => {
    expect($$(dom('/'), '.site-banner')).toHaveLength(0);
  });

  it('hides the banner on the latest post', () => {
    expect($$(dom(postHref(latest())), '.site-banner')).toHaveLength(0);
  });

  it('shows the banner, linked to the latest post, on every other page', () => {
    const skip = new Set(['/', postHref(latest())]);
    const others = routes.filter((r) => !skip.has(r));
    expect(others.length).toBeGreaterThan(10);
    for (const route of others) {
      const banner = $(dom(route), '.site-banner');
      expect(text($(banner, 'span')), route).toBe('New episode:');
      expect(text($(banner, 'a')), route).toBe(latest().title);
      expect($(banner, 'a').getAttribute('href')).toBe(postHref(latest()));
    }
  });

  it('names a post that has a video as the latest episode', () => {
    expect(postsWithVideo()).toContain(latest());
  });
});

describe('src/components/JsonLd.astro', () => {
  it.each(routes)('%s: every JSON-LD block parses with a schema.org context', (route) => {
    for (const block of jsonLdOf(dom(route))) expect(block['@context']).toBe('https://schema.org');
  });

  it('gives every page except the 404 the WebSite and Person blocks', () => {
    for (const route of routes) {
      const types = jsonLdOf(dom(route)).map((b) => b['@type']);
      if (route === '/404') expect(types).toEqual([]);
      else expect(types).toEqual(expect.arrayContaining(['WebSite', 'Person']));
    }
  });

  it('describes the site without a search box', () => {
    const website = jsonLdOf(dom('/')).find((b) => b['@type'] === 'WebSite')!;
    expect(website.url).toBe(SITE);
    expect(website.potentialAction).toBeUndefined();
  });

  it('never mentions SearchAction anywhere in the built site', () => {
    const offenders = walk(DIST)
      .filter((f) => /\.(html|xml|js|json|txt)$/u.test(f))
      .filter((f) => readFileSync(join(DIST, f), 'utf8').includes('SearchAction'));
    expect(offenders).toEqual([]);
  });

  it('puts the blocks in the head as inline scripts', () => {
    expect($$(dom('/'), 'head script[type="application/ld+json"]').length).toBeGreaterThanOrEqual(2);
  });
});

describe('src/components/PostRow.astro', () => {
  const rowPages = ['/blog', '/', ...['/tags/oop', '/tags/backend', '/tags/beginners'].filter((r) => allRoutes().includes(r))];

  it('turns backticked code in a description into <code>, leaving no raw backticks', () => {
    const withCode = posts.filter((p) => p.description.includes('`'));
    expect(withCode.length).toBeGreaterThan(0);
    for (const post of withCode) {
      const row = $$(dom('/blog'), 'li.row').find((r) => $(r, '.row-title a').getAttribute('href') === postHref(post))!;
      const spans = [...post.description.matchAll(/`([^`]+)`/gu)].map((m) => m[1]);
      expect($$(row, 'p code').map(text)).toEqual(spans);
      expect(text($(row, 'p'))).toBe(post.description.replace(/`/gu, ''));
    }
  });

  it.each(allRoutes())('%s: no description row shows a raw backtick', (route) => {
    for (const row of $$(dom(route), 'li.row p')) expect(text(row)).not.toContain('`');
  });

  it.each(rowPages)('%s: each row has a date, a linked title and a description', (route) => {
    const rows = $$(dom(route), 'li.row').filter((r) => r.querySelector('.row-title a[href^="/blog/"]'));
    expect(rows.length).toBeGreaterThan(0);
    for (const row of rows) {
      const post = posts.find((p) => postHref(p) === $(row, '.row-title a').getAttribute('href'))!;
      expect($(row, 'time').getAttribute('datetime')).toBe(isoDate(post));
      expect(text($(row, 'time'))).toMatch(/^[A-Z][a-z]+ \d{1,2}, \d{4}$/u);
      expect(text($(row, '.row-title a'))).toBe(post.title);
      expect(text($(row, 'p'))).toBe(post.description.replace(/`/gu, ''));
    }
  });

  it('uses h3 titles on the homepage and h2 titles on the blog index', () => {
    expect($(dom('/blog'), 'li.row .row-title').tagName).toBe('H2');
    expect($(dom('/'), '[aria-labelledby="latest-posts-heading"] li.row .row-title').tagName).toBe('H3');
  });

  it('shows topic links only where asked', () => {
    expect($$(dom('/blog'), 'li.row .row-tags a').length).toBeGreaterThan(0);
    expect($$(dom('/'), '[aria-labelledby="latest-posts-heading"] li.row .row-tags a')).toHaveLength(0);
    const row = $(dom('/blog'), 'li.row');
    const post = posts.find((p) => postHref(p) === $(row, '.row-title a').getAttribute('href'))!;
    expect(hrefs($$(row, '.row-tags a'))).toEqual(post.tags.slice(0, 3).map((t) => `/tags/${slugifyTag(t)}`));
  });
});

describe('src/components/ShareLinks.astro', () => {
  it.each(posts.map((p) => [p.slug, p] as const))('%s: share URLs are percent-encoded and name the post', (slug, post) => {
    const doc = dom(`/blog/${slug}`);
    const links = $$(doc, '.share li a');
    expect(links.map((a) => text(a))).toEqual(['X (Twitter)', 'LinkedIn', 'Reddit', 'Hacker News', 'Email']);
    const url = `${SITE}/blog/${slug}`;
    const raw = hrefs(links);
    // The page URL and the title must be encoded, never pasted raw into the query.
    for (const href of raw.slice(0, 4)) {
      expect(href).toContain(encodeURIComponent(url));
      expect(href).not.toContain(`=${url}`);
    }
    const twitter = new URL(raw[0]);
    expect(twitter.searchParams.get('url')).toBe(url);
    expect(twitter.searchParams.get('text')).toBe(post.title);
    expect(new URL(raw[1]).searchParams.get('url')).toBe(url);
    expect(new URL(raw[2]).searchParams.get('title')).toBe(post.title);
    expect(new URL(raw[3]).searchParams.get('t')).toBe(post.title);
    expect(raw[4]).toBe(`mailto:?subject=${encodeURIComponent(post.title)}&body=${encodeURIComponent(url)}`);
    // No raw spaces, quotes or ampersands from the title leak into a link.
    for (const href of raw) expect(href).not.toMatch(/[\s"<>]/u);
  });

  it('opens share targets in a new tab without leaking the opener', () => {
    const links = $$(dom(postHref(posts[0])), '.share li a');
    for (const a of links.slice(0, 4)) {
      expect(a.getAttribute('target')).toBe('_blank');
      expect(a.getAttribute('rel')).toBe('noopener nofollow');
    }
    expect(links[4].getAttribute('target')).toBeNull();
    expect(links.every((a) => a.getAttribute('aria-label')!.startsWith(`Share "${posts[0].title}"`))).toBe(true);
  });

  it('is an aside labelled by its own heading, with the privacy note', () => {
    const share = $(dom(postHref(posts[0])), 'aside.share');
    expect(share.getAttribute('aria-labelledby')).toBe('share-heading');
    expect(text($(share, '#share-heading'))).toBe('Found this useful? Share it');
    expect(text($(share, '.share-note'))).toContain('anonymous, cookie-free page views');
  });
});

describe('src/components/SubscribeCTA.astro', () => {
  const bandPages = ['/', '/about', '/videos', postHref(posts[0])];

  it.each(bandPages)('%s: the closing band points at the subscribe URL', (route) => {
    const band = $(dom(route), 'section.close');
    expect(band.getAttribute('aria-labelledby')).toBe('subscribe-heading');
    expect(text($(band, 'h2#subscribe-heading'))).toBe('Subscribe to LearnwithManoj on YouTube');
    const cta = $(band, 'a.btn--signal');
    expect(cta.getAttribute('href')).toBe(YT_SUBSCRIBE_URL);
    expect(cta.getAttribute('aria-label')).toBe('Subscribe to @LearnwithManoj on YouTube');
    expect(text(cta)).toBe('Subscribe on YouTube');
    expect(cta.getAttribute('rel')).toContain('noopener');
  });

  it('shows the inline variant, with its own wording, only under a video', () => {
    const withVideo = posts.find((p) => p.youtubeId)!;
    const inline = $(dom(postHref(withVideo)), 'aside.inline-cta');
    expect(text($(inline, 'a'))).toBe('Watch the channel');
    expect(text(inline)).toContain('Like this format?');
    // The two anchors on one page must not read the same.
    const labels = $$(dom(postHref(withVideo)), 'a.btn--signal').map(text);
    expect(labels.filter((l) => l === 'Subscribe on YouTube')).toHaveLength(1);
    expect($$(dom('/about'), 'aside.inline-cta')).toHaveLength(0);
  });

  it('gives the closing band no other heading id on the page', () => {
    for (const route of bandPages) expect($$(dom(route), '#subscribe-heading')).toHaveLength(1);
  });
});

describe('src/components/VideoCard.astro', () => {
  const cards = () => $$(dom('/videos'), 'article.video');

  it('renders each card as a decorative thumbnail link plus a titled link, both to YouTube', () => {
    for (const card of cards()) {
      const frame = $(card, 'a.video-frame');
      const title = $(card, '.video-title a');
      expect(frame.getAttribute('aria-hidden')).toBe('true');
      expect(frame.getAttribute('tabindex')).toBe('-1');
      expect(frame.getAttribute('href')).toBe(title.getAttribute('href'));
      expect(title.getAttribute('href')).toMatch(/^https:\/\/www\.youtube\.com\/watch\?v=[\w-]{11}$/u);
      expect(title.getAttribute('target')).toBe('_blank');
      expect(title.getAttribute('rel')).toContain('noopener');
      expect(text(title).length).toBeGreaterThan(3);
      const img = $(frame, 'img');
      expect(img.getAttribute('alt')).toBe('');
      expect(img.getAttribute('src')).toMatch(/^https:\/\/i\.ytimg\.com\//u);
      expect([img.getAttribute('width'), img.getAttribute('height')]).toEqual(['480', '360']);
    }
  });

  it('loads the first four thumbnails at once and lazy-loads the rest', () => {
    for (const [i, card] of cards().entries()) {
      const img = $(card, 'img');
      expect(img.getAttribute('loading')).toBe(i < 4 ? 'eager' : 'lazy');
      expect(img.getAttribute('fetchpriority')).toBe(i < 4 ? 'high' : null);
    }
  });

  it('uses h2 titles on /videos and h3 titles in the homepage rail', () => {
    for (const card of cards()) expect($(card, '.video-title').tagName).toBe('H2');
    for (const card of $$(dom('/'), '.rail article.video')) {
      expect($(card, '.video-title').tagName).toBe('H3');
      expect($(card, 'img').getAttribute('loading')).toBe('lazy');
    }
  });

  it('prints the upload date when one is known', () => {
    for (const card of cards()) {
      const time = card.querySelector('time');
      if (time) expect(text(time)).toMatch(/^[A-Z][a-z]+ \d{1,2}, \d{4}$/u);
    }
  });
});

describe('src/components/YouTubeEmbed.astro', () => {
  it('renders a thumbnail button, not an iframe, so no YouTube code loads up front', () => {
    for (const post of postsWithVideo()) {
      const html = readPage(postHref(post));
      expect(html).not.toContain('<iframe');
      expect(html).not.toMatch(/(?<![-\w])src="https:\/\/www\.youtube/u);
    }
  });

  it('points the facade at youtube-nocookie with autoplay for that video', () => {
    for (const post of postsWithVideo()) {
      const player = $(dom(postHref(post)), '[data-yt-embed]');
      const src = new URL(player.getAttribute('data-yt-src')!);
      expect(src.origin).toBe('https://www.youtube-nocookie.com');
      expect(src.pathname).toBe(`/embed/${post.youtubeId}`);
      expect(src.searchParams.get('autoplay')).toBe('1');
      expect(src.searchParams.get('rel')).toBe('0');
    }
  });

  it('gives the play button an accessible name and a decorative thumbnail', () => {
    const post = postsWithVideo()[0];
    const button = $(dom(postHref(post)), '[data-yt-embed] button');
    expect(button.getAttribute('type')).toBe('button');
    expect(button.getAttribute('aria-label')).toBe(`Play video: ${post.title}`);
    const img = $(button, 'img');
    expect(img.getAttribute('alt')).toBe('');
    expect([img.getAttribute('width'), img.getAttribute('height')]).toEqual(['1280', '720']);
    expect($(button, '.player-play svg').getAttribute('aria-hidden')).toBe('true');
  });

  it('emits the click handler once per page, as an inline module', () => {
    const doc = dom(postHref(postsWithVideo()[0]));
    const scripts = $$(doc, 'script[type="module"]').filter((s) => (s.textContent ?? '').includes('data-yt-embed'));
    expect(scripts).toHaveLength(1);
    expect(scripts[0].getAttribute('src')).toBeNull();
  });
});

describe('src/layouts/BaseLayout.astro', () => {
  it.each(routes)('%s: one html lang, one main, one h1, a skip link to it', (route) => {
    const doc = dom(route);
    expect(doc.documentElement.getAttribute('lang')).toBe('en');
    expect($$(doc, 'main')).toHaveLength(1);
    expect($(doc, 'main').id).toBe('main');
    expect($$(doc, 'h1')).toHaveLength(1);
    const skip = $(doc, 'body > a.skip-link');
    expect(skip.getAttribute('href')).toBe('#main');
    expect(text(skip)).toBe('Skip to content');
    expect(doc.body.firstElementChild).toBe(skip);
    expect(doc.doctype?.name).toBe('html');
  });

  it.each(routes)('%s: header, main and footer appear in that order', (route) => {
    const doc = dom(route);
    const header = $(doc, 'header.site-bar');
    const main = $(doc, 'main');
    const footer = $(doc, 'footer');
    expect(header.compareDocumentPosition(main) & 4).toBeTruthy();
    expect(main.compareDocumentPosition(footer) & 4).toBeTruthy();
    expect($$(doc, 'footer')).toHaveLength(1);
  });

  it('flags JavaScript on the root element before paint', () => {
    expect($(dom('/'), 'head script').textContent).toContain("classList.add('js')");
    expect(readPage('/')).toContain('<html lang="en" class="overflow-x-clip">');
  });

  it('keeps the design-audit stamp out of a normal build', () => {
    for (const route of routes) expect(readPage(route)).not.toContain('Hallmark');
  });

  it('keeps analytics to one inline module and no external script', () => {
    for (const route of routes) {
      expect($$(dom(route), 'script[src]')).toHaveLength(0);
    }
  });
});

describe('src/layouts/PostLayout.astro', () => {
  it.each(posts.map((p) => [p.slug, p] as const))('%s: article structure', (slug, post) => {
    const doc = dom(`/blog/${slug}`);
    const article = $(doc, 'main > article');
    expect($$(article, 'header.article-head h1')).toHaveLength(1);
    expect($$(article, '.article-body .prose')).toHaveLength(1);
    expect(article.querySelector('.share')).not.toBeNull();
    expect(hrefs($$(article, 'nav.breadcrumb a'))).toEqual(['/', '/blog']);
    expect(text($(article, 'nav.breadcrumb li:first-child a'))).toBe('LearnwithManoj');
    expect(text($(article, 'nav.breadcrumb li:nth-child(2) a'))).toBe('All posts');
    // The video, when there is one, comes before the written article.
    const player = article.querySelector('[data-yt-embed]');
    if (post.youtubeId) expect(player!.compareDocumentPosition($(article, '.prose')) & 4).toBeTruthy();
    else expect(player).toBeNull();
  });

  it('shows an updated date only when the post has one', () => {
    for (const post of posts) {
      const updated = $$(dom(postHref(post)), '.article-meta span').filter((s) => text(s).startsWith('Updated'));
      expect(updated, post.slug).toHaveLength(post.updatedDate ? 1 : 0);
    }
  });

  it('uses the default social image and the title as its alt text', () => {
    for (const post of posts) {
      const doc = dom(postHref(post));
      expect(meta(doc, 'og:image')).toBe(`${SITE}/og-default.png`);
      expect(meta(doc, 'og:image:alt')).toBe(post.title);
    }
  });

  it('wraps the page in the base layout: one header, one main, one footer', () => {
    const doc = dom(postHref(posts[0]));
    expect([$$(doc, 'header.site-bar').length, $$(doc, 'main').length, $$(doc, 'footer').length]).toEqual([1, 1, 1]);
  });
});
