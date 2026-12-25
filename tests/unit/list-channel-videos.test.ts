import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Innertube } from 'youtubei.js';
import { main } from '../../scripts/list-channel-videos.mjs';

vi.mock('youtubei.js', () => ({ Innertube: { create: vi.fn() } }));

const script = fileURLToPath(new URL('../../scripts/list-channel-videos.mjs', import.meta.url));
const originalArgv = [...process.argv];

let stdout: string[];
let stderr: string[];

beforeEach(() => {
  stdout = [];
  stderr = [];
  vi.spyOn(process.stdout, 'write').mockImplementation(((chunk: string) => {
    stdout.push(chunk);
    return true;
  }) as any);
  vi.spyOn(console, 'error').mockImplementation((...args: unknown[]) => {
    stderr.push(args.join(' '));
  });
});

afterEach(() => {
  process.argv = [...originalArgv];
});

const withPlaylist = (playlist: unknown) => {
  const getPlaylist = vi.fn().mockResolvedValue(playlist);
  vi.mocked(Innertube.create).mockResolvedValue({ getPlaylist } as any);
  return getPlaylist;
};

describe('main', () => {
  it('prints usage and exits 1 without a channel id', async () => {
    const exit = vi.spyOn(process, 'exit').mockImplementation((() => {
      throw new Error('exit called');
    }) as any);
    await expect(main(undefined)).rejects.toThrow('exit called');
    expect(exit).toHaveBeenCalledWith(1);
    expect(stderr).toEqual(['usage: node scripts/list-channel-videos.mjs <UC...>']);
    expect(Innertube.create).not.toHaveBeenCalled();
    expect(stdout).toEqual([]);
  });

  it('lists every upload as tab-separated rows, across continuation pages, without duplicates', async () => {
    const page2 = {
      videos: [
        { id: 'a', title: { text: 'Again' } },
        { id: 'c', title: { text: 'Third' }, published: { text: '1 year ago' }, view_count: { text: '9 views' } },
      ],
      has_continuation: false,
    };
    const page1 = {
      videos: [
        { id: 'a', title: { text: 'First' }, published: { text: '2 days ago' }, view_count: { text: '1,200 views' } },
        { id: 'b' },
        { title: { text: 'No id' } },
        null,
      ],
      has_continuation: true,
      getContinuation: vi.fn().mockResolvedValue(page2),
    };
    const getPlaylist = withPlaylist(page1);
    await main('UCabc123');
    expect(Innertube.create).toHaveBeenCalledWith({ retrieve_player: false });
    expect(getPlaylist).toHaveBeenCalledWith('UUabc123');
    expect(stdout).toEqual([
      'a\t2 days ago\t1,200 views\tFirst\n',
      'b\t\t\t\n',
      'c\t1 year ago\t9 views\tThird\n',
    ]);
    expect(stderr).toEqual(['enumerated 3 videos']);
  });

  it('reads the current LockupView items and skips anything that is not a video', async () => {
    const lockup = (id: string, type: string, parts?: string[]) => ({
      content_id: id,
      content_type: type,
      metadata: {
        title: { text: `Title ${id}` },
        metadata: parts && { metadata_rows: [{ metadata_parts: parts.map((text) => ({ text: { text } })) }] },
      },
    });
    withPlaylist({
      videos: [
        lockup('a', 'VIDEO', ['932', '6mo ago']),
        lockup('b', 'VIDEO'),
        lockup('c', 'PLAYLIST', ['5 videos']),
        { content_id: 'd', content_type: 'VIDEO', metadata: { metadata: { metadata_rows: [{}] } } },
      ],
      has_continuation: false,
    });
    await main('UCx');
    expect(stdout).toEqual(['a\t6mo ago\t932\tTitle a\n', 'b\t\t\tTitle b\n', 'd\t\t\t\n']);
  });

  it('handles a playlist without a videos array', async () => {
    withPlaylist({ has_continuation: false });
    await main('UCx');
    expect(stdout).toEqual([]);
    expect(stderr).toEqual(['enumerated 0 videos']);
  });

  it('handles a continuation page without a videos array', async () => {
    withPlaylist({
      videos: [{ id: 'a', title: { text: 'A' } }],
      has_continuation: true,
      getContinuation: async () => ({ has_continuation: false }),
    });
    await main('UCx');
    expect(stdout).toEqual(['a\t\t\tA\n']);
  });

  it('propagates a failing playlist request', async () => {
    vi.mocked(Innertube.create).mockResolvedValue({
      getPlaylist: vi.fn().mockRejectedValue(new Error('not found')),
    } as any);
    await expect(main('UCx')).rejects.toThrow('not found');
  });

  it('reads the channel id from the command line by default', async () => {
    const getPlaylist = withPlaylist({ videos: [], has_continuation: false });
    process.argv = [process.argv[0], 'something', 'UCfromargv'];
    await main();
    expect(getPlaylist).toHaveBeenCalledWith('UUfromargv');
  });
});

describe('entry guard', () => {
  it('runs main when the file is the entry point', async () => {
    vi.resetModules();
    const { Innertube: Fresh } = await import('youtubei.js');
    const getPlaylist = vi.fn().mockResolvedValue({ videos: [{ id: 'z', title: { text: 'Z' } }], has_continuation: false });
    vi.mocked(Fresh.create).mockResolvedValue({ getPlaylist } as any);
    process.argv = [process.argv[0], script, 'UCdirect'];
    await import('../../scripts/list-channel-videos.mjs');
    expect(getPlaylist).toHaveBeenCalledWith('UUdirect');
    expect(stdout).toEqual(['z\t\t\tZ\n']);
  });

  it('does nothing when the file is only imported', async () => {
    vi.resetModules();
    const { Innertube: Fresh } = await import('youtubei.js');
    process.argv = [process.argv[0], '/some/other/script.mjs'];
    await import('../../scripts/list-channel-videos.mjs');
    expect(Fresh.create).not.toHaveBeenCalled();
    expect(stdout).toEqual([]);
  });
});
