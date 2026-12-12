import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Innertube } from 'youtubei.js';
import {
  buildBody,
  buildMetaDescription,
  buildSlug,
  buildTags,
  classifyVideo,
  cleanTitle,
  extractChapters,
  extractLinks,
  fitTitle,
  main,
  pickHookParagraph,
  renderFrontmatter,
  slugify,
  smartTruncate,
  toIsoDate,
} from '../../scripts/generate-posts.mjs';

vi.mock('node:fs', () => ({ readFileSync: vi.fn(), writeFileSync: vi.fn(), readdirSync: vi.fn() }));
vi.mock('youtubei.js', () => ({ Innertube: { create: vi.fn() } }));

const script = fileURLToPath(new URL('../../scripts/generate-posts.mjs', import.meta.url));
const originalArgv = [...process.argv];
afterEach(() => {
  vi.useRealTimers();
  process.argv = [...originalArgv];
});

describe('classifyVideo', () => {
  it.each([
    ['The AI Masterclass | Part 3 | Tokens', 'ai_masterclass'],
    ['AI   Masterclass: RAG', 'ai_masterclass'],
    ['AI Explained: Attention', 'ai_explained'],
    ['System Design #4: Caching', 'system_design'],
    ['system design interview prep', 'system_design'],
    ['System Design Beginner guide', 'system_design'],
    ['System Design Blueprint', 'system_design'],
    ['Observer Pattern Explained', 'design_patterns'],
    ['Strategy Pattern - in Java', 'design_patterns'],
    ['Strategy Pattern — in Java', 'design_patterns'],
    ['The Singleton in Java', 'design_patterns'],
    ['abstract   factory deep dive', 'design_patterns'],
    ['Bridge or Adapter?', 'design_patterns'],
  ])('classifies %j as %s', (title, key) => {
    expect(classifyVideo(title)).toBe(key);
  });

  it('returns null for unrelated titles', () => {
    expect(classifyVideo('Cooking pasta')).toBeNull();
    expect(classifyVideo('System Design')).toBeNull();
  });

  it('checks series in order: AI Masterclass beats Design Patterns', () => {
    expect(classifyVideo('AI Masterclass: the Singleton problem')).toBe('ai_masterclass');
  });
});

describe('cleanTitle', () => {
  it('strips trailing pipe-delimited hashtags', () => {
    expect(cleanTitle('How Tokens Work | #ai #llm')).toBe('How Tokens Work');
    expect(cleanTitle('How Tokens Work  |  #ai')).toBe('How Tokens Work');
  });

  it('rewrites the AI Masterclass preamble', () => {
    expect(cleanTitle('The AI Masterclass | Part 7 | Embeddings Explained')).toBe('AI Masterclass Part 7: Embeddings Explained');
    expect(cleanTitle('the ai masterclass|part12|Fine-tuning')).toBe('AI Masterclass Part 12: Fine-tuning');
  });

  it('collapses runs of spaces and trims', () => {
    expect(cleanTitle('  Too   many    spaces ')).toBe('Too many spaces');
  });

  it('leaves a plain title alone', () => {
    expect(cleanTitle('Plain title')).toBe('Plain title');
  });
});

describe('fitTitle', () => {
  it('keeps a title of exactly 100 characters', () => {
    const t = 'a'.repeat(100);
    expect(fitTitle(t)).toBe(t);
  });

  it('measures the cleaned title, not the raw one', () => {
    const t = `${'a'.repeat(100)} | #ai`;
    expect(fitTitle(t)).toBe('a'.repeat(100));
  });

  it('hard-cuts at 99 characters when there is no usable word boundary', () => {
    expect(fitTitle('a'.repeat(101))).toBe('a'.repeat(99));
  });

  it('cuts at the last word boundary when it falls after 60% of the limit', () => {
    const t = `${'a'.repeat(61)} ${'b'.repeat(60)}`;
    expect(fitTitle(t)).toBe('a'.repeat(61));
  });

  it('ignores a word boundary at exactly 60 characters', () => {
    const t = `${'a'.repeat(60)} ${'b'.repeat(60)}`;
    expect(fitTitle(t)).toBe(`${'a'.repeat(60)} ${'b'.repeat(38)}`);
  });

  it('strips trailing separators left by the cut', () => {
    const t = `${'a'.repeat(70)} — ${'b'.repeat(50)}`;
    expect(fitTitle(t)).toBe('a'.repeat(70));
    expect(fitTitle(`${'a'.repeat(70)}: ${'b'.repeat(50)}`)).toBe('a'.repeat(70));
  });

  it('never exceeds 100 characters', () => {
    expect(fitTitle('word '.repeat(60)).length).toBeLessThanOrEqual(100);
  });
});

describe('slugify and buildSlug', () => {
  it('lowercases, turns dashes and symbols into hyphens and trims them', () => {
    expect(slugify("Caching: Redis — vs. Memcached – (Why?)")).toBe('caching-redis-vs-memcached-why');
    expect(slugify('--Hello--')).toBe('hello');
    expect(slugify('')).toBe('');
  });

  it('caps the slug at 80 characters', () => {
    expect(slugify('a'.repeat(120))).toBe('a'.repeat(80));
  });

  it('removes episode markers before slugifying', () => {
    expect(buildSlug('Caching Explained (System Design #4)')).toBe('caching-explained');
    expect(buildSlug('Attention Explained | 9/25')).toBe('attention-explained');
    expect(buildSlug('The AI Masterclass | Part 3 | Tokens')).toBe('ai-masterclass-tokens');
    expect(buildSlug('Embeddings Part 5: Vectors')).toBe('embeddings-vectors');
  });

  it('is empty when nothing slug-worthy is left', () => {
    expect(buildSlug('!!!')).toBe('');
  });
});

describe('buildTags', () => {
  it('returns the series tags', () => {
    expect(buildTags('AI Explained', 'ai_explained')).toEqual(['ai', 'ai-explained', 'llm']);
    expect(buildTags('System Design #1', 'system_design')).toEqual(['system-design', 'architecture', 'scalability', 'backend']);
  });

  it('does not mutate the shared series definition', () => {
    buildTags('Singleton Pattern', 'design_patterns');
    expect(buildTags('Plain', 'design_patterns')).toEqual(['design-patterns', 'oop', 'software-engineering']);
  });

  it.each([
    ['Singleton Pattern Explained', 'creational-patterns'],
    ['Factory Method Pattern', 'creational-patterns'],
    ['Abstract Factory Pattern', 'creational-patterns'],
    ['Adapter Pattern Explained', 'structural-patterns'],
    ['Proxy Pattern Explained', 'structural-patterns'],
    ['Observer Pattern Explained', 'behavioral-patterns'],
    ['Chain of Responsibility Pattern', 'behavioral-patterns'],
  ])('adds the category tag for %j', (title, category) => {
    expect(buildTags(title, 'design_patterns')).toEqual(['design-patterns', 'oop', 'software-engineering', category]);
  });

  it('adds no category when the pattern is not recognised', () => {
    expect(buildTags('Some Pattern Explained', 'design_patterns')).toHaveLength(3);
  });
});

describe('smartTruncate', () => {
  it('returns falsy input and text within the limit unchanged', () => {
    expect(smartTruncate('', 10)).toBe('');
    expect(smartTruncate(undefined, 10)).toBeUndefined();
    expect(smartTruncate('1234567890', 10)).toBe('1234567890');
  });

  it('cuts after a sentence end that lies past half the limit', () => {
    expect(smartTruncate('Hello there. This goes on and on', 20)).toBe('Hello there.');
    expect(smartTruncate('Okay sure? Yes it goes on', 15)).toBe('Okay sure?');
    expect(smartTruncate('Hello there! Yes it goes on', 20)).toBe('Hello there!');
  });

  it('ignores a sentence end at or before half the limit', () => {
    // '. ' at index 4 of a 10-limit cut (cut = 9 chars): 4 > 5 is false.
    expect(smartTruncate('Abcd. efghij klmno', 10)).toBe('Abcd. efg…');
  });

  it('falls back to the last word, then to a hard cut, adding an ellipsis', () => {
    expect(smartTruncate('alpha beta gamma delta', 15)).toBe('alpha beta…');
    expect(smartTruncate('abcdefghijklmnopqrstuvwxyz', 10)).toBe('abcdefghi…');
    expect(smartTruncate('ab cdefghijklmnopqrstuvwxyz', 10)).toBe('ab cdefgh\u2026');
  });
});

describe('pickHookParagraph', () => {
  const prose = 'This is a real paragraph that reads like prose and is long enough.';

  it('returns an empty string for empty input', () => {
    expect(pickHookParagraph('')).toBe('');
    expect(pickHookParagraph(undefined)).toBe('');
    expect(pickHookParagraph('  \n\n  ')).toBe('');
  });

  it('collapses whitespace inside a paragraph', () => {
    expect(pickHookParagraph(`This is a real\nparagraph   that   reads like prose and is long.`)).toBe(
      'This is a real paragraph that reads like prose and is long.',
    );
  });

  it('skips short stubs, pipe-separated preambles and boilerplate headings', () => {
    const description = [
      'Too short',
      'The AI Masterclass | Part 3 | Tokens | #ai',
      'Full playlist: https://youtube.com/playlist?list=PL1 and more words here',
      'Chapters: 0:00 intro, 1:00 body and some extra words to be long enough',
      'Subscribe to the channel for more videos like this one every week',
      prose,
    ].join('\n\n');
    expect(pickHookParagraph(description)).toBe(prose);
  });

  it('keeps a long pipe-separated paragraph (160 characters or more)', () => {
    const long = `${'word '.repeat(10)}| ${'word '.repeat(10)}| ${'word '.repeat(20)}`.trim();
    expect(long.length).toBeGreaterThanOrEqual(160);
    expect(pickHookParagraph(long)).toBe(long);
  });

  it('keeps a paragraph with fewer than three pipe parts', () => {
    const p = 'A paragraph with one | pipe in it that is long enough to count as prose.';
    expect(pickHookParagraph(p)).toBe(p);
  });

  it('falls back to the first paragraph when none qualifies', () => {
    expect(pickHookParagraph('Short one\n\nShorter two')).toBe('Short one');
  });
});

describe('buildMetaDescription', () => {
  it('uses a generic line when there is no description', () => {
    expect(buildMetaDescription('', 'My Title')).toBe(
      'Show notes and chapter list for "My Title" from the LearnwithManoj YouTube channel.',
    );
  });

  it('truncates the generic line for a very long title', () => {
    const result = buildMetaDescription(undefined, 'x'.repeat(100) + ' ' + 'y'.repeat(100));
    expect(result.length).toBeLessThanOrEqual(170);
    expect(result.endsWith('…')).toBe(true);
  });

  it('uses the hook as is between 50 and 170 characters', () => {
    const fifty = 'a'.repeat(50);
    const hundredSeventy = 'b'.repeat(170);
    expect(buildMetaDescription(fifty, 'T')).toBe(fifty);
    expect(buildMetaDescription(hundredSeventy, 'T')).toBe(hundredSeventy);
  });

  it('truncates a hook over 170 characters', () => {
    const hook = `${'a'.repeat(100)}. ${'b'.repeat(100)}`;
    expect(buildMetaDescription(hook, 'T')).toBe(`${'a'.repeat(100)}.`);
  });

  it('pads a short hook with a show-notes tag', () => {
    expect(buildMetaDescription('Short hook that is only forty characters long.', 'My Title')).toBe(
      'Short hook that is only forty characters long. (Show notes for "My Title".)',
    );
  });

  it('keeps a padded description within 170 characters', () => {
    const result = buildMetaDescription('Short hook that is only forty characters long.', 'q'.repeat(100));
    expect(result.length).toBeLessThanOrEqual(170);
  });
});

describe('extractChapters', () => {
  it('returns [] for empty input', () => {
    expect(extractChapters('')).toEqual([]);
    expect(extractChapters(undefined)).toEqual([]);
  });

  it('reads the common timestamp formats, CRLF lines and decorated lines', () => {
    const description = [
      'Intro paragraph',
      '0:00 - Introduction',
      '00:45 — Why caching   matters',
      '12:34: Cache invalidation',
      '1:23:45 - The long tail',
      '▶ 2:00 - With a marker',
      '⏱️ 3:00 - Emoji marker',
      '   4:00 - Indented',
      '5:00 - x',
      '6:00 Missing separator',
      'not a chapter',
    ].join('\r\n');
    expect(extractChapters(description)).toEqual([
      { time: '0:00', label: 'Introduction' },
      { time: '00:45', label: 'Why caching matters' },
      { time: '12:34', label: 'Cache invalidation' },
      { time: '1:23:45', label: 'The long tail' },
      { time: '2:00', label: 'With a marker' },
      { time: '3:00', label: 'Emoji marker' },
      { time: '4:00', label: 'Indented' },
    ]);
  });
});

describe('extractLinks', () => {
  const none = { playlist: null, prev: null, next: null, github: null };

  it('returns all nulls for empty input or text without URLs', () => {
    expect(extractLinks('')).toEqual(none);
    expect(extractLinks(undefined)).toEqual(none);
    expect(extractLinks('Previous video: coming soon\nGitHub: later')).toEqual(none);
  });

  it('finds the playlist, previous, next and GitHub links', () => {
    const description = [
      'Full series: https://www.youtube.com/playlist?list=PL123',
      'Previous video: https://youtu.be/prevprevpre',
      'Next video: https://www.youtube.com/watch?v=nextnextnex',
      'Source on GitHub: https://github.com/me/repo)',
    ].join('\r\n');
    expect(extractLinks(description)).toEqual({
      playlist: 'https://www.youtube.com/playlist?list=PL123',
      prev: 'https://youtu.be/prevprevpre',
      next: 'https://www.youtube.com/watch?v=nextnextnex',
      github: 'https://github.com/me/repo',
    });
  });

  it('keeps the first link of each kind', () => {
    const description = [
      'Playlist: https://youtube.com/playlist?list=A',
      'Playlist: https://youtube.com/playlist?list=B',
      'Previous: https://youtu.be/first',
      'Previous: https://youtu.be/second',
      'Next: https://youtu.be/third',
      'Next: https://youtu.be/fourth',
      'GitHub: https://github.com/a/b',
      'GitHub: https://github.com/c/d',
    ].join('\n');
    expect(extractLinks(description)).toEqual({
      playlist: 'https://youtube.com/playlist?list=A',
      prev: 'https://youtu.be/first',
      next: 'https://youtu.be/third',
      github: 'https://github.com/a/b',
    });
  });

  it('skips previous and next lines marked NA, and links of the wrong kind', () => {
    const description = [
      'Previous video: NA https://youtu.be/ignored',
      'Next video: NA https://youtu.be/ignored',
      'Previous video: https://example.com/not-youtube',
      'Next video: https://example.com/not-youtube',
      'Playlist: https://example.com/not-a-list',
      'GitHub: https://example.com/not-github',
    ].join('\n');
    expect(extractLinks(description)).toEqual(none);
  });

  it('does not mistake "nextgen" for a next link', () => {
    expect(extractLinks('nextgen video: https://youtu.be/abc').next).toBeNull();
  });
});

describe('buildBody', () => {
  const base = {
    rawDescription: '',
    chapters: [],
    links: { playlist: null, prev: null, next: null, github: null },
    fittedTitle: 'My Title',
    lengthMin: 0,
    lengthSec: 0,
    seriesLabel: 'System Design',
    hubTag: 'system-design',
  };
  const footer =
    'For more in this series, visit the [#system-design tag page](/tags/system-design) or jump to the [channel uploads list](/videos) for everything else.';

  it('writes a generic hook and only the footer when there is nothing else', () => {
    expect(buildBody(base)).toBe(`Show notes for the System Design episode "My Title".\n\n${footer}`);
  });

  it('uses the description hook, truncated to 420 characters', () => {
    const hook = `${'a'.repeat(300)}. ${'b'.repeat(300)}`;
    const body = buildBody({ ...base, rawDescription: hook });
    expect(body.startsWith(`${'a'.repeat(300)}.\n\n`)).toBe(true);
  });

  it('lists chapters with the video length', () => {
    const body = buildBody({
      ...base,
      chapters: [{ time: '0:00', label: 'Intro' }, { time: '1:30', label: 'Body' }],
      lengthMin: 12,
      lengthSec: 5,
    });
    expect(body).toBe(
      `Show notes for the System Design episode "My Title".\n\n## What's in the video (12m 5s)\n\n- **0:00** Intro\n- **1:30** Body\n\n${footer}`,
    );
  });

  it('formats the length label for whole minutes, seconds only, and unknown', () => {
    const chapters = [{ time: '0:00', label: 'Intro' }];
    expect(buildBody({ ...base, chapters, lengthMin: 5 })).toContain("## What's in the video (5m)\n");
    expect(buildBody({ ...base, chapters, lengthSec: 30 })).toContain("## What's in the video (0m 30s)\n");
    expect(buildBody({ ...base, chapters })).toContain("## What's in the video\n");
  });

  it('lists every resource link present, in order', () => {
    const body = buildBody({
      ...base,
      links: { playlist: 'https://p', prev: 'https://prev', next: 'https://next', github: 'https://gh' },
    });
    expect(body).toContain(
      '## Resources\n\n' +
        '- Full **System Design** series: [YouTube playlist](https://p)\n' +
        '- Previous episode: [https://prev](https://prev)\n' +
        '- Next episode: [https://next](https://next)\n' +
        '- Source notes / code: [https://gh](https://gh)\n\n' +
        footer,
    );
  });

  it('lists just the links that exist', () => {
    const body = buildBody({ ...base, links: { ...base.links, next: 'https://next' } });
    expect(body).toContain('## Resources\n\n- Next episode: [https://next](https://next)\n\n');
    expect(body).not.toContain('Previous episode');
  });
});

describe('renderFrontmatter', () => {
  it('renders YAML with escaped quotes and backslashes', () => {
    const out = renderFrontmatter({
      title: 'Say "hi" \\ bye',
      description: 'It\'s "quoted"',
      pubDate: '2026-05-01',
      tags: ['a', 'b'],
      youtubeId: 'abcdefghijk',
    });
    expect(out).toBe(
      [
        '---',
        'title: "Say \\"hi\\" \\\\ bye"',
        'description: "It\'s \\"quoted\\""',
        'pubDate: 2026-05-01',
        'tags:',
        '  - a',
        '  - b',
        'youtubeId: abcdefghijk',
        '---',
        '',
      ].join('\n'),
    );
  });
});

describe('toIsoDate', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-07-08T09:10:11Z'));
  });

  it('returns today for empty input', () => {
    expect(toIsoDate('')).toBe('2026-07-08');
    expect(toIsoDate(undefined)).toBe('2026-07-08');
  });

  it('returns the date part of a parseable date', () => {
    expect(toIsoDate('2026-01-02T23:59:00Z')).toBe('2026-01-02');
    expect(toIsoDate('Jan 5, 2025 12:00 UTC')).toBe('2025-01-05');
  });

  it('returns today for an unparseable date such as a relative age', () => {
    expect(toIsoDate('2 weeks ago')).toBe('2026-07-08');
  });
});

describe('main', () => {
  const POSTS = 'src/content/posts';
  const TSV = 'scripts/channel-videos.tsv';
  let errors: string[];
  let getInfo: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    errors = [];
    vi.spyOn(console, 'error').mockImplementation((...args: unknown[]) => {
      errors.push(args.map((a) => (typeof a === 'string' ? a : JSON.stringify(a))).join(' '));
    });
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-07-08T09:10:11Z'));
  });

  const setup = (tsv: string, posts: Record<string, string>, info: (id: string) => unknown) => {
    vi.mocked(readFileSync).mockImplementation(((path: string) => {
      if (path === TSV) return tsv;
      const name = path.replace(`${POSTS}/`, '');
      if (name in posts) return posts[name];
      throw new Error(`unexpected read: ${path}`);
    }) as any);
    vi.mocked(readdirSync).mockReturnValue(Object.keys(posts) as any);
    getInfo = vi.fn(async (id: string) => info(id));
    vi.mocked(Innertube.create).mockResolvedValue({ getInfo } as any);
  };

  const row = (id: string, title: string, published = '', views = '') => `${id}\t${published}\t${views}\t${title}`;
  const writes = (): Record<string, string> => Object.fromEntries(vi.mocked(writeFileSync).mock.calls.map(([p, c]) => [p, c as string]));

  it('generates a post per new matching video and reports a summary', async () => {
    const tsv = [
      row('aaaaaaaaaaa', 'The AI Masterclass | Part 3 | How Tokens Work | #ai #llm', '2 weeks ago', '1K views'),
      row('bbbbbbbbbbb', 'Observer Pattern Explained'),
      row('ccccccccccc', 'Cooking pasta'),
      row('ddddddddddd', 'System Design #4: Caching'),
    ].join('\n');
    setup(
      tsv,
      {
        'existing.mdx': '---\ntitle: x\nyoutubeId: ddddddddddd\n---\nbody',
        'README.txt': 'ignored',
        'noid.mdx': '---\ntitle: y\n---\n',
      },
      (id) =>
        id === 'aaaaaaaaaaa'
          ? {
              basic_info: {
                title: 'The AI Masterclass | Part 3 | How Tokens Work | #ai #llm',
                short_description:
                  'Tokens are how language models read text, and this video explains them from scratch.\n\n0:00 - Intro\n1:10 - Tokens\n\nFull playlist: https://youtube.com/playlist?list=PL9\nNext video: https://youtu.be/nextnextnex',
                duration: 125,
                publish_date: '2026-03-04T00:00:00Z',
              },
              primary_info: { published: { text: '2 weeks ago' } },
            }
          : {},
    );

    await main();

    expect(Innertube.create).toHaveBeenCalledWith({ retrieve_player: false });
    expect(getInfo.mock.calls.map((c) => c[0])).toEqual(['aaaaaaaaaaa', 'bbbbbbbbbbb']);
    const out = writes();
    expect(Object.keys(out)).toEqual([
      `${POSTS}/ai-masterclass-how-tokens-work.mdx`,
      `${POSTS}/observer-pattern-explained.mdx`,
    ]);
    expect(out[`${POSTS}/ai-masterclass-how-tokens-work.mdx`]).toBe(
      [
        '---',
        'title: "AI Masterclass Part 3: How Tokens Work"',
        'description: "Tokens are how language models read text, and this video explains them from scratch."',
        'pubDate: 2026-07-08',
        'tags:',
        '  - ai',
        '  - ai-masterclass',
        '  - llm',
        '  - machine-learning',
        '  - beginners',
        'youtubeId: aaaaaaaaaaa',
        '---',
        'Tokens are how language models read text, and this video explains them from scratch.',
        '',
        "## What's in the video (2m 5s)",
        '',
        '- **0:00** Intro',
        '- **1:10** Tokens',
        '',
        '## Resources',
        '',
        '- Full **AI Masterclass** series: [YouTube playlist](https://youtube.com/playlist?list=PL9)',
        '- Next episode: [https://youtu.be/nextnextnex](https://youtu.be/nextnextnex)',
        '',
        'For more in this series, visit the [#ai tag page](/tags/ai) or jump to the [channel uploads list](/videos) for everything else.',
        '',
      ].join('\n'),
    );
    // Second video: no basic_info/primary_info at all, so the TSV title and today's date are used.
    const second = out[`${POSTS}/observer-pattern-explained.mdx`];
    expect(second).toContain('title: "Observer Pattern Explained"');
    expect(second).toContain('description: "Show notes and chapter list for \\"Observer Pattern Explained\\" from the LearnwithManoj YouTube channel."');
    expect(second).toContain('pubDate: 2026-07-08');
    expect(second).toContain('  - behavioral-patterns');
    expect(second).toContain('Show notes for the Design Patterns episode "Observer Pattern Explained".');
    expect(second).toContain('/tags/design-patterns');
    expect(errors).toEqual([
      'existing posts: 1',
      'videos matching target series: {"ai_masterclass":1,"ai_explained":0,"system_design":1,"design_patterns":1}',
      'to generate: 2',
      '  ✓ [1/2] ai-masterclass-how-tokens-work.mdx',
      '  ✓ [2/2] observer-pattern-explained.mdx',
      '\n2 posts generated, 0 errors.',
    ]);
  });

  it('reads the publish date from basic_info when the page has no published text', async () => {
    setup(row('aaaaaaaaaaa', 'Singleton Pattern Explained'), {}, () => ({
      basic_info: { title: 'Singleton Pattern Explained', publish_date: '2025-02-03', duration: 60 },
    }));
    await main();
    const [content] = Object.values(writes());
    expect(content).toContain('pubDate: 2025-02-03');
  });

  it('shortens over-long titles to 100 characters and descriptions to 170', async () => {
    const long = `Adapter Pattern Explained ${'word '.repeat(30)}`;
    setup(row('aaaaaaaaaaa', long), {}, () => ({
      basic_info: { title: long, short_description: `${'First sentence. '.repeat(30)}` },
    }));
    await main();
    const [content] = Object.values(writes());
    const title = /^title: "(.*)"$/mu.exec(content as string)![1];
    const description = /^description: "(.*)"$/mu.exec(content as string)![1];
    expect(title.length).toBeLessThanOrEqual(100);
    expect(title.startsWith('Adapter Pattern Explained word')).toBe(true);
    expect(description.length).toBeLessThanOrEqual(170);
  });

  it('avoids slug collisions with existing posts and with posts generated in the same run', async () => {
    setup(
      [row('aaaaaaaaaaa', 'Singleton Pattern Explained'), row('bbbbbbbbbbb', 'Singleton Pattern Explained'), row('ccccccccccc', 'Singleton Pattern Explained')].join('\n'),
      { 'singleton-pattern-explained.mdx': 'no id here', 'singleton-pattern-explained-2.mdx': 'no id here' },
      () => ({}),
    );
    await main();
    expect(Object.keys(writes())).toEqual([
      `${POSTS}/singleton-pattern-explained-3.mdx`,
      `${POSTS}/singleton-pattern-explained-4.mdx`,
      `${POSTS}/singleton-pattern-explained-5.mdx`,
    ]);
  });

  it('names the file after the video id when the title yields no slug', async () => {
    setup(row('AbCdEfGhIjK', 'Singleton!!!'), {}, () => ({ basic_info: { title: '???' } }));
    await main();
    expect(Object.keys(writes())).toEqual([`${POSTS}/video-abcdefghijk.mdx`]);
  });

  it('keeps going after a failed lookup and lists the errors', async () => {
    setup(
      [row('aaaaaaaaaaa', 'Singleton Pattern Explained'), row('bbbbbbbbbbb', 'Builder Pattern Explained')].join('\n'),
      {},
      (id) => {
        if (id === 'aaaaaaaaaaa') throw new Error('video unavailable');
        return {};
      },
    );
    await main();
    expect(Object.keys(writes())).toEqual([`${POSTS}/builder-pattern-explained.mdx`]);
    expect(errors.slice(-5)).toEqual([
      '  \u2717 [1/2] aaaaaaaaaaa \u2014 video unavailable',
      '  \u2713 [2/2] builder-pattern-explained.mdx',
      '\n1 posts generated, 1 errors.',
      '\nErrors:',
      '  aaaaaaaaaaa  Singleton Pattern Explained  \u2192  video unavailable',
    ]);
  });

  it('parses TSV rows with missing columns and tabs inside the title', async () => {
    setup('aaaaaaaaaaa\t\t\tSingleton\tPattern\tExplained\nbbbbbbbbbbb', {}, () => ({}));
    await main();
    expect(getInfo).toHaveBeenCalledTimes(1);
    expect(Object.keys(writes())).toEqual([`${POSTS}/singleton-pattern-explained.mdx`]);
  });

  it('does nothing but report when no video needs a post', async () => {
    setup(row('aaaaaaaaaaa', 'Cooking pasta'), {}, () => ({}));
    await main();
    expect(writeFileSync).not.toHaveBeenCalled();
    expect(errors.at(-1)).toBe('\n0 posts generated, 0 errors.');
  });
});

describe('entry guard', () => {
  const stub = async () => {
    const fs = await import('node:fs');
    const yt = await import('youtubei.js');
    vi.mocked(fs.readFileSync).mockReturnValue('aaaaaaaaaaa\t\t\tCooking pasta' as any);
    vi.mocked(fs.readdirSync).mockReturnValue([] as any);
    vi.mocked(yt.Innertube.create).mockResolvedValue({ getInfo: async () => ({}) } as any);
    return { fs, yt };
  };

  beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  it('runs main when the file is the entry point', async () => {
    vi.resetModules();
    const { fs, yt } = await stub();
    process.argv = [process.argv[0], script];
    await import('../../scripts/generate-posts.mjs');
    await vi.waitFor(() => expect(yt.Innertube.create).toHaveBeenCalledTimes(1));
    expect(fs.readFileSync).toHaveBeenCalledWith('scripts/channel-videos.tsv', 'utf8');
  });

  it('prints the error and exits 1 when main fails', async () => {
    vi.resetModules();
    const { fs } = await stub();
    const failure = new Error('tsv missing');
    vi.mocked(fs.readFileSync).mockImplementation(() => {
      throw failure;
    });
    const exit = vi.spyOn(process, 'exit').mockImplementation((() => undefined as never) as any);
    process.argv = [process.argv[0], script];
    await import('../../scripts/generate-posts.mjs');
    await vi.waitFor(() => expect(exit).toHaveBeenCalledWith(1));
    expect(console.error).toHaveBeenCalledWith(failure);
  });

  it('does nothing when the file is only imported', async () => {
    vi.resetModules();
    const { fs, yt } = await stub();
    process.argv = [process.argv[0], '/elsewhere.mjs'];
    await import('../../scripts/generate-posts.mjs');
    expect(fs.readFileSync).not.toHaveBeenCalled();
    expect(yt.Innertube.create).not.toHaveBeenCalled();
  });
});
