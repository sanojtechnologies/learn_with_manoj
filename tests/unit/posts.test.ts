import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getCollection } from 'astro:content';
import {
  findRelated,
  formatDate,
  getPublishedPosts,
  postUrl,
  readingTime,
  relatedTags,
  slugifyTag,
  summarizeTags,
  tagBody,
  tagMeta,
  tagUrl,
} from '@/lib/posts';
import { makePost } from '../stubs/posts';

vi.mock('astro:content', () => ({ getCollection: vi.fn() }));

const day = (d: number) => new Date(Date.UTC(2026, 0, d));

describe('getPublishedPosts', () => {
  const posts = [
    makePost('old', { pubDate: day(1) }),
    makePost('draft', { pubDate: day(5), draft: true }),
    makePost('new', { pubDate: day(9) }),
    makePost('mid', { pubDate: day(4) }),
  ];

  beforeEach(() => {
    vi.mocked(getCollection).mockImplementation((async (_name: string, filter?: (p: any) => boolean) =>
      posts.filter((p) => (filter ? filter(p) : true))) as any);
  });

  it('hides drafts in production and sorts newest first', async () => {
    vi.stubEnv('DEV', false);
    const result = await getPublishedPosts();
    expect(getCollection).toHaveBeenCalledWith('posts', expect.any(Function));
    expect(result.map((p) => p.id)).toEqual(['new', 'mid', 'old']);
  });

  it('includes drafts in dev', async () => {
    vi.stubEnv('DEV', true);
    const result = await getPublishedPosts();
    expect(result.map((p) => p.id)).toEqual(['new', 'draft', 'mid', 'old']);
  });
});

describe('urls and slugs', () => {
  it('builds the post URL from the id', () => {
    expect(postUrl(makePost('my-post'))).toBe('/blog/my-post');
  });

  it.each([
    ['System Design', 'system-design'],
    ['  AI/ML & Data  ', 'ai-ml-data'],
    ['--weird--', 'weird'],
    ['C++', 'c'],
    ['', ''],
  ])('slugifies %j as %j', (tag, slug) => {
    expect(slugifyTag(tag)).toBe(slug);
  });

  it('builds the tag URL from the slug', () => {
    expect(tagUrl('Design Patterns')).toBe('/tags/design-patterns');
  });
});

describe('summarizeTags', () => {
  it('counts per slug, keeps the first spelling, and orders by count then name', () => {
    const posts = [
      makePost('1', { tags: ['AI', 'beta'] }),
      makePost('2', { tags: ['ai', 'Alpha'] }),
      makePost('3', { tags: ['ai', 'zeta'] }),
    ];
    expect(summarizeTags(posts)).toEqual([
      { tag: 'AI', slug: 'ai', count: 3 },
      { tag: 'Alpha', slug: 'alpha', count: 1 },
      { tag: 'beta', slug: 'beta', count: 1 },
      { tag: 'zeta', slug: 'zeta', count: 1 },
    ]);
  });

  it('returns an empty list when nothing is tagged', () => {
    expect(summarizeTags([makePost('1')])).toEqual([]);
  });
});

describe('relatedTags', () => {
  const posts = [
    makePost('1', { tags: ['ai', 'llm', 'rag'] }),
    makePost('2', { tags: ['ai', 'llm'] }),
    makePost('3', { tags: ['AI', 'Zed'] }),
    makePost('4', { tags: ['other', 'llm'] }),
  ];

  it('counts co-occurrence, excludes the tag itself and posts without it', () => {
    expect(relatedTags('ai', posts)).toEqual([
      { tag: 'llm', slug: 'llm', count: 2 },
      { tag: 'rag', slug: 'rag', count: 1 },
      { tag: 'Zed', slug: 'zed', count: 1 },
    ]);
  });

  it('honours the limit', () => {
    expect(relatedTags('ai', posts, 1)).toHaveLength(1);
    expect(relatedTags('ai', posts, 1)[0].slug).toBe('llm');
  });

  it('is empty for an unknown tag', () => {
    expect(relatedTags('nope', posts)).toEqual([]);
  });
});

describe('findRelated', () => {
  const current = makePost('cur', { tags: ['AI', 'llm'] });
  const a = makePost('a', { tags: ['ai'], pubDate: day(1) });
  const b = makePost('b', { tags: ['ai', 'LLM'], pubDate: day(2) });
  const c = makePost('c', { tags: ['ai'], pubDate: day(5) });
  const unrelated = makePost('u', { tags: ['x'] });
  const untagged = makePost('n');

  it('ranks by overlap, then newest, excluding self and unrelated', () => {
    const all = [current, a, b, c, unrelated, untagged];
    expect(findRelated(current, all).map((p) => p.id)).toEqual(['b', 'c', 'a']);
  });

  it('honours the limit', () => {
    expect(findRelated(current, [current, a, b, c], 2).map((p) => p.id)).toEqual(['b', 'c']);
  });

  it('returns nothing for a post without tags', () => {
    expect(findRelated(untagged, [untagged, a])).toEqual([]);
  });
});

describe('tag copy', () => {
  it('uses the hand-written description when there is one', () => {
    expect(tagMeta('security')).toMatch(/^Practical software security/u);
    expect(tagMeta('security', 'Anything')).toMatch(/^Practical software security/u);
  });

  it('falls back to a generic line using the tag, defaulting to the slug', () => {
    expect(tagMeta('rust', 'Rust')).toBe(
      'Posts tagged #Rust from LearnwithManoj: practical engineering tutorials and walkthroughs alongside the YouTube channel.',
    );
    expect(tagMeta('rust')).toContain('#rust');
  });

  it('uses the long body where configured and the meta text otherwise', () => {
    expect(tagBody('ai-agents')).toContain('\n\n');
    expect(tagBody('ai-agents')).not.toBe(tagMeta('ai-agents'));
    expect(tagBody('llm')).toBe(tagMeta('llm'));
    expect(tagBody('rust', 'Rust')).toBe(tagMeta('rust', 'Rust'));
    expect(tagBody('rust')).toBe(tagMeta('rust'));
  });
});

describe('formatDate', () => {
  it('formats in long US English', () => {
    expect(formatDate(new Date(2026, 4, 9, 12))).toBe('May 9, 2026');
  });
});

describe('readingTime', () => {
  const words = (n: number) => Array.from({ length: n }, () => 'w').join(' ');

  it('is one minute for a missing or empty body', () => {
    expect(readingTime(undefined)).toBe(1);
    expect(readingTime('')).toBe(1);
  });

  it('never goes below one minute', () => {
    expect(readingTime(words(10))).toBe(1);
  });

  it('rounds words / 220 to the nearest minute', () => {
    expect(readingTime(words(329))).toBe(1);
    expect(readingTime(words(330))).toBe(2);
    expect(readingTime(`\n  ${words(2200)}  \n`)).toBe(10);
  });
});
