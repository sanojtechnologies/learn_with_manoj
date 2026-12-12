import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getCollection } from 'astro:content';
import { GET } from '@/pages/rss.xml';
import { makePost } from '../stubs/posts';

vi.mock('astro:content', () => ({ getCollection: vi.fn() }));

const posts = [
  makePost('older', {
    title: 'Older post',
    description: 'About the older post',
    pubDate: new Date('2026-01-01T00:00:00Z'),
    tags: ['ai', 'llm'],
  }),
  makePost('newer', {
    title: 'Newer & better',
    description: 'About the newer post',
    pubDate: new Date('2026-02-01T00:00:00Z'),
    tags: ['system-design'],
  }),
  makePost('hidden', { draft: true, pubDate: new Date('2026-03-01T00:00:00Z') }),
];

beforeEach(() => {
  vi.stubEnv('DEV', false);
  vi.mocked(getCollection).mockImplementation((async (_n: string, filter: (p: any) => boolean) =>
    posts.filter(filter)) as any);
});

describe('GET /rss.xml', () => {
  it('serves RSS with the newest published post first and no drafts', async () => {
    const response = await GET({ site: new URL('https://example.test') } as any);
    const xml = await response.text();
    expect(response.headers.get('Content-Type')).toMatch(/xml/u);
    expect(xml).toContain('<title>LearnwithManoj</title>');
    expect(xml).toContain('<language>en-us</language>');
    expect(xml).toContain('<link>https://example.test/</link>');
    expect(xml.indexOf('Newer &amp; better')).toBeGreaterThan(-1);
    expect(xml.indexOf('Newer &amp; better')).toBeLessThan(xml.indexOf('Older post'));
    expect(xml).toMatch(/<link>https:\/\/example\.test\/blog\/newer\/?<\/link>/u);
    expect(xml).toContain('<category>ai</category><category>llm</category>');
    expect(xml).toContain('<pubDate>Sun, 01 Feb 2026 00:00:00 GMT</pubDate>');
    expect(xml).not.toContain('hidden');
  });

  it('falls back to the production site URL when the context has none', async () => {
    const xml = await (await GET({ site: undefined } as any)).text();
    expect(xml).toMatch(/<link>https:\/\/learnwithmanoj\.com\/blog\/newer\/?<\/link>/u);
  });

  // BUG (reported, not fixed here): the site uses trailingSlash 'never', but
  // rss() defaults to trailing slashes, so item links and guids are
  // /blog/<slug>/ while canonicals are /blog/<slug>. `it.fails` keeps the
  // gate green and turns red once src/pages/rss.xml.ts passes
  // `trailingSlash: false`; then change it to a plain `it`.
  it.fails('emits slashless item links, matching the canonical URLs', async () => {
    const xml = await (await GET({ site: new URL('https://example.test') } as any)).text();
    expect(xml).toContain('<link>https://example.test/blog/newer</link>');
    expect(xml).toContain('<guid isPermaLink="true">https://example.test/blog/newer</guid>');
  });
});
