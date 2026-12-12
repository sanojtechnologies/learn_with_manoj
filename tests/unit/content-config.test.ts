import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';

const globCalls: unknown[] = [];
vi.mock('astro/loaders', () => ({
  glob: (options: unknown) => {
    globCalls.push(options);
    return { name: 'glob-stub', options };
  },
}));

const { collections } = await import('@/content.config');

const schema = (collections.posts as any).schema({ image: () => z.string() }) as z.ZodType<any>;

const valid = {
  title: 'A valid post title',
  description: 'A description that is comfortably longer than fifty characters in total.',
  pubDate: '2026-05-01',
};
const ok = (extra: Record<string, unknown> = {}) => schema.safeParse({ ...valid, ...extra });

describe('posts collection', () => {
  it('loads MDX and Markdown from the posts folder', () => {
    expect(globCalls).toEqual([{ pattern: '**/*.{md,mdx}', base: './src/content/posts' }]);
    expect(Object.keys(collections)).toEqual(['posts']);
  });

  it('applies defaults and coerces the date', () => {
    const result = ok();
    expect(result.success).toBe(true);
    expect(result.data).toEqual({
      ...valid,
      pubDate: new Date('2026-05-01'),
      tags: [],
      draft: false,
    });
  });

  it('coerces updatedDate and accepts optional fields', () => {
    const result = ok({
      updatedDate: '2026-06-01',
      seoTitle: 'Short SEO title',
      heroImage: './hero.png',
      heroAlt: 'alt',
      youtubeId: 'abcDEF_-123',
      tags: ['ai', 'llm'],
      draft: true,
    });
    expect(result.success).toBe(true);
    expect(result.data.updatedDate).toEqual(new Date('2026-06-01'));
    expect(result.data.draft).toBe(true);
  });

  it('rejects a missing description or pubDate', () => {
    expect(schema.safeParse({ title: valid.title, pubDate: valid.pubDate }).success).toBe(false);
    expect(schema.safeParse({ title: valid.title, description: valid.description }).success).toBe(false);
  });

  it('rejects an unparseable date', () => {
    expect(ok({ pubDate: 'not a date' }).success).toBe(false);
  });

  it('accepts titles of 10 to 100 characters only', () => {
    expect(ok({ title: 'x'.repeat(9) }).success).toBe(false);
    expect(ok({ title: 'x'.repeat(10) }).success).toBe(true);
    expect(ok({ title: 'x'.repeat(100) }).success).toBe(true);
    expect(ok({ title: 'x'.repeat(101) }).success).toBe(false);
  });

  it('accepts seoTitles of 10 to 65 characters only', () => {
    expect(ok({ seoTitle: 'x'.repeat(9) }).success).toBe(false);
    expect(ok({ seoTitle: 'x'.repeat(10) }).success).toBe(true);
    expect(ok({ seoTitle: 'x'.repeat(65) }).success).toBe(true);
    expect(ok({ seoTitle: 'x'.repeat(66) }).success).toBe(false);
  });

  it('accepts descriptions of 50 to 170 characters only', () => {
    expect(ok({ description: 'x'.repeat(49) }).success).toBe(false);
    expect(ok({ description: 'x'.repeat(50) }).success).toBe(true);
    expect(ok({ description: 'x'.repeat(170) }).success).toBe(true);
    expect(ok({ description: 'x'.repeat(171) }).success).toBe(false);
  });

  it('requires tags of at least two characters', () => {
    expect(ok({ tags: ['a'] }).success).toBe(false);
    expect(ok({ tags: ['ai'] }).success).toBe(true);
  });

  it('requires an 11-character YouTube id of letters, digits, _ and -', () => {
    expect(ok({ youtubeId: 'abcdefghij' }).success).toBe(false);
    expect(ok({ youtubeId: 'abcdefghijkl' }).success).toBe(false);
    expect(ok({ youtubeId: 'abcdefghij!' }).success).toBe(false);
    expect(ok({ youtubeId: 'abcdefghijk' }).success).toBe(true);
    const bad = ok({ youtubeId: 'short' });
    expect(bad.error!.issues[0].message).toBe('Must be an 11-char YouTube video id');
  });
});
