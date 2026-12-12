import { describe, expect, it } from 'vitest';
import { $, $$, dom, hrefs, isoDate, loadPosts, loadTags, postHref, slugifyTag, text } from './helpers';

const blog = () => dom('/blog');

describe('src/pages/blog/index.astro', () => {
  it('has one h1 and a canonical without a trailing slash', () => {
    expect($$(blog(), 'h1').map(text)).toEqual(['Engineering blog']);
    expect($(blog(), 'link[rel="canonical"]').getAttribute('href')).toBe('https://learnwithmanoj.com/blog');
  });

  it('lists every post exactly once', () => {
    const listed = hrefs($$(blog(), 'ol.rows > li.row .row-title a'));
    expect(listed.slice().sort()).toEqual(loadPosts().map(postHref).sort());
    expect(new Set(listed).size).toBe(listed.length);
  });

  it('lists the posts newest first', () => {
    const rows = $$(blog(), 'ol.rows > li.row');
    const dates = rows.map((r) => $(r, 'time').getAttribute('datetime')!);
    expect(dates).toEqual(dates.slice().sort().reverse());
    const bySlug = new Map(loadPosts().map((p) => [postHref(p), p]));
    expect(dates).toEqual(loadPosts().map(isoDate));
    expect(rows.map((r) => bySlug.get($(r, '.row-title a').getAttribute('href')!)!.title)).toEqual(
      rows.map((r) => text($(r, '.row-title a'))),
    );
  });

  it('shows each row with a title heading, description and up to three topic links', () => {
    const bySlug = new Map(loadPosts().map((p) => [postHref(p), p]));
    for (const row of $$(blog(), 'ol.rows > li.row')) {
      const post = bySlug.get($(row, '.row-title a').getAttribute('href')!)!;
      expect($(row, '.row-title').tagName).toBe('H2');
      expect(text($(row, '.row-title a'))).toBe(post.title);
      expect(hrefs($$(row, '.row-tags a.tag'))).toEqual(post.tags.slice(0, 3).map((t) => `/tags/${slugifyTag(t)}`));
      expect($$(row, '.row-tags a.tag').map(text)).toEqual(post.tags.slice(0, 3).map((t) => `#${t}`));
    }
  });

  it('offers the twelve biggest topics with their real post counts', () => {
    const links = $$(blog(), 'nav[aria-label="Topics"].index-filter a');
    const expected = loadTags()
      .sort((a, b) => b.posts.length - a.posts.length || a.tag.localeCompare(b.tag))
      .slice(0, 12);
    expect(links.length).toBe(Math.min(12, loadTags().length));
    expect(links.map((a) => a.getAttribute('href'))).toEqual(expected.map((t) => `/tags/${t.slug}`));
    expect(links.map((a) => text($(a, '.count')))).toEqual(expected.map((t) => String(t.posts.length)));
  });
});
