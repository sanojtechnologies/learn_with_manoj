import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type Json = Record<string, string>;

interface LoadOptions {
  dates?: Json;
  descriptions?: Json;
  create: (...args: any[]) => any;
}

/** Fresh copy of the module (its video cache is module-level) with mocks wired. */
async function load({ dates = {}, descriptions = {}, create }: LoadOptions) {
  vi.resetModules();
  vi.doMock('@/data/video-dates.json', () => ({ default: dates }));
  vi.doMock('@/data/video-descriptions.json', () => ({ default: descriptions }));
  vi.doMock('youtubei.js', () => ({ Innertube: { create } }));
  return import('@/lib/youtube');
}

const entryXml = (o: { id?: string; title?: string; published?: string; extra?: string } = {}) => `
  <entry>
    ${o.id === undefined ? '' : `<yt:videoId>${o.id}</yt:videoId>`}
    ${o.title === undefined ? '' : `<title>${o.title}</title>`}
    ${o.published === undefined ? '' : `<published>${o.published}</published>`}
    ${o.extra ?? ''}
  </entry>`;

const feedXml = (...entries: string[]) =>
  `<?xml version="1.0"?><feed xmlns:yt="http://www.youtube.com/xml/schemas/2015" xmlns:media="http://search.yahoo.com/mrss/">${entries.join('')}</feed>`;

const fullEntry = (id: string, published: string, title = `RSS ${id}`) =>
  entryXml({
    id,
    title,
    published,
    extra: `<author><name>RSS Author</name></author>
      <media:group>
        <media:thumbnail url="https://thumbs/${id}.jpg" width="480"/>
        <media:description>RSS description ${id}</media:description>
      </media:group>`,
  });

const okResponse = (xml: string) => ({ ok: true, status: 200, text: async () => xml });

let warn: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.doUnmock('@/data/video-dates.json');
  vi.doUnmock('@/data/video-descriptions.json');
  vi.doUnmock('youtubei.js');
});

describe('parseChannelFeed', () => {
  const parse = async (xml: any) => (await load({ create: vi.fn() })).parseChannelFeed(xml);

  it('returns [] for an empty string', async () => {
    expect(await parse('')).toEqual([]);
  });

  it('returns [] when the parser throws', async () => {
    expect(await parse('<feed><entry><![CDATA[never closed')).toEqual([]);
  });

  it('returns [] for XML without a feed or without entries', async () => {
    expect(await parse('<other/>')).toEqual([]);
    expect(await parse('<feed></feed>')).toEqual([]);
    expect(await parse('plain text, not xml')).toEqual([]);
  });

  it('maps a single entry (parsed as an object, not an array)', async () => {
    expect(await parse(feedXml(fullEntry('abcdefghijk', '2026-05-01T10:00:00+00:00')))).toEqual([
      {
        id: 'abcdefghijk',
        title: 'RSS abcdefghijk',
        description: 'RSS description abcdefghijk',
        url: 'https://www.youtube.com/watch?v=abcdefghijk',
        thumbnail: 'https://thumbs/abcdefghijk.jpg',
        publishedAt: new Date('2026-05-01T10:00:00Z'),
        author: 'RSS Author',
      },
    ]);
  });

  it('sorts several entries newest first', async () => {
    const videos = await parse(
      feedXml(
        fullEntry('aaaaaaaaaaa', '2026-01-01T00:00:00Z'),
        fullEntry('ccccccccccc', '2026-03-01T00:00:00Z'),
        fullEntry('bbbbbbbbbbb', '2026-02-01T00:00:00Z'),
      ),
    );
    expect(videos.map((v: any) => v.id)).toEqual(['ccccccccccc', 'bbbbbbbbbbb', 'aaaaaaaaaaa']);
  });

  it('skips entries missing an id, title or date', async () => {
    const videos = await parse(
      feedXml(
        entryXml({ title: 'No id', published: '2026-01-01T00:00:00Z' }),
        entryXml({ id: 'noTitle0000', published: '2026-01-01T00:00:00Z' }),
        entryXml({ id: 'noDate00000', title: 'No date' }),
        entryXml({ id: 'good0000000', title: 'Good', published: '2026-01-01T00:00:00Z' }),
      ),
    );
    expect(videos.map((v: any) => v.id)).toEqual(['good0000000']);
  });

  it('falls back to the hqdefault thumbnail, empty description and empty author', async () => {
    const [v] = await parse(feedXml(entryXml({ id: 'plain000000', title: 'Plain', published: '2026-01-01T00:00:00Z' })));
    expect(v).toMatchObject({
      thumbnail: 'https://i.ytimg.com/vi/plain000000/hqdefault.jpg',
      description: '',
      author: '',
    });
  });

  it('falls back to the default thumbnail when the thumbnail has no url attribute', async () => {
    const [v] = await parse(
      feedXml(
        entryXml({
          id: 'nourl000000',
          title: 'No url',
          published: '2026-01-01T00:00:00Z',
          extra: '<media:group><media:thumbnail width="480"/></media:group>',
        }),
      ),
    );
    expect(v.thumbnail).toBe('https://i.ytimg.com/vi/nourl000000/hqdefault.jpg');
  });

  it('reads text from elements with attributes and numeric values as strings', async () => {
    const [v] = await parse(
      feedXml(
        `<entry><yt:videoId>12345678901</yt:videoId><title type="text">Typed title</title><published>2026-01-01T00:00:00Z</published></entry>`,
      ),
    );
    expect(v.id).toBe('12345678901');
    expect(v.title).toBe('Typed title');
  });

  it('treats a title element with attributes but no text as missing', async () => {
    const videos = await parse(
      feedXml(`<entry><yt:videoId>abcdefghijk</yt:videoId><title type="text"/><published>2026-01-01T00:00:00Z</published></entry>`),
    );
    expect(videos).toEqual([]);
  });
});

describe('fetchLatestVideos', () => {
  const fetchMock = () => vi.fn();

  it('warns and returns [] for an empty channel id without touching the network', async () => {
    const create = vi.fn();
    const f = fetchMock();
    vi.stubGlobal('fetch', f);
    const { fetchLatestVideos } = await load({ create });
    expect(await fetchLatestVideos('')).toEqual([]);
    expect(warn).toHaveBeenCalledWith('[youtube] YT_CHANNEL_ID is empty; skipping channel feed fetch.');
    expect(create).not.toHaveBeenCalled();
    expect(f).not.toHaveBeenCalled();
  });

  it('requests the uploads playlist and the feed with a user agent', async () => {
    const getPlaylist = vi.fn().mockResolvedValue({ videos: [], has_continuation: false });
    const f = fetchMock().mockResolvedValue(okResponse(feedXml()));
    vi.stubGlobal('fetch', f);
    const { fetchLatestVideos } = await load({ create: vi.fn().mockResolvedValue({ getPlaylist }) });
    await fetchLatestVideos('UCabc def');
    expect(getPlaylist).toHaveBeenCalledWith('UUabc def');
    const [url, init] = f.mock.calls[0];
    expect(url).toBe('https://www.youtube.com/feeds/videos.xml?channel_id=UCabc%20def');
    expect(init.headers['User-Agent']).toBe('learnwithmanoj-site/1.0 (+https://learnwithmanoj.com)');
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });

  it('returns [] when both sources are empty', async () => {
    vi.stubGlobal('fetch', fetchMock().mockResolvedValue(okResponse(feedXml())));
    const { fetchLatestVideos } = await load({
      create: vi.fn().mockResolvedValue({ getPlaylist: async () => ({ videos: [], has_continuation: false }) }),
    });
    expect(await fetchLatestVideos('UC1')).toEqual([]);
    expect(warn).not.toHaveBeenCalled();
  });

  it('uses the RSS videos alone when Innertube returns none', async () => {
    vi.stubGlobal('fetch', fetchMock().mockResolvedValue(okResponse(feedXml(fullEntry('aaaaaaaaaaa', '2026-01-01T00:00:00Z')))));
    const { fetchLatestVideos } = await load({
      create: vi.fn().mockResolvedValue({ getPlaylist: async () => ({ has_continuation: false }) }),
    });
    const videos = await fetchLatestVideos('UC1');
    expect(videos.map((v) => v.id)).toEqual(['aaaaaaaaaaa']);
    expect(warn).toHaveBeenCalledWith('[youtube] Innertube returned 0 videos; using RSS only.');
  });

  it('falls back to RSS when Innertube.create throws', async () => {
    vi.stubGlobal('fetch', fetchMock().mockResolvedValue(okResponse(feedXml(fullEntry('aaaaaaaaaaa', '2026-01-01T00:00:00Z')))));
    const { fetchLatestVideos } = await load({ create: vi.fn().mockRejectedValue(new Error('boom')) });
    expect((await fetchLatestVideos('UC1')).map((v) => v.id)).toEqual(['aaaaaaaaaaa']);
    expect(warn).toHaveBeenCalledWith('[youtube] Innertube playlist fetch failed:', 'boom');
  });

  it('falls back to RSS when getPlaylist throws', async () => {
    vi.stubGlobal('fetch', fetchMock().mockResolvedValue(okResponse(feedXml(fullEntry('aaaaaaaaaaa', '2026-01-01T00:00:00Z')))));
    const { fetchLatestVideos } = await load({
      create: vi.fn().mockResolvedValue({ getPlaylist: async () => { throw new Error('no playlist'); } }),
    });
    expect((await fetchLatestVideos('UC1')).map((v) => v.id)).toEqual(['aaaaaaaaaaa']);
    expect(warn).toHaveBeenCalledWith('[youtube] Innertube playlist fetch failed:', 'no playlist');
  });

  it('uses Innertube alone (and recorded dates) when the RSS feed returns 503', async () => {
    vi.stubGlobal('fetch', fetchMock().mockResolvedValue({ ok: false, status: 503, text: async () => 'unavailable' }));
    const { fetchLatestVideos } = await load({
      dates: { aaaaaaaaaaa: '2026-01-02T03:04:05.000Z' },
      create: vi.fn().mockResolvedValue({
        getPlaylist: async () => ({ videos: [{ id: 'aaaaaaaaaaa', title: { text: 'Inner A' } }], has_continuation: false }),
      }),
    });
    const videos = await fetchLatestVideos('UC1');
    expect(videos).toEqual([
      {
        id: 'aaaaaaaaaaa',
        title: 'Inner A',
        description: '',
        url: 'https://www.youtube.com/watch?v=aaaaaaaaaaa',
        thumbnail: 'https://i.ytimg.com/vi/aaaaaaaaaaa/hqdefault.jpg',
        publishedAt: new Date('2026-01-02T03:04:05.000Z'),
        author: '',
      },
    ]);
    expect(warn).toHaveBeenCalledWith('[youtube] RSS feed returned 503 for channel UC1');
  });

  it('warns and ignores RSS when fetch rejects', async () => {
    vi.stubGlobal('fetch', fetchMock().mockRejectedValue(new Error('offline')));
    const { fetchLatestVideos } = await load({
      create: vi.fn().mockResolvedValue({
        getPlaylist: async () => ({ videos: [{ id: 'aaaaaaaaaaa', title: { text: 'A' } }], has_continuation: false }),
      }),
      dates: { aaaaaaaaaaa: '2026-01-01T00:00:00.000Z' },
    });
    expect((await fetchLatestVideos('UC1')).map((v) => v.id)).toEqual(['aaaaaaaaaaa']);
    expect(warn).toHaveBeenCalledWith('[youtube] RSS fetch failed:', 'offline');
  });

  it('aborts the RSS request after 10 seconds and clears the timer otherwise', async () => {
    vi.useFakeTimers();
    vi.stubGlobal(
      'fetch',
      vi.fn((_url: string, init: { signal: AbortSignal }) =>
        new Promise((_resolve, reject) => {
          init.signal.addEventListener('abort', () => reject(new Error('The operation was aborted')));
        }),
      ),
    );
    const { fetchLatestVideos } = await load({
      create: vi.fn().mockResolvedValue({ getPlaylist: async () => ({ videos: [], has_continuation: false }) }),
    });
    const pending = fetchLatestVideos('UC1');
    await vi.advanceTimersByTimeAsync(9_999);
    expect(warn).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(await pending).toEqual([]);
    expect(warn).toHaveBeenCalledWith('[youtube] RSS fetch failed:', 'The operation was aborted');
    expect(vi.getTimerCount()).toBe(0);
  });

  it('merges Innertube and RSS, following continuations and dropping bad or duplicate items', async () => {
    vi.stubGlobal(
      'fetch',
      fetchMock().mockResolvedValue(
        okResponse(
          feedXml(
            fullEntry('aaaaaaaaaaa', '2026-03-01T00:00:00Z', 'RSS title A'),
            // RSS entry without author or description: Innertube values win.
            entryXml({ id: 'bbbbbbbbbbb', title: 'RSS title B', published: '2026-02-01T00:00:00Z' }),
          ),
        ),
      ),
    );
    const page2 = {
      videos: [
        { video_id: 'ddddddddddd', title: { text: 'Via video_id' }, thumbnails: [{ url: undefined }, { url: 'https://t/d2.jpg' }], author: { name: 'Inner Author' } },
        { content_id: 'eeeeeeeeeee', content_type: 'VIDEO', metadata: { title: { text: 'Lockup' } }, content_image: { image: [{ url: 'https://t/e.jpg' }] } },
        { id: 'aaaaaaaaaaa', title: { text: 'Duplicate' } },
      ],
      has_continuation: false,
    };
    const page1 = {
      videos: [
        { id: 'aaaaaaaaaaa', title: { text: 'Inner title A' }, thumbnails: [{ url: 'https://t/a.jpg' }, { url: 'https://t/other.jpg' }], author: { name: 'Inner Author A' } },
        { id: 'bbbbbbbbbbb', title: { text: 'Inner title B' }, author: { name: 'Inner Author B' } },
        { id: 'ccccccccccc', content_type: 'PLAYLIST', title: { text: 'A playlist' } },
        { id: 'fffffffffff' },
        { title: { text: 'No id' } },
        null,
        'a string',
      ],
      has_continuation: true,
      getContinuation: vi.fn().mockResolvedValue(page2),
    };
    const { fetchLatestVideos } = await load({
      dates: { ddddddddddd: '2026-01-04T00:00:00.000Z', eeeeeeeeeee: '2026-01-05T00:00:00.000Z' },
      descriptions: { ddddddddddd: 'Recorded description D' },
      create: vi.fn().mockResolvedValue({ getPlaylist: async () => page1 }),
    });
    const videos = await fetchLatestVideos('UC1');
    expect(page1.getContinuation).toHaveBeenCalledTimes(1);
    expect(videos.map((v) => v.id)).toEqual(['aaaaaaaaaaa', 'bbbbbbbbbbb', 'ddddddddddd', 'eeeeeeeeeee']);
    expect(videos[0]).toEqual({
      id: 'aaaaaaaaaaa',
      title: 'RSS title A',
      description: 'RSS description aaaaaaaaaaa',
      url: 'https://www.youtube.com/watch?v=aaaaaaaaaaa',
      thumbnail: 'https://t/a.jpg',
      publishedAt: new Date('2026-03-01T00:00:00Z'),
      author: 'RSS Author',
    });
    expect(videos[1]).toMatchObject({ title: 'RSS title B', description: '', author: 'Inner Author B', publishedAt: new Date('2026-02-01T00:00:00Z') });
    expect(videos[2]).toMatchObject({
      title: 'Via video_id',
      thumbnail: 'https://t/d2.jpg',
      author: 'Inner Author',
      description: 'Recorded description D',
      publishedAt: new Date('2026-01-04T00:00:00.000Z'),
    });
    expect(videos[3]).toMatchObject({ title: 'Lockup', thumbnail: 'https://t/e.jpg', author: '', description: '' });
    expect(warn).not.toHaveBeenCalled();
  });

  describe('date lookups for undated videos', () => {
    const rssEmpty = () => vi.stubGlobal('fetch', fetchMock().mockResolvedValue(okResponse(feedXml())));
    const ids = ['a1111111111', 'b1111111111', 'c1111111111', 'd1111111111', 'e1111111111', 'f1111111111'];
    const playlist = (...which: string[]) => ({
      videos: which.map((id) => ({ id, title: { text: `T ${id}` } })),
      has_continuation: false,
    });

    it('looks up each undated video, reading either date field, and counts failures', async () => {
      rssEmpty();
      const getBasicInfo = vi.fn(async (id: string) => {
        switch (id) {
          case 'a1111111111': return { basic_info: { publish_date: '2026-01-01' } };
          case 'b1111111111': return { page: [{ microformat: { publish_date: '2026-02-02' } }] };
          case 'c1111111111': return { basic_info: {} };
          case 'd1111111111': return { basic_info: { publish_date: 'garbage' } };
          case 'e1111111111': throw new Error('refused');
          default: return { basic_info: { publish_date: '2026-06-06' } };
        }
      });
      const create = vi.fn()
        .mockResolvedValueOnce({ getPlaylist: async () => playlist(...ids) })
        .mockResolvedValueOnce({ getBasicInfo });
      const { fetchLatestVideos } = await load({ dates: { f1111111111: '2026-01-06T00:00:00.000Z' }, create });
      const videos = await fetchLatestVideos('UC1');
      expect(create).toHaveBeenCalledTimes(2);
      expect(create).toHaveBeenCalledWith({ retrieve_player: false });
      expect(getBasicInfo.mock.calls.map((c) => c[0]).sort()).toEqual(ids.slice(0, 5));
      expect(videos.map((v) => v.publishedAt?.toISOString())).toEqual([
        '2026-01-01T00:00:00.000Z',
        '2026-02-02T00:00:00.000Z',
        undefined,
        undefined,
        undefined,
        '2026-01-06T00:00:00.000Z',
      ]);
      expect(warn).toHaveBeenCalledWith('[youtube] no publish date for 3 of 5 videos.');
    });

    it('does not warn when every lookup succeeds', async () => {
      rssEmpty();
      const create = vi.fn()
        .mockResolvedValueOnce({ getPlaylist: async () => playlist('a1111111111') })
        .mockResolvedValueOnce({ getBasicInfo: async () => ({ basic_info: { publish_date: '2026-01-01T00:00:00Z' } }) });
      const { fetchLatestVideos } = await load({ create });
      const [v] = await fetchLatestVideos('UC1');
      expect(v.publishedAt).toEqual(new Date('2026-01-01T00:00:00Z'));
      expect(warn).not.toHaveBeenCalled();
    });

    it('limits the lookups to eight at a time', async () => {
      rssEmpty();
      const many = Array.from({ length: 20 }, (_, i) => `v${String(i).padStart(10, '0')}`);
      let active = 0;
      let peak = 0;
      const getBasicInfo = vi.fn(async () => {
        active += 1;
        peak = Math.max(peak, active);
        await new Promise((r) => setTimeout(r, 1));
        active -= 1;
        return { basic_info: { publish_date: '2026-01-01' } };
      });
      const create = vi.fn()
        .mockResolvedValueOnce({ getPlaylist: async () => playlist(...many) })
        .mockResolvedValueOnce({ getBasicInfo });
      const { fetchLatestVideos } = await load({ create });
      await fetchLatestVideos('UC1');
      expect(getBasicInfo).toHaveBeenCalledTimes(20);
      expect(peak).toBe(8);
    });

    it('leaves videos undated when the lookup client cannot be created', async () => {
      rssEmpty();
      const create = vi.fn()
        .mockResolvedValueOnce({ getPlaylist: async () => playlist('a1111111111') })
        .mockRejectedValueOnce(new Error('blocked'));
      const { fetchLatestVideos } = await load({ create });
      const [v] = await fetchLatestVideos('UC1');
      expect(v.publishedAt).toBeUndefined();
      expect(warn).toHaveBeenCalledWith('[youtube] date lookup unavailable:', 'blocked');
    });

    it('skips the lookup client when RSS and recorded dates cover everything', async () => {
      vi.stubGlobal('fetch', fetchMock().mockResolvedValue(okResponse(feedXml(fullEntry('a1111111111', '2026-01-01T00:00:00Z')))));
      const create = vi.fn().mockResolvedValue({ getPlaylist: async () => playlist('a1111111111', 'b1111111111') });
      const { fetchLatestVideos } = await load({ dates: { b1111111111: '2026-01-02T00:00:00.000Z' }, create });
      const videos = await fetchLatestVideos('UC1');
      expect(create).toHaveBeenCalledTimes(1);
      expect(videos.every((v) => v.publishedAt)).toBe(true);
    });
  });

  it('shares one fetch between callers and across calls', async () => {
    const f = fetchMock().mockResolvedValue(okResponse(feedXml()));
    vi.stubGlobal('fetch', f);
    const create = vi.fn().mockResolvedValue({ getPlaylist: async () => ({ videos: [], has_continuation: false }) });
    const { fetchLatestVideos } = await load({ create });
    const [first, second] = await Promise.all([fetchLatestVideos('UC1'), fetchLatestVideos('UC1')]);
    await fetchLatestVideos('UC1');
    expect(first).toBe(second);
    expect(f).toHaveBeenCalledTimes(1);
    expect(create).toHaveBeenCalledTimes(1);
  });
});

describe('uploadDate', () => {
  const at = '2019-01-12T17:45:32.000Z';
  const fallback = new Date('2019-03-04');

  it("gives the video's recorded upload time, not the post's date", async () => {
    const { uploadDate } = await load({ dates: { abc: at }, create: vi.fn() });
    expect(uploadDate('abc', fallback)).toBe(at);
  });

  it("falls back to the post's date for a video not recorded yet", async () => {
    const { uploadDate } = await load({ dates: { abc: at }, create: vi.fn() });
    expect(uploadDate('new', fallback)).toBe('2019-03-04T00:00:00.000Z');
  });
});
