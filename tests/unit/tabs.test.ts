// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { initTabs } from '@/lib/tabs';

const html = (count: number, extraRoot = false) => `
  <div data-tabs>
    ${Array.from({ length: count }, (_, i) =>
      `<button role="tab" id="t${i}" aria-controls="p${i}" aria-selected="${i === 0}" tabindex="${i === 0 ? 0 : -1}">T${i}</button>`,
    ).join('')}
    ${Array.from({ length: count }, (_, i) => `<div id="p${i}" class="${i === 0 ? 'is-active' : ''}"></div>`).join('')}
  </div>
  ${extraRoot ? '<div data-tabs></div>' : ''}`;

const tab = (i: number) => document.getElementById(`t${i}`) as HTMLButtonElement;
const panel = (i: number) => document.getElementById(`p${i}`)!;
const press = (i: number, key: string) => {
  const e = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
  tab(i).dispatchEvent(e);
  return e;
};
const expectActive = (active: number, count: number) => {
  for (let i = 0; i < count; i++) {
    expect(tab(i).getAttribute('aria-selected')).toBe(String(i === active));
    expect(tab(i).tabIndex).toBe(i === active ? 0 : -1);
    expect(panel(i).classList.contains('is-active')).toBe(i === active);
  }
};

describe('initTabs', () => {
  beforeEach(() => {
    document.body.innerHTML = html(3);
    initTabs(document);
  });

  it('selects a tab on click', () => {
    tab(2).click();
    expectActive(2, 3);
  });

  it('ArrowRight moves to the next tab, focuses it, and prevents default', () => {
    const e = press(0, 'ArrowRight');
    expect(e.defaultPrevented).toBe(true);
    expectActive(1, 3);
    expect(document.activeElement).toBe(tab(1));
  });

  it('ArrowRight wraps from the last tab to the first', () => {
    press(2, 'ArrowRight');
    expectActive(0, 3);
    expect(document.activeElement).toBe(tab(0));
  });

  it('ArrowLeft moves back and wraps from the first to the last', () => {
    press(1, 'ArrowLeft');
    expectActive(0, 3);
    press(0, 'ArrowLeft');
    expectActive(2, 3);
    expect(document.activeElement).toBe(tab(2));
  });

  it('Home and End jump to the ends', () => {
    press(1, 'End');
    expectActive(2, 3);
    press(2, 'Home');
    expectActive(0, 3);
  });

  it('ignores other keys without preventing default', () => {
    const e = press(0, 'a');
    expect(e.defaultPrevented).toBe(false);
    expectActive(0, 3);
  });
});

describe('initTabs setup', () => {
  it('handles several roots independently and tolerates an empty one', () => {
    document.body.innerHTML = html(2, true);
    initTabs(document);
    press(0, 'End');
    expectActive(1, 2);
  });

  it('does nothing when the page has no tab roots', () => {
    document.body.innerHTML = '<p>none</p>';
    expect(() => initTabs(document)).not.toThrow();
    expect(document.body.innerHTML).toBe('<p>none</p>');
  });
});
