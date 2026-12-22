// @ts-check
import { defineConfig, fontProviders } from 'astro/config';
import sitemap from '@astrojs/sitemap';

// https://astro.build/config
export default defineConfig({
  // User site on GitHub Pages: served from the domain root, so no `base` is needed.
  site: 'https://joel-vazquez-lopez.github.io',
  output: 'static',
  trailingSlash: 'ignore',

  // sitemap-index.xml for search engines; the 404 page is never listed.
  integrations: [
    sitemap({
      filter: (page) => !/\/404\/?$/.test(page),
      // English at the root, Spanish under /es: each URL lists its other-language version (hreflang).
      i18n: { defaultLocale: 'en', locales: { en: 'en', es: 'es' } },
    }),
  ],

  // Fonts are downloaded at build time and self-hosted from /_astro.
  // Visitors never make requests to third-party font services.
  fonts: [
    {
      provider: fontProviders.fontsource(),
      name: 'Newsreader',
      cssVariable: '--font-newsreader',
      weights: ['300 600'],
      styles: ['normal', 'italic'],
      subsets: ['latin', 'latin-ext'],
      fallbacks: ['Georgia', 'serif'],
    },
    {
      provider: fontProviders.fontsource(),
      name: 'Geist',
      cssVariable: '--font-geist',
      weights: ['300 600'],
      styles: ['normal'],
      subsets: ['latin', 'latin-ext'],
      fallbacks: ['system-ui', 'sans-serif'],
    },
    {
      provider: fontProviders.fontsource(),
      name: 'Geist Mono',
      cssVariable: '--font-geist-mono',
      weights: ['400', '500'],
      styles: ['normal'],
      subsets: ['latin'],
      fallbacks: ['ui-monospace', 'monospace'],
    },
  ],
});
