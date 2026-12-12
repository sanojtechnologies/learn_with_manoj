import { describe, expect, it } from 'vitest';
import {
  absoluteUrl,
  blogPostingJsonLd,
  breadcrumbJsonLd,
  personJsonLd,
  resolveSeo,
  videoListJsonLd,
  videoObjectJsonLd,
  websiteJsonLd,
} from '@/lib/seo';

describe('absoluteUrl', () => {
  it('returns absolute URLs untouched, with any trailing slash', () => {
    expect(absoluteUrl('https://example.com/x/')).toBe('https://example.com/x/');
    expect(absoluteUrl('http://example.com')).toBe('http://example.com');
  });

  it('maps the empty path and the root to the slashless site URL', () => {
    expect(absoluteUrl('')).toBe('https://learnwithmanoj.com');
    expect(absoluteUrl('/')).toBe('https://learnwithmanoj.com');
  });

  it('adds a missing leading slash and strips the trailing one', () => {
    expect(absoluteUrl('blog/post/')).toBe('https://learnwithmanoj.com/blog/post');
    expect(absoluteUrl('/blog')).toBe('https://learnwithmanoj.com/blog');
  });
});

describe('resolveSeo', () => {
  const base = { title: 'Hello', description: ' desc ', path: '/blog/hello/' };

  it('applies defaults', () => {
    expect(resolveSeo(base)).toEqual({
      title: 'Hello',
      fullTitle: 'Hello | LearnwithManoj',
      description: 'desc',
      canonical: 'https://learnwithmanoj.com/blog/hello',
      image: 'https://learnwithmanoj.com/og-default.png',
      imageAlt: 'Hello',
      ogType: 'website',
      publishedAt: undefined,
      updatedAt: undefined,
      tags: [],
      noindex: false,
    });
  });

  it('passes explicit values through', () => {
    const seo = resolveSeo({
      ...base,
      image: '/img/x.png',
      imageAlt: 'alt text',
      ogType: 'article',
      publishedAt: new Date('2026-02-03T04:05:06Z'),
      updatedAt: new Date('2026-03-04T00:00:00Z'),
      tags: ['a', 'b'],
      noindex: true,
    });
    expect(seo).toMatchObject({
      image: 'https://learnwithmanoj.com/img/x.png',
      imageAlt: 'alt text',
      ogType: 'article',
      publishedAt: '2026-02-03T04:05:06.000Z',
      updatedAt: '2026-03-04T00:00:00.000Z',
      tags: ['a', 'b'],
      noindex: true,
    });
  });

  it('trims the title and does not suffix the bare site title', () => {
    expect(resolveSeo({ ...base, title: '  LearnwithManoj ' }).fullTitle).toBe('LearnwithManoj');
    expect(resolveSeo({ ...base, title: '  Hi ' }).title).toBe('Hi');
  });

  // The suffix " | LearnwithManoj" is 136 px, leaving 444 px for the title.
  it('keeps the suffix when the title is exactly at the pixel budget', () => {
    const title = `${'a'.repeat(48)}w`; // 48 * 9 + 12 = 444
    expect(resolveSeo({ ...base, title }).fullTitle).toBe(`${title} | LearnwithManoj`);
  });

  it('drops the suffix one pixel over the budget', () => {
    const title = `${'a'.repeat(48)}w${'i'}`; // 449
    expect(resolveSeo({ ...base, title }).fullTitle).toBe(title);
    const justOver = `${'a'.repeat(49)}ñ`; // 441 + 9 (default width) = 450
    expect(resolveSeo({ ...base, title: justOver }).fullTitle).toBe(justOver);
  });

  it('measures glyphs missing from the width table as 9 px', () => {
    const fits = 'ü'.repeat(49); // 441 px
    expect(resolveSeo({ ...base, title: fits }).fullTitle).toBe(`${fits} | LearnwithManoj`);
  });
});

describe('JSON-LD builders', () => {
  it('websiteJsonLd has no SearchAction', () => {
    const ld = websiteJsonLd();
    expect(ld).toMatchObject({ '@type': 'WebSite', name: 'LearnwithManoj', url: 'https://learnwithmanoj.com', inLanguage: 'en' });
    expect(ld).not.toHaveProperty('potentialAction');
  });

  it('personJsonLd lists the social profiles', () => {
    expect(personJsonLd()).toMatchObject({
      '@type': 'Person',
      name: 'Manoj',
      sameAs: ['https://www.youtube.com/@LearnwithManoj', 'https://sanojtechnologies.com/'],
    });
  });

  it('blogPostingJsonLd falls back to the publish date and joins keywords', () => {
    const ld = blogPostingJsonLd({
      title: 'T',
      description: 'D',
      url: 'https://learnwithmanoj.com/blog/t',
      image: 'https://learnwithmanoj.com/i.png',
      publishedAt: '2026-01-01T00:00:00.000Z',
      tags: ['a', 'b'],
    });
    expect(ld.headline).toBe('T');
    expect(ld.image).toEqual(['https://learnwithmanoj.com/i.png']);
    expect(ld.dateModified).toBe('2026-01-01T00:00:00.000Z');
    expect(ld.keywords).toBe('a, b');
    expect(ld.mainEntityOfPage['@id']).toBe('https://learnwithmanoj.com/blog/t');
    expect(ld.publisher.logo.url).toBe('https://learnwithmanoj.com/favicon.svg');
  });

  it('blogPostingJsonLd uses the updated date and omits keywords without tags', () => {
    const ld = blogPostingJsonLd({
      title: 'T',
      description: 'D',
      url: 'u',
      image: 'i',
      publishedAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-02-01T00:00:00.000Z',
    });
    expect(ld.dateModified).toBe('2026-02-01T00:00:00.000Z');
    expect(ld.keywords).toBeUndefined();
  });

  it('videoObjectJsonLd defaults the thumbnail to maxresdefault', () => {
    const ld = videoObjectJsonLd({ videoId: 'abc', name: 'N', description: 'D' });
    expect(ld.thumbnailUrl).toEqual(['https://i.ytimg.com/vi/abc/maxresdefault.jpg']);
    expect(ld.uploadDate).toBeUndefined();
    expect(ld.contentUrl).toBe('https://www.youtube.com/watch?v=abc');
    expect(ld.embedUrl).toBe('https://www.youtube.com/embed/abc');
  });

  it('videoObjectJsonLd uses a given thumbnail and upload date', () => {
    const ld = videoObjectJsonLd({ videoId: 'abc', name: 'N', description: 'D', uploadDate: '2026-01-01', thumbnailUrl: 'https://t/x.jpg' });
    expect(ld.thumbnailUrl).toEqual(['https://t/x.jpg']);
    expect(ld.uploadDate).toBe('2026-01-01');
  });

  it('videoListJsonLd lists dated videos only, without a nested @context', () => {
    const ld = videoListJsonLd([
      { id: 'a', title: 'A', description: 'about A', thumbnail: 'https://t/a.jpg', publishedAt: new Date('2026-01-02T00:00:00Z') },
      { id: 'b', title: 'B', description: '', thumbnail: 'https://t/b.jpg', publishedAt: new Date('2026-01-03T00:00:00Z') },
      { id: 'c', title: 'C', description: 'undated', thumbnail: 'https://t/c.jpg' },
    ]);
    expect(ld['@context']).toBe('https://schema.org');
    expect(ld['@graph']).toHaveLength(2);
    expect(ld['@graph'][0]).not.toHaveProperty('@context');
    expect(ld['@graph'][0]).toMatchObject({ '@type': 'VideoObject', name: 'A', description: 'about A', uploadDate: '2026-01-02T00:00:00.000Z', thumbnailUrl: ['https://t/a.jpg'] });
    expect(ld['@graph'][1]).toMatchObject({ name: 'B', description: 'B' });
  });

  it('videoListJsonLd is an empty graph for no videos', () => {
    expect(videoListJsonLd([])['@graph']).toEqual([]);
  });

  it('breadcrumbJsonLd numbers items from 1 and absolutises URLs', () => {
    expect(
      breadcrumbJsonLd([
        { name: 'Home', url: '/' },
        { name: 'Blog', url: '/blog/' },
      ]).itemListElement,
    ).toEqual([
      { '@type': 'ListItem', position: 1, name: 'Home', item: 'https://learnwithmanoj.com' },
      { '@type': 'ListItem', position: 2, name: 'Blog', item: 'https://learnwithmanoj.com/blog' },
    ]);
  });
});
