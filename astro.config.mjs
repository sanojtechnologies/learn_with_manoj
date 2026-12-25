// @ts-check
import { defineConfig } from 'astro/config';
import mdx from '@astrojs/mdx';
import sitemap from '@astrojs/sitemap';

import { SITE_URL } from './src/consts.ts';

// https://astro.build/config
export default defineConfig({
  site: SITE_URL,
  trailingSlash: 'never',
  // Astro 7 defaults to JSX whitespace rules, which join inline elements that
  // are only separated by a line break. Keep the HTML rules.
  compressHTML: true,
  build: {
    format: 'directory',
  },
  vite: {
    // Without a target, Vite 8 writes media queries as (width<=60rem), which
    // Safari before 16.4 ignores, dropping the phone layout.
    build: { cssTarget: 'safari15.4' },
    ssr: {
      // youtubei.js relies on a dynamic class registry that breaks when
      // Vite bundles + tree-shakes it for SSR. Keep it external so Node
      // loads it directly from node_modules at build time.
      external: ['youtubei.js'],
    },
  },
  integrations: [
    mdx({
      // Inherit Shiki settings from markdown config below.
    }),
    sitemap({
      filter: (page) => !page.includes('/404'),
      changefreq: 'weekly',
      priority: 0.7,
    }),
  ],
  markdown: {
    shikiConfig: {
      themes: {
        light: 'github-light',
        dark: 'github-dark',
      },
      wrap: true,
    },
  },
});
