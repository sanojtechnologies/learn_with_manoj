import { describe, expect, it } from 'vitest';
import {
  $,
  $$,
  SERIES_TAGS,
  dom,
  hrefs,
  isoDate,
  loadPosts,
  meta,
  postHref,
  postsWithVideo,
  readPage,
  seriesPosts,
  spell,
  text,
} from './helpers';

const home = () => dom('/');
const newestVideoDate = () => postsWithVideo()[0].pubDate;

describe('src/pages/index.astro', () => {
  describe('hero', () => {
    it('has one h1 and the two primary actions', () => {
      const hero = $(home(), '.hero');
      expect($$(home(), 'h1')).toHaveLength(1);
      expect(text($(hero, 'h1'))).toBe('Practical software engineering, written and on video.');
      const actions = $$(hero, '.hero-actions a');
      expect(hrefs(actions)).toEqual(['/blog', '/videos']);
    });

    it('leads with the newest post that has a video', () => {
      const episode = $(home(), 'article.episode');
      const link = $(episode, '.episode-title a');
      const slug = link.getAttribute('href')!.replace('/blog/', '');
      const post = loadPosts().find((p) => p.slug === slug);
      expect(post, `hero links to an unknown post: ${slug}`).toBeDefined();
      expect(post!.youtubeId).toBeTruthy();
      // Several posts may share the newest date; the hero must be one of them.
      expect(post!.pubDate).toBe(newestVideoDate());
      expect(text(link)).toBe(post!.title);
    });

    it('links the thumbnail, the post and YouTube to that same episode', () => {
      const episode = $(home(), 'article.episode');
      const href = $(episode, '.episode-title a').getAttribute('href')!;
      const post = loadPosts().find((p) => postHref(p) === href)!;
      expect($(episode, 'a.episode-frame').getAttribute('href')).toBe(href);
      expect($(episode, 'a.episode-frame img').getAttribute('src')).toBe(`https://i.ytimg.com/vi/${post.youtubeId}/maxresdefault.jpg`);
      const actions = $$(episode, '.episode-actions a');
      expect(actions.map(text)).toEqual(['Read the post', 'Watch on YouTube']);
      expect(actions[0].getAttribute('href')).toBe(href);
      expect(actions[1].getAttribute('href')).toBe(`https://www.youtube.com/watch?v=${post.youtubeId}`);
      expect(actions[1].getAttribute('rel')).toContain('noopener');
    });

    it('labels the episode with its date and series', () => {
      const episode = $(home(), 'article.episode');
      const post = loadPosts().find((p) => postHref(p) === $(episode, '.episode-title a').getAttribute('href'))!;
      expect($(episode, 'time').getAttribute('datetime')).toBe(isoDate(post));
      const labels = $$(episode, '.episode-meta span').map(text);
      expect(labels[0]).toBe('Latest episode');
      const series = Object.values(SERIES_TAGS).find((s) => post.tags.some((t) => s.tags.includes(t)));
      if (series) expect(labels[1]).toMatch(new RegExp(`^${series.label}( \\d+)?$`, 'u'));
    });
  });

  describe('series panels', () => {
    const keys = Object.keys(SERIES_TAGS);

    it('has a tab per series, each controlling its own panel', () => {
      const tabs = $$(home(), '[role="tab"]');
      expect(tabs.map((t) => t.id)).toEqual(keys.map((k) => `tab-${k}`));
      expect(tabs.map((t) => t.getAttribute('aria-controls'))).toEqual(keys.map((k) => `panel-${k}`));
      expect(tabs.map(text)).toEqual(keys.map((k) => SERIES_TAGS[k].label));
      expect($$(home(), '[role="tabpanel"]').map((p) => p.id)).toEqual(keys.map((k) => `panel-${k}`));
    });

    it('starts with only the first tab selected and its panel shown', () => {
      const tabs = $$(home(), '[role="tab"]');
      expect(tabs.map((t) => t.getAttribute('aria-selected'))).toEqual(['true', 'false', 'false', 'false']);
      expect(tabs.map((t) => t.getAttribute('tabindex'))).toEqual(['0', '-1', '-1', '-1']);
      const panels = $$(home(), '[role="tabpanel"]');
      expect(panels.map((p) => p.classList.contains('is-active'))).toEqual([true, false, false, false]);
      for (const [i, panel] of panels.entries()) expect(panel.getAttribute('aria-labelledby')).toBe(tabs[i].id);
    });

    it.each(keys)('%s: the panel lists every post of the series, once', (key) => {
      const panel = $(home(), `#panel-${key}`);
      const listed = hrefs($$(panel, '.syllabus a'));
      expect(listed.slice().sort()).toEqual(seriesPosts(key).map(postHref).sort());
      expect(new Set(listed).size).toBe(listed.length);
    });

    it.each(keys)('%s: the panel states the real number of posts', (key) => {
      const panel = $(home(), `#panel-${key}`);
      const n = seriesPosts(key).length;
      expect(text($(panel, '.series-intro .meta'))).toBe(`${n} posts, in episode order`);
      const more = panel.querySelector('details.syllabus-more summary');
      if (more) expect(text(more)).toBe(`Show all ${n}`);
    });

    it.each(keys)('%s: numbered episodes ascend and unnumbered ones come last', (key) => {
      const rows = $$(home(), `#panel-${key} .syllabus li`);
      const nums = rows.map((li) => text($(li, '.num')));
      const firstBlank = nums.indexOf('');
      const numbered = (firstBlank === -1 ? nums : nums.slice(0, firstBlank)).map(Number);
      expect(numbered.every((n) => Number.isInteger(n) && n > 0)).toBe(true);
      expect(numbered).toEqual(numbered.slice().sort((a, b) => a - b));
      if (firstBlank !== -1) expect(nums.slice(firstBlank).every((n) => n === '')).toBe(true);
    });

    it('marks at most one episode per series as "Start here"', () => {
      for (const key of keys) {
        const starts = $$(home(), `#panel-${key} .syllabus li.is-start`);
        expect(starts.length).toBeLessThanOrEqual(1);
        for (const li of starts) expect(text($(li, '.start'))).toBe('Start here');
      }
    });
  });

  describe('episode counts in the copy', () => {
    const topics = () => $$(home(), 'ul.topics li');

    it('has the four topic areas', () => {
      expect(topics().map((li) => $(li, 'h3 a').getAttribute('href'))).toEqual([
        '/tags/system-design',
        '/tags/design-patterns',
        '/tags/ai',
        '/tags/software-engineering',
      ]);
    });

    it('spells out the real number of System Design episodes', () => {
      const n = seriesPosts('system-design').length;
      expect(text($(topics()[0], 'p'))).toContain(`${spell(n)} episodes and counting`);
    });

    it('spells out the real number of AI episodes across both series', () => {
      const n = seriesPosts('ai').length;
      expect(n).toBeGreaterThan(seriesPosts('ai').filter((p) => p.tags.includes('ai-masterclass')).length);
      expect(text($(topics()[2], 'p'))).toContain(`${spell(n)} episodes between the AI Masterclass and AI Explained series`);
    });

    it('states no other count and leaves no stale or broken copy', () => {
      const copy = topics().map((li) => text($(li, 'p'))).join(' ');
      const found = [...copy.matchAll(/\b([A-Z][a-z]+(?:-[a-z]+)?|\d+) episodes?\b/gu)].map((m) => m[1]).sort();
      const expected = [spell(seriesPosts('system-design').length), spell(seriesPosts('ai').length)].sort();
      expect(found).toEqual(expected);
      const body = text($(home(), 'main'));
      for (const bad of ['undefined', 'NaN', '[object', '${', 'TODO', 'lorem']) expect(body).not.toContain(bad);
    });
  });

  describe('lists and sections', () => {
    it('shows the five newest other posts, newest first, without repeating the hero', () => {
      const hero = $(home(), '.episode-title a').getAttribute('href')!;
      const rows = $$(home(), '[aria-labelledby="latest-posts-heading"] li.row');
      const shown = hrefs(rows.map((r) => $(r, '.row-title a')));
      const expectedDates = loadPosts().filter((p) => postHref(p) !== hero).slice(0, 5).map((p) => p.pubDate);
      expect(shown).toHaveLength(5);
      expect(shown).not.toContain(hero);
      expect(shown.map((h) => loadPosts().find((p) => postHref(p) === h)!.pubDate)).toEqual(expectedDates);
    });

    it('keeps the video rail free of videos already shown above', () => {
      const posts = loadPosts();
      const hero = posts.find((p) => postHref(p) === $(home(), '.episode-title a').getAttribute('href'))!;
      const rows = $$(home(), '[aria-labelledby="latest-posts-heading"] li.row').map(
        (r) => posts.find((p) => postHref(p) === $(r, '.row-title a').getAttribute('href'))!,
      );
      const shownIds = new Set([hero, ...rows].map((p) => p.youtubeId));
      const cards = $$(home(), '.rail article.video');
      expect(cards.length).toBeLessThanOrEqual(8);
      for (const card of cards) {
        const id = new URL($(card, 'a.video-frame').getAttribute('href')!).searchParams.get('v');
        expect(shownIds.has(id!)).toBe(false);
      }
    });

    it('answers four frequently asked questions', () => {
      expect($$(home(), '#faq-heading')).toHaveLength(1);
      expect($$(home(), '.faq dt')).toHaveLength(4);
      expect($$(home(), '.faq dd')).toHaveLength(4);
    });

    it('ends with the subscribe band and no new-episode banner', () => {
      expect($$(home(), '.site-banner')).toHaveLength(0);
      const band = $(home(), 'main > section.close');
      expect(band.nextElementSibling).toBeNull();
    });
  });

  describe('page metadata', () => {
    it('has the homepage title, the site description and the bare-domain canonical', () => {
      expect(home().title).toContain('System design, design patterns & AI for engineers');
      expect(meta(home(), 'description')).toMatch(/^System design, design patterns and AI for engineers/u);
      expect($(home(), 'link[rel="canonical"]').getAttribute('href')).toBe('https://learnwithmanoj.com');
    });

    it('is not blocked from indexing', () => {
      expect(meta(home(), 'robots')).toMatch(/^index,follow/u);
      expect(readPage('/')).not.toContain('noindex');
    });
  });
});
