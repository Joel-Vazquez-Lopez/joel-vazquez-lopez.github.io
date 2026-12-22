/**
 * /rss.xml: the Articles section as an RSS 2.0 feed, so readers can follow new
 * articles. Built at build time from src/content/articles; drafts are excluded
 * (getEntries drops them in production). No dependency, no third-party request.
 */
import type { APIRoute } from 'astro';
import { site } from '../config/site';
import { entryHref, getEntries, getProfile } from '../lib/content';

const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const isoDate = (iso: string) => new Date(`${iso}${iso.length === 4 ? '-01-01' : iso.length === 7 ? '-01' : ''}T12:00:00Z`);

export const GET: APIRoute = async ({ site: astroSite }) => {
  const base = (astroSite ?? new URL(site.url)).toString().replace(/\/$/, '');
  const profile = await getProfile();
  const articles = await getEntries('articles');
  const items = articles
    .map((a) => {
      const url = `${base}${entryHref(a, a.data.lang)}`;
      return [
        '    <item>',
        `      <title>${esc(a.data.title)}</title>`,
        `      <link>${url}</link>`,
        `      <guid isPermaLink="true">${url}</guid>`,
        `      <pubDate>${isoDate(a.data.date.iso).toUTCString()}</pubDate>`,
        a.data.summary ? `      <description>${esc(a.data.summary)}</description>` : '',
        ...a.data.topics.map((t) => `      <category>${esc(t)}</category>`),
        '    </item>',
      ]
        .filter(Boolean)
        .join('\n');
    })
    .join('\n');
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>${esc(profile.name)}: Articles</title>
    <link>${base}/articles</link>
    <atom:link href="${base}/rss.xml" rel="self" type="application/rss+xml" />
    <description>Views on AI, language, research and other things.</description>
    <language>en</language>
${items}
  </channel>
</rss>
`;
  return new Response(xml, { headers: { 'Content-Type': 'application/rss+xml; charset=utf-8' } });
};
