import rss from '@astrojs/rss';
import type { APIContext } from 'astro';
import { SITE_DESCRIPTION, SITE_TITLE } from '@/consts';
import { getPublishedPosts, postUrl } from '@/lib/posts';

export async function GET(context: APIContext) {
  const posts = await getPublishedPosts();
  return rss({
    title: SITE_TITLE,
    description: SITE_DESCRIPTION,
    site: context.site ?? 'https://learnwithmanoj.com',
    trailingSlash: false, // match the canonical URLs
    items: posts.map((post) => ({
      title: post.data.title,
      pubDate: post.data.pubDate,
      description: post.data.description,
      link: postUrl(post),
      categories: post.data.tags,
    })),
    customData: '<language>en-us</language>',
  });
}
