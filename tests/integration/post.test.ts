import { describe, expect, it } from 'vitest';
import { YT_SUBSCRIBE_URL } from '@/consts';
import videoDates from '@/data/video-dates.json';
import {
  $,
  $$,
  SERIES_TAGS,
  bodyRepeatsDescription,
  canonicalOf,
  dom,
  expectedRelated,
  hrefs,
  isoDate,
  jsonLdOf,
  jsonLdOfType,
  loadPosts,
  meta,
  postHref,
  readPage,
  readingMinutes,
  seriesPosts,
  slugifyTag,
  text,
} from './helpers';

const posts = loadPosts();
const each = posts.map((p) => [p.slug, p] as const);
const page = (slug: string) => dom(`/blog/${slug}`);

describe('src/pages/blog/[slug].astro', () => {
  it('builds a page for every post', () => {
    expect(posts.length).toBeGreaterThan(0);
  });

  it.each(each)('%s: the single h1 is the post title', (slug, post) => {
    expect($$(page(slug), 'h1').map(text)).toEqual([post.title]);
  });

  it.each(each)('%s: canonical and og:url are the slashless post URL', (slug) => {
    const url = `https://learnwithmanoj.com/blog/${slug}`;
    expect(canonicalOf(page(slug))).toBe(url);
    expect(meta(page(slug), 'og:url')).toBe(url);
    expect(meta(page(slug), 'og:type')).toBe('article');
  });

  it.each(each)('%s: the page title and description come from the frontmatter', (slug, post) => {
    const title = page(slug).title;
    expect([post.seoTitle ?? post.title, `${post.seoTitle ?? post.title} | LearnwithManoj`]).toContain(title);
    expect(meta(page(slug), 'description')).toBe(post.description);
  });

  it.each(each)('%s: BlogPosting JSON-LD matches the post', (slug, post) => {
    const [blogPosting, ...extra] = jsonLdOfType(page(slug), 'BlogPosting');
    expect(extra).toHaveLength(0);
    expect(blogPosting.headline).toBe(post.title);
    expect(blogPosting.description).toBe(post.description);
    expect(blogPosting.datePublished).toBe(isoDate(post));
    expect(blogPosting.mainEntityOfPage['@id']).toBe(`https://learnwithmanoj.com/blog/${slug}`);
    expect(blogPosting.keywords).toBe(post.tags.join(', '));
  });

  it.each(each)('%s: BreadcrumbList JSON-LD runs Home, Blog, post', (slug, post) => {
    const [crumbs, ...extra] = jsonLdOfType(page(slug), 'BreadcrumbList');
    expect(extra).toHaveLength(0);
    expect(crumbs.itemListElement.map((i: { name: string }) => i.name)).toEqual(['Home', 'Blog', post.title]);
    expect(crumbs.itemListElement.map((i: { item: string }) => i.item)).toEqual([
      'https://learnwithmanoj.com',
      'https://learnwithmanoj.com/blog',
      `https://learnwithmanoj.com/blog/${slug}`,
    ]);
    expect(crumbs.itemListElement.map((i: { position: number }) => i.position)).toEqual([1, 2, 3]);
  });

  it.each(each)('%s: VideoObject JSON-LD exists exactly when the post has a video', (slug, post) => {
    const videos = jsonLdOfType(page(slug), 'VideoObject');
    if (!post.youtubeId) {
      expect(videos).toHaveLength(0);
      return;
    }
    expect(videos).toHaveLength(1);
    expect(videos[0].contentUrl).toBe(`https://www.youtube.com/watch?v=${post.youtubeId}`);
    expect(videos[0].embedUrl).toBe(`https://www.youtube.com/embed/${post.youtubeId}`);
    expect(videos[0].name).toBe(post.title);
    const recorded = (videoDates as Record<string, string>)[post.youtubeId];
    expect(videos[0].uploadDate).toBe(recorded ?? isoDate(post));
  });

  it.each(each)('%s: every JSON-LD block parses and none offers a SearchAction', (slug) => {
    const blocks = jsonLdOf(page(slug));
    expect(blocks.map((b) => b['@type']).sort()).toEqual(
      expect.arrayContaining(['BlogPosting', 'BreadcrumbList', 'Person', 'WebSite']),
    );
    expect(readPage(`/blog/${slug}`)).not.toContain('SearchAction');
  });

  it.each(each)('%s: shows the date, tags and reading time', (slug, post) => {
    const doc = page(slug);
    expect($(doc, '.article-meta time').getAttribute('datetime')).toBe(isoDate(post));
    expect($$(doc, '.article-meta > span').map(text)).toContain(`${readingMinutes(post.body)} min read`);
    expect(hrefs($$(doc, '.article-meta ul a.tag'))).toEqual(post.tags.map((t) => `/tags/${slugifyTag(t)}`));
    expect($$(doc, '.article-meta ul a.tag').map(text)).toEqual(post.tags.map((t) => `#${t}`));
  });

  it.each(each)('%s: has a video facade exactly when the post has a video', (slug, post) => {
    const doc = page(slug);
    const players = $$(doc, '[data-yt-embed]');
    expect($$(doc, 'iframe')).toHaveLength(0);
    if (!post.youtubeId) {
      expect(players).toHaveLength(0);
      expect($$(doc, '.inline-cta')).toHaveLength(0);
      return;
    }
    expect(players).toHaveLength(1);
    expect(players[0].getAttribute('data-yt-src')).toBe(
      `https://www.youtube-nocookie.com/embed/${post.youtubeId}?autoplay=1&rel=0`,
    );
    expect(players[0].getAttribute('data-yt-title')).toBe(post.title);
    expect($(players[0], 'button').getAttribute('aria-label')).toBe(`Play video: ${post.title}`);
    expect($(players[0], 'img').getAttribute('src')).toBe(`https://i.ytimg.com/vi/${post.youtubeId}/hqdefault.jpg`);
    // The inline subscribe prompt sits directly under the player.
    let next = players[0].nextElementSibling;
    while (next?.tagName === 'SCRIPT') next = next.nextElementSibling;
    expect(next?.classList.contains('inline-cta')).toBe(true);
    expect($(doc, '.inline-cta a').getAttribute('href')).toBe(YT_SUBSCRIBE_URL);
  });

  it.each(each)('%s: shows the lede only when the body does not repeat the description', (slug, post) => {
    const lede = page(slug).querySelector('.article-head .lead');
    if (bodyRepeatsDescription(post)) {
      expect(lede, 'lede should be hidden').toBeNull();
    } else {
      expect(text(lede)).toBe(post.description.replace(/`/gu, ''));
    }
  });

  it.each(each)('%s: related posts are the best tag matches and never the post itself', (slug, post) => {
    const doc = page(slug);
    const expected = expectedRelated(post);
    const section = doc.querySelector('[aria-labelledby="related-heading"]');
    if (expected.length === 0) {
      expect(section).toBeNull();
      return;
    }
    expect(text($(doc, '#related-heading'))).toBe('Related posts');
    const shown = hrefs($$(section!, 'li.row .row-title a'));
    expect(shown).not.toContain(postHref(post));
    expect(shown).toHaveLength(expected.length);
    expect(shown.slice().sort()).toEqual(expected.map(postHref).sort());
  });

  it.each(each)('%s: the subscribe band follows the related posts and closes the page', (slug) => {
    const doc = page(slug);
    const band = $(doc, 'main > section.close');
    const related = doc.querySelector('[aria-labelledby="related-heading"]');
    const article = $(doc, 'main > article');
    expect($$(doc, 'section.close')).toHaveLength(1);
    expect(band.nextElementSibling).toBeNull();
    expect(article.compareDocumentPosition(band) & 4).toBeTruthy();
    if (related) {
      expect(related.compareDocumentPosition(band) & 4).toBeTruthy();
      expect(band.previousElementSibling).toBe(related);
    }
    expect($(band, 'a').getAttribute('href')).toBe(YT_SUBSCRIBE_URL);
  });

  it.each(each)('%s: the series aside marks this episode as current', (slug, post) => {
    const doc = page(slug);
    const key = Object.keys(SERIES_TAGS).find((k) => post.tags.some((t) => SERIES_TAGS[k].tags.includes(t)));
    const aside = doc.querySelector('aside.series-aside');
    if (!key || seriesPosts(key).length < 2) {
      expect(aside).toBeNull();
      return;
    }
    expect(text($(aside!, 'h2'))).toBe(SERIES_TAGS[key].label);
    const items = $$(aside!, 'ol li');
    expect(items).toHaveLength(seriesPosts(key).length);
    const current = $$(aside!, '[aria-current="page"]');
    expect(current.map(text)).toEqual([post.title]);
    expect($$(aside!, 'li.is-current')).toHaveLength(1);
    expect(hrefs($$(aside!, 'ol a')).sort()).toEqual(
      seriesPosts(key).filter((p) => p.slug !== slug).map(postHref).sort(),
    );
  });

  it.each(each)('%s: has article content, a share block and a breadcrumb', (slug, post) => {
    const doc = page(slug);
    expect(text($(doc, '.prose')).length).toBeGreaterThan(200);
    expect($$(doc, '.share')).toHaveLength(1);
    expect(hrefs($$(doc, 'nav.breadcrumb a'))).toEqual(['/', '/blog']);
    expect(text($(doc, 'nav.breadcrumb li[aria-current="page"]'))).toBe(post.title);
  });
});
