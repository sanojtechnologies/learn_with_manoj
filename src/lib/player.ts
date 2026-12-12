/** Swap a YouTube thumbnail facade for the real player when it is clicked. */
export function initPlayers(doc: Document): void {
  doc.addEventListener('click', (event) => {
    const host = (event.target as Element).closest<HTMLElement>('[data-yt-embed]');
    if (!host) return;
    event.preventDefault();
    const iframe = doc.createElement('iframe');
    iframe.src = host.dataset.ytSrc!;
    iframe.title = host.dataset.ytTitle!;
    iframe.loading = 'lazy';
    iframe.allow =
      'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share';
    iframe.referrerPolicy = 'strict-origin-when-cross-origin';
    iframe.allowFullscreen = true;
    iframe.className = 'absolute inset-0 h-full w-full border-0';
    host.replaceChildren(iframe);
  });
}
