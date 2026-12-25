/**
 * Client scripts. Astro emits them as inline `<script type="module">` blocks,
 * which jsdom does not run. The tests load the built page with scripts enabled
 * and then evaluate the emitted module code in the page, the way a browser runs
 * a deferred module: after the document has been parsed.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { JSDOM } from 'jsdom';
import { describe, expect, it } from 'vitest';
import { DIST, loadPosts, pageFile, postHref, postsWithVideo } from './helpers';

interface Page {
  window: JSDOM['window'];
  document: Document;
}

/** Code of every module script on the page, inline or from a built file. */
function moduleScripts(html: string): string[] {
  const doc = new JSDOM(html).window.document;
  return Array.from(doc.querySelectorAll<HTMLScriptElement>('script[type="module"]')).map((s) => {
    const src = s.getAttribute('src');
    return src ? readFileSync(join(DIST, src), 'utf8') : (s.textContent ?? '');
  });
}

function load(route: string): Page {
  const html = readFileSync(pageFile(route), 'utf8');
  const dom = new JSDOM(html, { runScripts: 'dangerously', url: `https://learnwithmanoj.com${route === '/' ? '/' : route}` });
  for (const code of moduleScripts(html)) {
    // Only the analytics bundle is skipped: it needs the network by design.
    if (code.includes('@vercel/analytics')) continue;
    dom.window.eval(code);
  }
  return { window: dom.window, document: dom.window.document };
}

const key = (page: Page, el: Element, name: string) =>
  el.dispatchEvent(new page.window.KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true }));
const click = (page: Page, el: Element) => el.dispatchEvent(new page.window.MouseEvent('click', { bubbles: true, cancelable: true }));

describe('client scripts: emitted code', () => {
  it('ships the series switcher as inline module code on the homepage', () => {
    const scripts = moduleScripts(readFileSync(pageFile('/'), 'utf8')).filter((c) => c.includes('data-tabs'));
    expect(scripts).toHaveLength(1);
    expect(scripts[0]).not.toMatch(/\bimport\b|\bexport\b/u);
  });

  it('ships the video player as inline module code on posts with a video, and not on posts without one', () => {
    for (const post of loadPosts()) {
      const scripts = moduleScripts(readFileSync(pageFile(postHref(post)), 'utf8')).filter((c) => c.includes('data-yt-embed'));
      expect(scripts, post.slug).toHaveLength(post.youtubeId ? 1 : 0);
    }
  });

  it('runs the head script that flags JavaScript', () => {
    expect(load('/').document.documentElement.classList.contains('js')).toBe(true);
  });
});

describe('client scripts: series tabs on the homepage', () => {
  const state = (page: Page) => {
    const tabs = Array.from(page.document.querySelectorAll<HTMLButtonElement>('[role="tab"]'));
    return {
      selected: tabs.map((t) => t.getAttribute('aria-selected')),
      tabindex: tabs.map((t) => t.tabIndex),
      active: tabs.map((t) => page.document.getElementById(t.getAttribute('aria-controls')!)!.classList.contains('is-active')),
      focused: tabs.map((t) => page.document.activeElement === t),
      tabs,
    };
  };

  it('starts on the first tab', () => {
    const s = state(load('/'));
    expect(s.tabs).toHaveLength(4);
    expect(s.selected).toEqual(['true', 'false', 'false', 'false']);
    expect(s.active).toEqual([true, false, false, false]);
  });

  it('switches panel when a tab is clicked', () => {
    const page = load('/');
    click(page, state(page).tabs[2]);
    const s = state(page);
    expect(s.selected).toEqual(['false', 'false', 'true', 'false']);
    expect(s.tabindex).toEqual([-1, -1, 0, -1]);
    expect(s.active).toEqual([false, false, true, false]);
    click(page, s.tabs[1]);
    expect(state(page).active).toEqual([false, true, false, false]);
  });

  it('moves to the next tab with ArrowRight and focuses it', () => {
    const page = load('/');
    const { tabs } = state(page);
    key(page, tabs[0], 'ArrowRight');
    const s = state(page);
    expect(s.selected).toEqual(['false', 'true', 'false', 'false']);
    expect(s.active).toEqual([false, true, false, false]);
    expect(s.focused).toEqual([false, true, false, false]);
    expect(s.tabindex).toEqual([-1, 0, -1, -1]);
  });

  it('wraps around at both ends with the arrow keys', () => {
    const page = load('/');
    const { tabs } = state(page);
    key(page, tabs[0], 'ArrowLeft');
    expect(state(page).selected).toEqual(['false', 'false', 'false', 'true']);
    key(page, tabs[3], 'ArrowRight');
    expect(state(page).selected).toEqual(['true', 'false', 'false', 'false']);
  });

  it('moves to the previous tab with ArrowLeft', () => {
    const page = load('/');
    const { tabs } = state(page);
    click(page, tabs[2]);
    key(page, tabs[2], 'ArrowLeft');
    expect(state(page).selected).toEqual(['false', 'true', 'false', 'false']);
    expect(state(page).focused).toEqual([false, true, false, false]);
  });

  it('jumps to the last tab with End and the first with Home', () => {
    const page = load('/');
    const { tabs } = state(page);
    key(page, tabs[0], 'End');
    let s = state(page);
    expect(s.selected).toEqual(['false', 'false', 'false', 'true']);
    expect(s.active).toEqual([false, false, false, true]);
    expect(s.focused).toEqual([false, false, false, true]);
    key(page, tabs[3], 'Home');
    s = state(page);
    expect(s.selected).toEqual(['true', 'false', 'false', 'false']);
    expect(s.focused).toEqual([true, false, false, false]);
  });

  it('ignores other keys and lets them through', () => {
    const page = load('/');
    const { tabs } = state(page);
    const notPrevented = key(page, tabs[0], 'a');
    expect(notPrevented).toBe(true);
    expect(state(page).selected).toEqual(['true', 'false', 'false', 'false']);
  });

  it('stops the default action for the keys it handles', () => {
    const page = load('/');
    const { tabs } = state(page);
    expect(key(page, tabs[0], 'ArrowRight')).toBe(false);
  });
});

describe('client scripts: video player on posts', () => {
  const post = () => postsWithVideo()[0];

  it('swaps the thumbnail for a youtube-nocookie iframe when the play button is clicked', () => {
    const page = load(postHref(post()));
    const player = page.document.querySelector('[data-yt-embed]')!;
    expect(player.querySelector('iframe')).toBeNull();
    click(page, player.querySelector('button')!);
    const iframe = player.querySelector('iframe')!;
    expect(iframe).not.toBeNull();
    expect(new URL(iframe.src).origin).toBe('https://www.youtube-nocookie.com');
    expect(new URL(iframe.src).pathname).toBe(`/embed/${post().youtubeId}`);
    expect(iframe.src).toContain('autoplay=1');
    expect(iframe.title).toBe(post().title);
    expect(iframe.allowFullscreen).toBe(true);
    expect(iframe.allow).toContain('autoplay');
    expect(iframe.referrerPolicy).toBe('strict-origin-when-cross-origin');
    expect(player.querySelector('button')).toBeNull();
    expect(player.querySelector('img')).toBeNull();
    expect(player.children).toHaveLength(1);
  });

  it('also works when the thumbnail image itself is clicked', () => {
    const page = load(postHref(post()));
    const player = page.document.querySelector('[data-yt-embed]')!;
    click(page, player.querySelector('img')!);
    expect(player.querySelector('iframe')).not.toBeNull();
  });

  it('does nothing for clicks elsewhere on the page', () => {
    const page = load(postHref(post()));
    click(page, page.document.querySelector('h1')!);
    click(page, page.document.body);
    expect(page.document.querySelectorAll('iframe')).toHaveLength(0);
    expect(page.document.querySelector('[data-yt-embed] button')).not.toBeNull();
  });

  it('blocks the default action of a click on the player', () => {
    const page = load(postHref(post()));
    const button = page.document.querySelector('[data-yt-embed] button')!;
    expect(click(page, button)).toBe(false);
  });

  it('loads only one iframe, even when clicked twice', () => {
    const page = load(postHref(post()));
    const player = page.document.querySelector('[data-yt-embed]')!;
    click(page, player.querySelector('button')!);
    click(page, player.querySelector('iframe')!);
    expect(page.document.querySelectorAll('iframe')).toHaveLength(1);
  });
});
