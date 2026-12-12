import type { Post } from '@/lib/posts';

interface PostOverrides {
  title?: string;
  description?: string;
  pubDate?: Date;
  tags?: string[];
  youtubeId?: string;
  draft?: boolean;
  body?: string;
}

/** A minimal post entry for unit tests. */
export function makePost(id: string, o: PostOverrides = {}): Post {
  return {
    id,
    collection: 'posts',
    body: o.body,
    data: {
      title: o.title ?? `Title of ${id}`,
      description: o.description ?? `Description of ${id}`,
      pubDate: o.pubDate ?? new Date('2026-01-01T00:00:00Z'),
      tags: o.tags ?? [],
      youtubeId: o.youtubeId,
      draft: o.draft ?? false,
    },
  } as unknown as Post;
}
