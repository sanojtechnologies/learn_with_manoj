import { describe, expect, it } from 'vitest';
import {
  SERIES,
  episodeCount,
  episodeNumber,
  seriesEpisodes,
  seriesOf,
  type SeriesDef,
} from '@/lib/series';
import { makePost } from '../stubs/posts';

const ai = SERIES.find((s) => s.slug === 'ai')!;
const sd = SERIES.find((s) => s.slug === 'system-design')!;

describe('episodeNumber', () => {
  it.each([
    ['System Design #11: Caching', 11],
    ['Observer Pattern Part 18', 18],
    ['observer part   7', 7],
    ['AI Explained | 9/25', 9],
    ['AI Explained | 9 / 25', 9],
  ])('parses %s', (title, n) => {
    expect(episodeNumber(title)).toBe(n);
  });

  it('prefers # over Part over n/m within a title', () => {
    expect(episodeNumber('Part 3 #4 5/6')).toBe(4);
    expect(episodeNumber('Part 3 5/6')).toBe(3);
  });

  it('returns the number from the first title that has one, skipping blanks', () => {
    expect(episodeNumber(undefined, '', 'No number', 'Part 5', '#9')).toBe(5);
  });

  it('returns undefined when no title carries a number', () => {
    expect(episodeNumber()).toBeUndefined();
    expect(episodeNumber(undefined, 'Just words', 'Year 2026')).toBeUndefined();
  });

  it('does not read a hash glued to letters as an episode number', () => {
    expect(episodeNumber('C#11')).toBe(11);
    expect(episodeNumber('#12abc')).toBeUndefined();
  });
});

describe('seriesOf', () => {
  it('matches by any of the series tags', () => {
    expect(seriesOf(makePost('a', { tags: ['x', 'ai-explained'] }))).toBe(ai);
    expect(seriesOf(makePost('b', { tags: ['ai-masterclass'] }))).toBe(ai);
    expect(seriesOf(makePost('c', { tags: ['system-design'] }))).toBe(sd);
  });

  it('is undefined for untagged or unrelated posts', () => {
    expect(seriesOf(makePost('d', { tags: ['oop'] }))).toBeUndefined();
    expect(seriesOf(makePost('e'))).toBeUndefined();
  });
});

describe('episodeCount', () => {
  it('spells the count with a plural noun', () => {
    const posts = [
      makePost('a', { tags: ['ai-explained'] }),
      makePost('b', { tags: ['ai-masterclass'] }),
      makePost('c', { tags: ['other'] }),
    ];
    expect(episodeCount(ai, posts)).toBe('Two episodes');
  });

  it('uses the singular for exactly one', () => {
    expect(episodeCount(sd, [makePost('a', { tags: ['system-design'] })])).toBe('One episode');
  });

  it('says zero episodes for an empty series', () => {
    expect(episodeCount(sd, [])).toBe('Zero episodes');
  });
});

describe('seriesEpisodes', () => {
  const def: SeriesDef = { slug: 's', label: 'S', tags: ['s'], start: 'first' };
  const day = (d: number) => new Date(Date.UTC(2026, 0, d));

  it('keeps only series posts and flags the start post', () => {
    const eps = seriesEpisodes(
      def,
      [makePost('first', { tags: ['s'] }), makePost('x', { tags: ['other'] })],
      new Map(),
    );
    expect(eps.map((e) => e.post.id)).toEqual(['first']);
    expect(eps[0].isStart).toBe(true);
  });

  it('marks non-start posts as not start', () => {
    const [ep] = seriesEpisodes(def, [makePost('later', { tags: ['s'] })], new Map());
    expect(ep.isStart).toBe(false);
  });

  it('prefers the YouTube title number over the post title and description', () => {
    const post = makePost('p', {
      tags: ['s'],
      youtubeId: 'vid',
      title: 'Post #2',
      description: 'Part 3 of the series, a long enough description',
    });
    const [ep] = seriesEpisodes(def, [post], new Map([['vid', 'Video #7']]));
    expect(ep.number).toBe(7);
  });

  it('falls back to the post title, then the description', () => {
    const t = makePost('t', { tags: ['s'], youtubeId: 'nolookup', title: 'Post #2' });
    const d = makePost('d', { tags: ['s'], title: 'No number', description: 'Part 3 here' });
    const eps = seriesEpisodes(def, [t, d], new Map());
    expect(eps.map((e) => [e.post.id, e.number])).toEqual([
      ['t', 2],
      ['d', 3],
    ]);
  });

  it('orders by number, then numbered before unnumbered, then by date', () => {
    const posts = [
      makePost('late-un', { tags: ['s'], pubDate: day(9) }),
      makePost('n5', { tags: ['s'], title: 'Ep #5', pubDate: day(1) }),
      makePost('early-un', { tags: ['s'], pubDate: day(2) }),
      makePost('n2', { tags: ['s'], title: 'Ep #2', pubDate: day(8) }),
    ];
    const ids = seriesEpisodes(def, posts, new Map()).map((e) => e.post.id);
    expect(ids).toEqual(['n2', 'n5', 'early-un', 'late-un']);
  });

  it('sorts correctly when the unnumbered post is passed first', () => {
    const posts = [
      makePost('un', { tags: ['s'] }),
      makePost('n1', { tags: ['s'], title: 'Ep #1' }),
    ];
    expect(seriesEpisodes(def, posts, new Map()).map((e) => e.post.id)).toEqual(['n1', 'un']);
  });

  it('gives no number rather than a guess', () => {
    const [ep] = seriesEpisodes(def, [makePost('u', { tags: ['s'] })], new Map());
    expect(ep.number).toBeUndefined();
  });
});

describe('SERIES', () => {
  it('defines the four channel series', () => {
    expect(SERIES.map((s) => s.slug)).toEqual(['system-design', 'design-patterns', 'design-principles', 'ai']);
    expect(ai.tags).toEqual(['ai-masterclass', 'ai-explained']);
  });
});
