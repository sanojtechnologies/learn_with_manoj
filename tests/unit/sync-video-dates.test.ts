import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Innertube } from 'youtubei.js';
import { main, readJson, shorten } from '../../scripts/sync-video-dates.mjs';

vi.mock('node:fs', () => ({ readFileSync: vi.fn(), writeFileSync: vi.fn(), mkdirSync: vi.fn() }));
vi.mock('youtubei.js', () => ({ Innertube: { create: vi.fn() } }));

const script = fileURLToPath(new URL('../../scripts/sync-video-dates.mjs', import.meta.url));
const originalArgv = [...process.argv];
const DATES = 'src/data/video-dates.json';
const DESCS = 'src/data/video-descriptions.json';
const IDS = 'src/data/video-ids.json';

let log: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  log = vi.spyOn(console, 'log').mockImplementation(() => {});
});
afterEach(() => {
  process.argv = [...originalArgv];
});

/** Writes captured per path, parsed back from JSON. */
const written = (fs: { writeFileSync: any } = { writeFileSync: vi.mocked(writeFileSync) }) =>
  Object.fromEntries(
    (fs.writeFileSync.mock.calls as Array<[string, string]>).map(([path, text]) => [path, text]),
  );

const stubFiles = (files: Record<string, unknown | undefined>, fs = { readFileSync: vi.mocked(readFileSync) }) =>
  fs.readFileSync.mockImplementation(((path: string) => {
    if (files[path] === undefined) throw Object.assign(new Error('ENOENT'), { code: 'ENOENT' });
    return typeof files[path] === 'string' ? files[path] : JSON.stringify(files[path]);
  }) as any);

describe('readJson', () => {
  it('parses an existing file', () => {
    stubFiles({ x: { a: 1 } });
    expect(readJson('x')).toEqual({ a: 1 });
    expect(readFileSync).toHaveBeenCalledWith('x', 'utf8');
  });

  it('returns {} when the file is missing', () => {
    stubFiles({});
    expect(readJson('missing')).toEqual({});
  });

  it('returns {} when the file is not valid JSON', () => {
    stubFiles({ bad: '{ not json' });
    expect(readJson('bad')).toEqual({});
  });
});

describe('shorten', () => {
  it('returns an empty string for missing text', () => {
    expect(shorten(undefined)).toBe('');
    expect(shorten(null)).toBe('');
  });

  it('collapses whitespace and trims', () => {
    expect(shorten('  Hello \n\n  world  ')).toBe('Hello world');
  });

  it.each([
    ['Great intro. 0:00 Start\n1:30 Next', 'Great intro.'],
    ['Great intro. (0:00) Start', 'Great intro.'],
    ['Great intro. ⏱ Chapters', 'Great intro.'],
    ['Great intro. Chapters: one two', 'Great intro.'],
    ['Great intro. chapter: one', 'Great intro.'],
    ['Great intro. TIMESTAMPS 0:00', 'Great intro.'],
  ])('drops the chapter list from %j', (text, expected) => {
    expect(shorten(text)).toBe(expected);
  });

  it('keeps text up to exactly 300 characters', () => {
    const text = 'a'.repeat(300);
    expect(shorten(text)).toBe(text);
  });

  it('cuts at the last sentence end when one falls past the half-way mark', () => {
    const first = `${'a'.repeat(200)}.`; // 201 chars, then a space
    const text = `${first} ${'b'.repeat(200)}`;
    expect(shorten(text)).toBe(first);
  });

  it('also recognises ? and ! as sentence ends', () => {
    expect(shorten(`${'a'.repeat(200)}? ${'b'.repeat(200)}`)).toBe(`${'a'.repeat(200)}?`);
    expect(shorten(`${'a'.repeat(200)}! ${'b'.repeat(200)}`)).toBe(`${'a'.repeat(200)}!`);
  });

  it('cuts at a word and adds an ellipsis when the only sentence end is early', () => {
    const text = `${'a'.repeat(100)}. ${'word '.repeat(60)}`;
    const result = shorten(text);
    expect(result.endsWith('word…')).toBe(true);
    expect(result.length).toBeLessThanOrEqual(301);
    expect(result.startsWith(`${'a'.repeat(100)}. word`)).toBe(true);
  });

  it('treats a sentence end exactly at the half-way mark as too early', () => {
    // '. ' at index 150 (> 150 is required), so the cut falls back to a word.
    const text = `${'a'.repeat(150)}. ${'word '.repeat(60)}`;
    expect(shorten(text).endsWith('…')).toBe(true);
  });
});

describe('main', () => {
  const playlistWith = (...pages: Array<Record<string, unknown>>) => {
    let index = 0;
    const next = (): any => {
      const page = pages[index];
      index += 1;
      return { ...page, has_continuation: index < pages.length, getContinuation: async () => next() };
    };
    return next();
  };

  const run = async (opts: {
    files: Record<string, unknown | undefined>;
    playlist: unknown;
    info?: (id: string) => unknown;
  }) => {
    stubFiles(opts.files);
    const getPlaylist = vi.fn().mockResolvedValue(opts.playlist);
    const getBasicInfo = vi.fn(async (id: string) => opts.info!(id));
    vi.mocked(Innertube.create).mockResolvedValue({ getPlaylist, getBasicInfo } as any);
    await main();
    return { getPlaylist, getBasicInfo };
  };

  it('looks up only what is missing, merges with the recorded files and writes both sorted', async () => {
    const { getPlaylist, getBasicInfo } = await run({
      files: {
        [DATES]: {
          done000000A: '2026-01-01T00:00:00.000Z',
          nodesc00000: '2026-01-02T00:00:00.000Z',
          notinlist00: '2025-12-31T00:00:00.000Z',
        },
        [DESCS]: { done000000A: 'Already described', stale000000: 'Not in the dates file' },
      },
      playlist: playlistWith(
        {
          videos: [
            { id: 'done000000A' },
            { id: 'newer000000', content_type: 'VIDEO' },
            { id: 'short000000', content_type: 'SHORTS' },
            { video_id: 'viaVideoId00' },
            { id: 'nodesc00000' },
            null,
          ].filter(Boolean),
        },
        {
          videos: [
            { content_id: 'viaContent0' },
            { id: 'newer000000' },
            { id: 'baddate0000' },
            { id: 'nodate00000' },
            { id: 'throws00000' },
            { id: 'microfmt000' },
            { title: 'no id at all' },
          ],
        },
        {},
      ),
      info: (id) => {
        switch (id) {
          case 'newer000000': return { basic_info: { publish_date: '2026-03-01T00:00:00Z', short_description: 'Newer video.  It covers things 0:00 Intro' } };
          case 'viaVideoId00': return { basic_info: { publish_date: '2026-02-01T00:00:00Z', short_description: '' } };
          case 'viaContent0': return { basic_info: { publish_date: '2026-02-15T00:00:00Z', short_description: 'Content id video' } };
          case 'nodesc00000': return { basic_info: { publish_date: '2026-01-02T00:00:00Z', short_description: 'Now described' } };
          case 'baddate0000': return { basic_info: { publish_date: 'nope', short_description: 'Described but undated' } };
          case 'nodate00000': return { basic_info: {} };
          case 'microfmt000': return { page: [{ microformat: { publish_date: '2026-01-15T00:00:00Z' } }] };
          default: throw new Error('refused');
        }
      },
    });

    expect(getPlaylist).toHaveBeenCalledWith('UUIBH6NpFY2CMvORLjPix6oQ');
    expect(Innertube.create).toHaveBeenCalledWith({ retrieve_player: false });
    expect(getBasicInfo.mock.calls.map((c) => c[0]).sort()).toEqual(
      ['baddate0000', 'microfmt000', 'newer000000', 'nodate00000', 'nodesc00000', 'throws00000', 'viaContent0', 'viaVideoId00'].sort(),
    );
    expect(mkdirSync).toHaveBeenCalledWith('src/data', { recursive: true });

    const out = written();
    expect(Object.keys(out)).toEqual([DATES, DESCS, IDS]);
    expect(out[DATES].endsWith('}\n')).toBe(true);
    expect(JSON.parse(out[DATES])).toEqual({
      newer000000: '2026-03-01T00:00:00.000Z',
      viaContent0: '2026-02-15T00:00:00.000Z',
      viaVideoId00: '2026-02-01T00:00:00.000Z',
      microfmt000: '2026-01-15T00:00:00.000Z',
      nodesc00000: '2026-01-02T00:00:00.000Z',
      done000000A: '2026-01-01T00:00:00.000Z',
      notinlist00: '2025-12-31T00:00:00.000Z',
    });
    expect(Object.keys(JSON.parse(out[DATES]))).toEqual([
      'newer000000', 'viaContent0', 'viaVideoId00', 'microfmt000', 'nodesc00000', 'done000000A', 'notinlist00',
    ]);
    expect(out[DESCS].endsWith('}\n')).toBe(true);
    expect(Object.entries(JSON.parse(out[DESCS]))).toEqual([
      ['newer000000', 'Newer video. It covers things'],
      ['viaContent0', 'Content id video'],
      ['nodesc00000', 'Now described'],
      ['done000000A', 'Already described'],
    ]);
    expect(log.mock.calls.map((c: unknown[]) => c[0])).toEqual([
      '9 uploads: 7 dated, 4 described, 3 failed',
      'no date for: baddate0000, nodate00000, throws00000',
    ]);
  });

  it('starts from empty files on a first run and prints no failure line when all succeed', async () => {
    const { getBasicInfo } = await run({
      files: {},
      playlist: playlistWith({ videos: [{ id: 'only0000000' }] }),
      info: () => ({ basic_info: { publish_date: '2026-05-05T05:05:05Z', short_description: 'Hello there' } }),
    });
    expect(getBasicInfo).toHaveBeenCalledTimes(1);
    const out = written();
    expect(JSON.parse(out[DATES])).toEqual({ only0000000: '2026-05-05T05:05:05.000Z' });
    expect(JSON.parse(out[DESCS])).toEqual({ only0000000: 'Hello there' });
    expect(log.mock.calls.map((c: unknown[]) => c[0])).toEqual(['1 uploads: 1 dated, 1 described, 0 failed']);
  });

  it('makes no lookups when everything is recorded, and rewrites the files unchanged', async () => {
    const { getBasicInfo } = await run({
      files: { [DATES]: { aaaaaaaaaaa: '2026-01-01T00:00:00.000Z' }, [DESCS]: { aaaaaaaaaaa: 'Text' } },
      playlist: playlistWith({ videos: [{ id: 'aaaaaaaaaaa' }] }),
    });
    expect(getBasicInfo).not.toHaveBeenCalled();
    expect(JSON.parse(written()[DATES])).toEqual({ aaaaaaaaaaa: '2026-01-01T00:00:00.000Z' });
    expect(JSON.parse(written()[DESCS])).toEqual({ aaaaaaaaaaa: 'Text' });
  });

  it('looks up an upload with a date but no description, and lets the fresh lookup win', async () => {
    await run({
      files: { [DATES]: { aaaaaaaaaaa: '2026-01-01T00:00:00.000Z' } },
      playlist: playlistWith({ videos: [{ id: 'aaaaaaaaaaa' }] }),
      info: () => ({ basic_info: { publish_date: '2026-09-09T00:00:00Z', short_description: 'Added later' } }),
    });
    expect(JSON.parse(written()[DATES])).toEqual({ aaaaaaaaaaa: '2026-09-09T00:00:00.000Z' });
    expect(JSON.parse(written()[DESCS])).toEqual({ aaaaaaaaaaa: 'Added later' });
  });

  it('fails, writing nothing, when the channel seems to have no uploads', async () => {
    await expect(run({ files: { [IDS]: ['aaaaaaaaaaa'] }, playlist: playlistWith({}), info: () => ({}) })).rejects.toThrow(
      'No uploads found',
    );
    expect(writeFileSync).not.toHaveBeenCalled();
  });

  it('records a new upload first even when YouTube refuses its date, and keeps the ones seen before', async () => {
    await run({
      files: {
        [DATES]: { old00000000: '2026-01-01T00:00:00.000Z' },
        [DESCS]: { old00000000: 'Text' },
        [IDS]: ['old00000000', 'gone0000000'],
      },
      playlist: playlistWith({ videos: [{ id: 'new00000000' }, { id: 'old00000000' }] }),
      info: () => {
        throw new Error('refused');
      },
    });
    expect(JSON.parse(written()[IDS])).toEqual(['new00000000', 'old00000000', 'gone0000000']);
    expect(written()[IDS].endsWith(']\n')).toBe(true);
    expect(JSON.parse(written()[DATES])).toEqual({ old00000000: '2026-01-01T00:00:00.000Z' });
  });

  it('writes nothing when the playlist request fails', async () => {
    stubFiles({});
    vi.mocked(Innertube.create).mockResolvedValue({
      getPlaylist: vi.fn().mockRejectedValue(new Error('no network')),
    } as any);
    await expect(main()).rejects.toThrow('no network');
    expect(writeFileSync).not.toHaveBeenCalled();
  });
});

describe('entry guard', () => {
  it('runs main when the file is the entry point', async () => {
    vi.resetModules();
    const fs = await import('node:fs');
    const fresh = await import('youtubei.js');
    stubFiles({}, fs as any);
    vi.mocked(fresh.Innertube.create).mockResolvedValue({
      getPlaylist: async () => ({ videos: [{ id: 'aaaaaaaaaaa' }], has_continuation: false }),
      getBasicInfo: async () => ({}),
    } as any);
    process.argv = [process.argv[0], script];
    await import('../../scripts/sync-video-dates.mjs');
    expect(fs.writeFileSync).toHaveBeenCalledTimes(3);
    expect(log).toHaveBeenCalledWith('1 uploads: 0 dated, 0 described, 1 failed');
  });

  it('does nothing when the file is only imported', async () => {
    vi.resetModules();
    const fs = await import('node:fs');
    const fresh = await import('youtubei.js');
    process.argv = [process.argv[0], '/elsewhere.mjs'];
    await import('../../scripts/sync-video-dates.mjs');
    expect(fresh.Innertube.create).not.toHaveBeenCalled();
    expect(fs.writeFileSync).not.toHaveBeenCalled();
  });
});
