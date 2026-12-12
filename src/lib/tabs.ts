/**
 * Series switcher: arrow keys, Home and End move between tabs. Without script
 * every panel shows.
 */
export function initTabs(doc: Document): void {
  for (const root of doc.querySelectorAll<HTMLElement>('[data-tabs]')) {
    const tabs = Array.from(root.querySelectorAll<HTMLButtonElement>('[role="tab"]'));
    const select = (tab: HTMLButtonElement) => {
      for (const t of tabs) {
        const on = t === tab;
        t.setAttribute('aria-selected', String(on));
        t.tabIndex = on ? 0 : -1;
        doc.getElementById(t.getAttribute('aria-controls')!)!.classList.toggle('is-active', on);
      }
    };
    tabs.forEach((tab, i) => {
      const targets: Record<string, number> = {
        ArrowRight: (i + 1) % tabs.length,
        ArrowLeft: (i - 1 + tabs.length) % tabs.length,
        Home: 0,
        End: tabs.length - 1,
      };
      tab.addEventListener('click', () => select(tab));
      tab.addEventListener('keydown', (e) => {
        const target = targets[e.key];
        if (target === undefined) return;
        e.preventDefault();
        select(tabs[target]);
        tabs[target].focus();
      });
    });
  }
}
