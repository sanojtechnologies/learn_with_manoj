// One-shot script to enumerate every video on a YouTube channel via InnerTube.
// Usage: node scripts/list-channel-videos.mjs UCxxxxxxxxxxxxxxxxxxxxx
// Output: tab-separated rows of `videoId<TAB>publishedRelative<TAB>title` to stdout.

import { fileURLToPath } from 'node:url';
import { Innertube } from 'youtubei.js';

export async function main(channelId = process.argv[2]) {
  if (!channelId) {
    console.error('usage: node scripts/list-channel-videos.mjs <UC...>');
    process.exit(1);
  }

  // Every channel has an auto-generated "uploads" playlist with ID `UU` + the
  // channel-ID suffix (the leading `UC` becomes `UU`). Fetching it via
  // getPlaylist + continuations is the most reliable way to enumerate uploads.
  const uploadsId = channelId.replace(/^UC/u, 'UU');

  const yt = await Innertube.create({ retrieve_player: false });
  let playlist = await yt.getPlaylist(uploadsId);

  const out = [];
  const seen = new Set();
  // YouTube serves playlist items as `LockupView` now; `PlaylistVideo` is the older shape.
  const push = (v) => {
    const id = v?.id ?? v?.content_id;
    if (!id || seen.has(id) || (v.content_type && v.content_type !== 'VIDEO')) return;
    seen.add(id);
    const details = (v.metadata?.metadata?.metadata_rows ?? [])
      .flatMap((row) => row.metadata_parts ?? [])
      .map((part) => part.text.text);
    out.push({
      id,
      title: (v.title ?? v.metadata?.title)?.text ?? '',
      published: v.published?.text ?? details.find((d) => d.endsWith(' ago')) ?? '',
      views: v.view_count?.text ?? details.find((d) => !d.endsWith(' ago')) ?? '',
    });
  };

  for (const v of playlist.videos ?? []) push(v);

  while (playlist.has_continuation) {
    playlist = await playlist.getContinuation();
    for (const v of playlist.videos ?? []) push(v);
  }

  for (const v of out) {
    process.stdout.write(`${v.id}\t${v.published}\t${v.views}\t${v.title}\n`);
  }
  console.error(`enumerated ${out.length} videos`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
