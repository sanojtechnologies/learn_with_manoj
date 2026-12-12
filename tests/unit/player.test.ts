// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { initPlayers } from '@/lib/player';

describe('initPlayers', () => {
  beforeEach(() => {
    document.body.innerHTML = `
      <div id="host" data-yt-embed data-yt-src="https://www.youtube-nocookie.com/embed/abc?autoplay=1" data-yt-title="My video">
        <img id="thumb" src="t.jpg" alt="">
      </div>
      <p id="other">Not a player</p>`;
    initPlayers(document);
  });

  it('replaces the facade with a configured iframe when clicked', () => {
    const e = new MouseEvent('click', { bubbles: true, cancelable: true });
    document.getElementById('thumb')!.dispatchEvent(e);
    const host = document.getElementById('host')!;
    expect(e.defaultPrevented).toBe(true);
    expect(host.children).toHaveLength(1);
    const iframe = host.firstElementChild as HTMLIFrameElement;
    expect(iframe.tagName).toBe('IFRAME');
    expect(iframe.getAttribute('src')).toBe('https://www.youtube-nocookie.com/embed/abc?autoplay=1');
    expect(iframe.title).toBe('My video');
    expect(iframe.loading).toBe('lazy');
    expect(iframe.allow).toBe(
      'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share',
    );
    expect(iframe.referrerPolicy).toBe('strict-origin-when-cross-origin');
    expect(iframe.allowFullscreen).toBe(true);
    expect(iframe.className).toBe('absolute inset-0 h-full w-full border-0');
  });

  it('also works when the host itself is the click target', () => {
    document.getElementById('host')!.click();
    expect(document.querySelectorAll('iframe')).toHaveLength(1);
  });

  it('ignores clicks outside any player', () => {
    const e = new MouseEvent('click', { bubbles: true, cancelable: true });
    document.getElementById('other')!.dispatchEvent(e);
    expect(e.defaultPrevented).toBe(false);
    expect(document.querySelectorAll('iframe')).toHaveLength(0);
    expect(document.getElementById('thumb')).not.toBeNull();
  });
});
