/**
 * Refresh the public-source metadata of the knowledge network.
 *
 *   npm run network:collect [-- --github <user> --huggingface <user> --youtube <channel-id>]
 *
 * Reads only public, unauthenticated endpoints (GitHub REST API, Hugging Face
 * Hub API, YouTube channel feed), so private repositories or items can never
 * appear. Forks are skipped. Writes src/data/graph/sources/collected.json with
 * public metadata only (names, descriptions, URLs, dates).
 *
 * Collecting publishes nothing: new items are *candidates*, pending until you
 * include them with `npm run network:review`. The site build never fetches.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { fileURLToPath } from 'node:url';
import type { CollectedFile, CollectedHfItem, CollectedRepo, CollectedVideo } from '../../src/lib/graph/sources.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export const COLLECTED_PATH = path.join(ROOT, 'src/data/graph/sources/collected.json');

const getJson = async <T>(url: string): Promise<T> => {
  const res = await fetch(url, { headers: { Accept: 'application/json', 'User-Agent': 'site-network-collector' } });
  if (!res.ok) throw new Error(`${url} → HTTP ${res.status}`);
  return (await res.json()) as T;
};

/** First sentences of a card description, without Markdown noise. */
function excerpt(text: string | undefined, title?: string): string | undefined {
  if (!text) return undefined;
  let t = text.replace(/\s+/g, ' ').trim();
  if (title && t.toLowerCase().startsWith(title.toLowerCase())) t = t.slice(title.length).trim();
  if (title && t.toLowerCase().startsWith(title.toLowerCase())) t = t.slice(title.length).trim();
  const sentences = t.match(/[^.!?]+[.!?]/g) ?? [t];
  let out = '';
  for (const s of sentences) {
    if ((out + s).length > 240) break;
    out += s;
  }
  return out.trim() || undefined;
}

async function github(user: string): Promise<CollectedRepo[]> {
  type Repo = { name: string; description: string | null; html_url: string; homepage: string | null; language: string | null; topics?: string[]; fork: boolean; private: boolean; created_at: string; pushed_at: string };
  const repos = await getJson<Repo[]>(`https://api.github.com/users/${encodeURIComponent(user)}/repos?per_page=100&type=owner&sort=full_name`);
  return repos
    .filter((r) => !r.fork && !r.private)
    .map((r) => {
      const out: CollectedRepo = { name: r.name, url: r.html_url, created: r.created_at.slice(0, 10), pushed: r.pushed_at.slice(0, 10) };
      if (r.description) out.description = r.description.trim();
      if (r.homepage && /^https:\/\//.test(r.homepage)) out.homepage = r.homepage;
      if (r.language) out.language = r.language;
      if (r.topics?.length) out.topics = r.topics;
      return out;
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}

async function huggingface(user: string) {
  type Item = { id: string; private?: boolean; cardData?: { pretty_name?: string; title?: string; short_description?: string }; description?: string };
  const list = async (kind: 'datasets' | 'spaces' | 'models', base: string): Promise<CollectedHfItem[]> =>
    (await getJson<Item[]>(`https://huggingface.co/api/${kind}?author=${encodeURIComponent(user)}&full=true`))
      .filter((x) => !x.private)
      .map((x) => {
        const title = x.cardData?.pretty_name ?? x.cardData?.title;
        const out: CollectedHfItem = { id: x.id, url: `${base}${x.id}` };
        if (title) out.title = title;
        const description = x.cardData?.short_description ?? excerpt(x.description, title);
        if (description) out.description = description;
        return out;
      })
      .sort((a, b) => a.id.localeCompare(b.id));
  return {
    datasets: await list('datasets', 'https://huggingface.co/datasets/'),
    spaces: await list('spaces', 'https://huggingface.co/spaces/'),
    models: await list('models', 'https://huggingface.co/'),
  };
}

async function youtube(channelId: string | undefined) {
  if (!channelId) return { videos: [] as CollectedVideo[] };
  const res = await fetch(`https://www.youtube.com/feeds/videos.xml?channel_id=${encodeURIComponent(channelId)}`);
  if (!res.ok) throw new Error(`YouTube feed → HTTP ${res.status}`);
  const xml = await res.text();
  const tag = (s: string, t: string) => s.match(new RegExp(`<${t}>([^<]*)</${t}>`))?.[1];
  const decode = (s: string) => s.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>');
  const head = xml.split('<entry>')[0] ?? '';
  const videos = xml
    .split('<entry>')
    .slice(1)
    .map((e) => {
      const id = tag(e, 'yt:videoId')!;
      return { id, title: decode(tag(e, 'title') ?? id), published: (tag(e, 'published') ?? '').slice(0, 10), url: `https://www.youtube.com/watch?v=${id}` };
    });
  return { channel: { title: decode(tag(head, 'title') ?? 'YouTube'), url: `https://www.youtube.com/channel/${channelId}` }, videos };
}

if (import.meta.main) {
  const { values } = parseArgs({ options: { github: { type: 'string' }, huggingface: { type: 'string' }, youtube: { type: 'string' } } });
  const previous = existsSync(COLLECTED_PATH) ? (JSON.parse(readFileSync(COLLECTED_PATH, 'utf8')) as CollectedFile) : undefined;
  const owner = {
    github: values.github ?? previous?.owner.github,
    huggingface: values.huggingface ?? previous?.owner.huggingface,
    youtube: values.youtube ?? previous?.owner.youtube,
  };
  if (!owner.github || !owner.huggingface) {
    console.error('Usage: npm run network:collect -- --github <user> --huggingface <user> [--youtube <channel-id>]');
    process.exit(2);
  }
  const data: CollectedFile = {
    collected: new Date().toISOString().slice(0, 10),
    owner: { github: owner.github, huggingface: owner.huggingface, ...(owner.youtube ? { youtube: owner.youtube } : {}) },
    github: await github(owner.github),
    huggingface: await huggingface(owner.huggingface),
    youtube: await youtube(owner.youtube),
  };
  writeFileSync(COLLECTED_PATH, JSON.stringify({ $comment: 'Generated by `npm run network:collect` from public, unauthenticated APIs. Candidates only: nothing here is published until included with `npm run network:review`.', ...data }, null, 2) + '\n');
  const before = new Set([...(previous?.github ?? []).map((r) => r.name)]);
  const fresh = data.github.filter((r) => !before.has(r.name)).map((r) => r.name);
  console.log(
    `network:collect: ${data.github.length} repositories, ${data.huggingface.datasets.length} datasets, ${data.huggingface.spaces.length} spaces, ${data.huggingface.models.length} models, ${data.youtube.videos.length} videos.`,
  );
  if (previous && fresh.length) console.log(`  new repositories (pending review): ${fresh.join(', ')}`);
}
