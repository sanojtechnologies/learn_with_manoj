/**
 * The 100% gate for the integration suite. Every page, component and layout in
 * src/ must be mapped here to the test file that covers it; a new file without
 * an entry (or without a test that names it) fails the run.
 */
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ROOT, SRC, allRoutes, loadPosts, loadTags, walk } from './helpers';

/** Source file (relative to the repo root) -> the integration test that covers it. */
export const MANIFEST: Record<string, string> = {
  'src/pages/index.astro': 'tests/integration/home.test.ts',
  'src/pages/blog/index.astro': 'tests/integration/blog.test.ts',
  'src/pages/blog/[slug].astro': 'tests/integration/post.test.ts',
  'src/pages/tags/index.astro': 'tests/integration/tags.test.ts',
  'src/pages/tags/[tag].astro': 'tests/integration/tags.test.ts',
  'src/pages/videos.astro': 'tests/integration/pages.test.ts',
  'src/pages/about.astro': 'tests/integration/pages.test.ts',
  'src/pages/404.astro': 'tests/integration/pages.test.ts',
  'src/pages/rss.xml.ts': 'tests/integration/pages.test.ts',
  'src/components/BaseHead.astro': 'tests/integration/components.test.ts',
  'src/components/Footer.astro': 'tests/integration/components.test.ts',
  'src/components/Header.astro': 'tests/integration/components.test.ts',
  'src/components/JsonLd.astro': 'tests/integration/components.test.ts',
  'src/components/PostRow.astro': 'tests/integration/components.test.ts',
  'src/components/ShareLinks.astro': 'tests/integration/components.test.ts',
  'src/components/SubscribeCTA.astro': 'tests/integration/components.test.ts',
  'src/components/VideoCard.astro': 'tests/integration/components.test.ts',
  'src/components/YouTubeEmbed.astro': 'tests/integration/components.test.ts',
  'src/layouts/BaseLayout.astro': 'tests/integration/components.test.ts',
  'src/layouts/PostLayout.astro': 'tests/integration/components.test.ts',
};

/** Built HTML routes each page source produces (rss.xml.ts makes no HTML). */
const ROUTES: Record<string, () => string[]> = {
  'src/pages/index.astro': () => ['/'],
  'src/pages/404.astro': () => ['/404'],
  'src/pages/about.astro': () => ['/about'],
  'src/pages/videos.astro': () => ['/videos'],
  'src/pages/rss.xml.ts': () => [],
  'src/pages/blog/index.astro': () => ['/blog'],
  'src/pages/blog/[slug].astro': () => loadPosts().map((p) => `/blog/${p.slug}`),
  'src/pages/tags/index.astro': () => ['/tags'],
  'src/pages/tags/[tag].astro': () => loadTags().map((t) => `/tags/${t.slug}`),
};

const SOURCE_DIRS = ['pages', 'components', 'layouts'];

export function sourceFiles(root = SRC): string[] {
  return SOURCE_DIRS.flatMap((dir) => walk(join(root, dir)).map((f) => `src/${dir}/${f}`)).sort();
}

/** The first argument of every describe(...) call in a test file's source. */
export function describeTitles(source: string): string[] {
  const titles: string[] = [];
  const re = /\bdescribe(?:\.\w+)*\(\s*(['"`])((?:\\.|(?!\1)[^\\])*)\1/gu;
  for (const m of source.matchAll(re)) titles.push(m[2]);
  return titles;
}

/** Problems with a manifest against the files on disk; empty when it is complete. */
export function manifestProblems(
  manifest: Record<string, string>,
  files: string[],
  readTest: (file: string) => string | undefined,
): string[] {
  const problems: string[] = [];
  for (const file of files) {
    if (!(file in manifest)) problems.push(`${file} has no entry in the manifest`);
  }
  for (const [file, test] of Object.entries(manifest)) {
    if (!files.includes(file)) problems.push(`${file} is in the manifest but no longer exists`);
    const source = readTest(test);
    if (source === undefined) problems.push(`${file}: test file ${test} does not exist`);
    else if (!describeTitles(source).some((t) => t.includes(file))) {
      problems.push(`${file}: ${test} has no describe() title naming it`);
    }
  }
  return problems;
}

const readTest = (file: string): string | undefined => {
  const full = join(ROOT, file);
  return existsSync(full) ? readFileSync(full, 'utf8') : undefined;
};

describe('integration coverage gate (tests/integration/coverage.test.ts)', () => {
  it('lists the source files from disk', () => {
    const files = sourceFiles();
    expect(files).toContain('src/pages/rss.xml.ts');
    expect(files).toContain('src/pages/blog/[slug].astro');
    expect(files).toContain('src/layouts/BaseLayout.astro');
    expect(files.length).toBeGreaterThanOrEqual(20);
  });

  it('maps every page, component and layout to a test that names it in a describe() title', () => {
    expect(manifestProblems(MANIFEST, sourceFiles(), readTest)).toEqual([]);
  });

  describe('the gate itself', () => {
    const files = ['src/components/A.astro', 'src/pages/b.astro'];
    const tests: Record<string, string> = {
      'a.test.ts': "describe('src/components/A.astro', () => {})",
      'b.test.ts': 'describe("src/pages/b.astro", () => {})',
    };
    const read = (f: string) => tests[f];

    it('passes a complete manifest', () => {
      expect(manifestProblems({ 'src/components/A.astro': 'a.test.ts', 'src/pages/b.astro': 'b.test.ts' }, files, read)).toEqual([]);
    });

    it('fails a source file missing from the manifest', () => {
      expect(manifestProblems({ 'src/components/A.astro': 'a.test.ts' }, files, read)).toEqual([
        'src/pages/b.astro has no entry in the manifest',
      ]);
    });

    it('fails a manifest entry whose source file is gone', () => {
      const problems = manifestProblems(
        { 'src/components/A.astro': 'a.test.ts', 'src/pages/b.astro': 'b.test.ts', 'src/components/Old.astro': 'a.test.ts' },
        files,
        read,
      );
      expect(problems).toContain('src/components/Old.astro is in the manifest but no longer exists');
    });

    it('fails a test file that does not exist', () => {
      const problems = manifestProblems({ 'src/components/A.astro': 'missing.test.ts', 'src/pages/b.astro': 'b.test.ts' }, files, read);
      expect(problems).toEqual(['src/components/A.astro: test file missing.test.ts does not exist']);
    });

    it('fails a test file that only mentions the path outside a describe() title', () => {
      const lazy = (f: string) => (f === 'a.test.ts' ? "// src/components/A.astro\ndescribe('something else', () => {})" : tests[f]);
      const problems = manifestProblems({ 'src/components/A.astro': 'a.test.ts', 'src/pages/b.astro': 'b.test.ts' }, files, lazy);
      expect(problems).toEqual(['src/components/A.astro: a.test.ts has no describe() title naming it']);
    });
  });

  describe('built output', () => {
    it('has a known route for every page source, and a source for every route', () => {
      const pageSources = sourceFiles().filter((f) => f.startsWith('src/pages/'));
      expect(Object.keys(ROUTES).sort()).toEqual(pageSources);
    });

    it('contains exactly the HTML pages the routes produce, and every dist page belongs to a known route', () => {
      const expected = Object.values(ROUTES).flatMap((routes) => routes()).sort();
      expect(allRoutes()).toEqual(expected);
    });

    it('builds a page for every non-draft post, one to one', () => {
      const built = readdirSync(join(ROOT, 'dist', 'blog'), { withFileTypes: true })
        .filter((e) => e.isDirectory())
        .map((e) => e.name)
        .sort();
      const posts = loadPosts().map((p) => p.slug).sort();
      expect(posts.length).toBeGreaterThan(0);
      expect(new Set(posts).size).toBe(posts.length);
      expect(built).toEqual(posts);
    });

    it('builds the rss feed and the other non-HTML routes', () => {
      for (const file of ['rss.xml', 'sitemap-index.xml', 'sitemap-0.xml', 'robots.txt']) {
        expect(existsSync(join(ROOT, 'dist', file)), file).toBe(true);
      }
    });
  });
});
