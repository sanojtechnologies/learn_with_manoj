/**
 * Shared helpers for the integration tests. They read the built site in dist/
 * and the post sources in src/content/posts; nothing here touches the network.
 */
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { JSDOM } from 'jsdom';

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
export const DIST = process.env.INTEGRATION_DIST ?? join(ROOT, 'dist');
export const SRC = join(ROOT, 'src');
export const POSTS_DIR = join(SRC, 'content', 'posts');
export const SITE = 'https://learnwithmanoj.com';

/** All files under a directory, as sorted paths relative to it (forward slashes). */
export function walk(dir: string): string[] {
  const out: string[] = [];
  const visit = (current: string) => {
    for (const entry of readdirSync(current)) {
      const full = join(current, entry);
      if (statSync(full).isDirectory()) visit(full);
      else out.push(relative(dir, full).split('\\').join('/'));
    }
  };
  visit(dir);
  return out.sort();
}

// ---------------------------------------------------------------------------
// Post sources
// ---------------------------------------------------------------------------

export interface PostSource {
  /** The URL slug: the file name without its extension. */
  slug: string;
  file: string;
  title: string;
  seoTitle?: string;
  description: string;
  /** `YYYY-MM-DD` exactly as written in the frontmatter. */
  pubDate: string;
  updatedDate?: string;
  tags: string[];
  youtubeId?: string;
  draft: boolean;
  body: string;
}

/** Parse a scalar from the small YAML subset the post frontmatter uses. */
function scalar(raw: string): string | boolean {
  const value = raw.trim();
  if (value.startsWith('"')) return JSON.parse(value) as string;
  if (value.startsWith("'")) return value.slice(1, -1).replace(/''/gu, "'");
  if (value === 'true') return true;
  if (value === 'false') return false;
  return value;
}

/**
 * Minimal frontmatter reader: `key: value` lines and `- item` lists, which is
 * all the posts use. The `yaml` package is not a direct dependency, so this
 * stays small and fails loudly on anything it does not understand.
 */
export function parseFrontmatter(source: string, label = 'post'): { data: Record<string, string | boolean | string[]>; body: string } {
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/u.exec(source);
  if (!match) throw new Error(`${label}: no frontmatter`);
  const data: Record<string, string | boolean | string[]> = {};
  let listKey: string | undefined;
  for (const line of match[1].split(/\r?\n/u)) {
    if (!line.trim()) continue;
    const item = /^\s+-\s+(.*)$/u.exec(line);
    if (item) {
      if (!listKey) throw new Error(`${label}: list item outside a list: ${line}`);
      (data[listKey] as string[]).push(String(scalar(item[1])));
      continue;
    }
    const pair = /^([A-Za-z][A-Za-z0-9_]*):(?:\s+(.*))?$/u.exec(line);
    if (!pair) throw new Error(`${label}: cannot read frontmatter line: ${line}`);
    if (pair[2] === undefined || pair[2] === '') {
      listKey = pair[1];
      data[listKey] = [];
    } else {
      listKey = undefined;
      data[pair[1]] = scalar(pair[2]);
    }
  }
  return { data, body: match[2] };
}

let postCache: PostSource[] | undefined;

/** Every non-draft post in src/content/posts, newest first (ties by file name). */
export function loadPosts(): PostSource[] {
  postCache ??= readdirSync(POSTS_DIR)
    .filter((f) => /\.mdx?$/u.test(f))
    .map((file) => {
      const { data, body } = parseFrontmatter(readFileSync(join(POSTS_DIR, file), 'utf8'), file);
      return {
        slug: file.replace(/\.mdx?$/u, ''),
        file,
        title: String(data.title),
        seoTitle: data.seoTitle === undefined ? undefined : String(data.seoTitle),
        description: String(data.description),
        pubDate: String(data.pubDate),
        updatedDate: data.updatedDate === undefined ? undefined : String(data.updatedDate),
        tags: (data.tags as string[] | undefined) ?? [],
        youtubeId: data.youtubeId === undefined ? undefined : String(data.youtubeId),
        draft: data.draft === true,
        body,
      } satisfies PostSource;
    })
    .filter((p) => !p.draft)
    .sort((a, b) => b.pubDate.localeCompare(a.pubDate) || a.file.localeCompare(b.file));
  return postCache;
}

export const isoDate = (post: PostSource): string => new Date(post.pubDate).toISOString();

export function slugifyTag(tag: string): string {
  return tag.toLowerCase().trim().replace(/[^a-z0-9]+/gu, '-').replace(/^-+|-+$/gu, '');
}

export interface TagInfo {
  tag: string;
  slug: string;
  posts: PostSource[];
}

/** Every tag with its posts (newest first), in order of first appearance. */
export function loadTags(): TagInfo[] {
  const map = new Map<string, TagInfo>();
  for (const post of loadPosts()) {
    for (const tag of post.tags) {
      const slug = slugifyTag(tag);
      const info = map.get(slug) ?? { tag, slug, posts: [] };
      info.posts.push(post);
      map.set(slug, info);
    }
  }
  return [...map.values()];
}

export const postsWithTag = (slug: string): PostSource[] =>
  loadPosts().filter((p) => p.tags.some((t) => slugifyTag(t) === slug));

export const postsWithVideo = (): PostSource[] => loadPosts().filter((p) => p.youtubeId);

/** The series on the channel, as the posts' tags define them. */
export const SERIES_TAGS: Record<string, { label: string; tags: string[] }> = {
  'system-design': { label: 'System Design', tags: ['system-design'] },
  'design-patterns': { label: 'Design Patterns', tags: ['design-patterns'] },
  'design-principles': { label: 'Design Principles', tags: ['design-principles'] },
  ai: { label: 'AI', tags: ['ai-masterclass', 'ai-explained'] },
};

export const seriesPosts = (key: string): PostSource[] =>
  loadPosts().filter((p) => p.tags.some((t) => SERIES_TAGS[key].tags.includes(t)));

/** Up to three other posts, most shared tags first, then newest. */
export function expectedRelated(post: PostSource): PostSource[] {
  const mine = new Set(post.tags.map(slugifyTag));
  return loadPosts()
    .filter((p) => p.slug !== post.slug)
    .map((p) => ({ p, overlap: p.tags.filter((t) => mine.has(slugifyTag(t))).length }))
    .filter((x) => x.overlap > 0)
    .sort((a, b) => b.overlap - a.overlap || b.p.pubDate.localeCompare(a.p.pubDate))
    .slice(0, 3)
    .map((x) => x.p);
}

const ONES = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];

/** 31 -> "Thirty-one" (digits from 100 up), written independently of the site. */
export function spell(n: number): string {
  if (n >= 100) return String(n);
  const word = n < 20 ? ONES[n] : TENS[Math.floor(n / 10)] + (n % 10 ? `-${ONES[n % 10]}` : '');
  return word[0].toUpperCase() + word.slice(1);
}

export const readingMinutes = (body: string): number =>
  Math.max(1, Math.round(body.trim().split(/\s+/u).length / 220));

const stripMarkdown = (s: string): string => s.replace(/[`*_\\[\]]/gu, '').replace(/\s+/gu, ' ').trim();

/** True when the body's first real paragraph opens with the description. */
export function bodyRepeatsDescription(post: PostSource): boolean {
  const paragraph: string[] = [];
  for (const line of post.body.split(/\r?\n/u)) {
    const text = line.trim();
    if (!text) {
      if (paragraph.length) break;
      continue;
    }
    if (!paragraph.length && /^(import |export |<|#|!\[|---)/u.test(text)) continue;
    paragraph.push(text);
  }
  return stripMarkdown(paragraph.join(' ')).startsWith(stripMarkdown(post.description).slice(0, 60));
}

// ---------------------------------------------------------------------------
// The built site
// ---------------------------------------------------------------------------

/** The dist file for a page route ("/", "/404", "/blog/x"). */
export function pageFile(route: string): string {
  if (route === '/') return join(DIST, 'index.html');
  if (route === '/404') return join(DIST, '404.html');
  return join(DIST, route.replace(/^\//u, ''), 'index.html');
}

export const pageExists = (route: string): boolean => existsSync(pageFile(route));

/** Every built HTML page as a route, sorted. */
export function allRoutes(): string[] {
  return walk(DIST)
    .filter((f) => f.endsWith('.html'))
    .map((f) => {
      if (f === 'index.html') return '/';
      if (f === '404.html') return '/404';
      return `/${f.replace(/\/index\.html$/u, '')}`;
    })
    .sort();
}

export const readPage = (route: string): string => readFileSync(pageFile(route), 'utf8');
export const readDist = (file: string): string => readFileSync(join(DIST, file), 'utf8');

const domCache = new Map<string, Document>();

/** The page parsed with jsdom (scripts do not run). Cached per route. */
export function dom(route: string): Document {
  let doc = domCache.get(route);
  if (!doc) {
    doc = new JSDOM(readPage(route)).window.document;
    domCache.set(route, doc);
  }
  return doc;
}

/** Collapsed text content. */
export const text = (el: Element | null | undefined): string => (el?.textContent ?? '').replace(/\s+/gu, ' ').trim();

export const $ = <T extends Element = Element>(doc: ParentNode, selector: string): T => {
  const el = doc.querySelector<T>(selector);
  if (!el) throw new Error(`No element matches ${selector}`);
  return el;
};

export const $$ = <T extends Element = Element>(doc: ParentNode, selector: string): T[] =>
  Array.from(doc.querySelectorAll<T>(selector));

export const meta = (doc: Document, key: string): string | null =>
  doc.querySelector(`meta[name="${key}"], meta[property="${key}"]`)?.getAttribute('content') ?? null;

export const canonicalOf = (doc: Document): string | null =>
  doc.querySelector('link[rel="canonical"]')?.getAttribute('href') ?? null;

export const canonicalFor = (route: string): string => (route === '/' ? SITE : `${SITE}${route}`);

type Json = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

/** Every JSON-LD block on the page; throws if one does not parse. */
export function jsonLdOf(doc: Document): Json[] {
  return $$(doc, 'script[type="application/ld+json"]').map((s) => JSON.parse(s.textContent ?? '') as Json);
}

export const jsonLdOfType = (doc: Document, type: string): Json[] =>
  jsonLdOf(doc).filter((j) => j['@type'] === type);

/** The path part of a post link ("/blog/x") from an anchor. */
export const hrefs = (els: Element[]): string[] => els.map((e) => e.getAttribute('href') ?? '');

export const postHref = (post: PostSource): string => `/blog/${post.slug}`;

export const BLOG_ROUTES = (): string[] => loadPosts().map(postHref);
