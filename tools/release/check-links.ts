/**
 * Broken-link check for a built site (default: dist/).
 *
 *   node tools/release/check-links.ts [dir] [--external]
 *
 * Internal links, images, scripts and stylesheets must resolve to a file in the
 * build; #fragments must match an id on the target page (or, on the graph
 * explorer, a node id in its embedded data). mailto: links must be well formed.
 * With --external, every external URL is also requested (HEAD, then GET).
 * Exits 1 on any broken link.
 */
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, resolve, dirname, posix } from 'node:path';

const SITE = 'https://joel-vazquez-lopez.github.io';
const args = process.argv.slice(2);
const external = args.includes('--external');
const root = resolve(args.find((a) => !a.startsWith('--')) ?? 'dist');

if (!existsSync(root)) {
  console.error(`check-links: ${root} does not exist. Run the build first.`);
  process.exit(1);
}

const walk = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? walk(path) : [path];
  });

const files = walk(root);
const pages = files.filter((f) => f.endsWith('.html'));
const htmlCache = new Map<string, string>();
const read = (f: string) => {
  if (!htmlCache.has(f)) htmlCache.set(f, readFileSync(f, 'utf8'));
  return htmlCache.get(f)!;
};

/** Resolve a site path to a built file, as GitHub Pages would. */
function fileFor(pathname: string): string | null {
  const clean = decodeURIComponent(pathname.split('?')[0]);
  const candidates = clean.endsWith('/')
    ? [join(root, clean, 'index.html')]
    : [join(root, clean), join(root, clean, 'index.html'), join(root, `${clean}.html`)];
  return candidates.find((c) => existsSync(c) && statSync(c).isFile()) ?? null;
}

function idsOf(file: string): Set<string> {
  const html = read(file);
  const ids = new Set([...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]));
  // The graph explorer resolves #node-id against its embedded dataset.
  const json = /<script type="application\/json" data-graph-json[^>]*>([\s\S]*?)<\/script>/.exec(html);
  if (json) for (const node of JSON.parse(json[1]).nodes ?? []) ids.add(node.id);
  return ids;
}

const problems: string[] = [];
const externals = new Map<string, Set<string>>();
let checked = 0;

for (const page of pages) {
  const html = read(page);
  const pagePath = '/' + relative(root, page).split('\\').join('/');
  const refs = new Set<string>();
  for (const m of html.matchAll(/\s(?:href|src)="([^"]*)"/g)) refs.add(m[1]);
  for (const m of html.matchAll(/\ssrcset="([^"]*)"/g)) for (const part of m[1].split(',')) refs.add(part.trim().split(/\s+/)[0]);
  for (const m of html.matchAll(/<meta[^>]+content="(https?:\/\/[^"]+\.(?:png|jpe?g|webp))"/g)) refs.add(m[1]);
  // Resource links inside the embedded network data (shown in the explorer's details panel).
  const graphJson = /<script type="application\/json" data-graph-json[^>]*>([\s\S]*?)<\/script>/.exec(html);
  if (graphJson) {
    const data = JSON.parse(graphJson[1]) as { nodes: Array<{ url?: string; links?: Array<{ url: string }> }> };
    for (const n of data.nodes) {
      if (n.url) refs.add(n.url);
      for (const l of n.links ?? []) refs.add(l.url);
    }
  }

  for (let ref of refs) {
    if (!ref) {
      problems.push(`${pagePath}: empty link`);
      continue;
    }
    ref = ref.replace(/&amp;/g, '&');
    checked++;
    if (ref.startsWith('mailto:')) {
      if (!/^mailto:[^@\s]+@[^@\s]+\.[^@\s]+$/.test(ref)) problems.push(`${pagePath}: malformed ${ref}`);
      continue;
    }
    if (ref.startsWith('data:') || ref.startsWith('tel:')) continue;
    if (ref.startsWith(SITE)) {
      const local = ref.slice(SITE.length) || '/';
      // Other GitHub Pages project sites share this domain (e.g. /<repo>/…):
      // if the path is not part of this build, treat it as an external link.
      if (fileFor(local.split('#')[0]) || local.startsWith('/#')) ref = local;
      else {
        if (!externals.has(ref)) externals.set(ref, new Set());
        externals.get(ref)!.add(pagePath);
        continue;
      }
    }
    if (/^https?:\/\//.test(ref)) {
      if (ref.startsWith('http://')) problems.push(`${pagePath}: insecure http link ${ref}`);
      if (!externals.has(ref)) externals.set(ref, new Set());
      externals.get(ref)!.add(pagePath);
      continue;
    }
    if (/^[a-z]+:/i.test(ref)) {
      problems.push(`${pagePath}: unexpected scheme ${ref}`);
      continue;
    }

    const [pathPart, fragment] = ref.split('#');
    const target = pathPart
      ? fileFor(pathPart.startsWith('/') ? pathPart : posix.join(dirname(pagePath), pathPart))
      : page;
    if (!target) {
      problems.push(`${pagePath}: broken link ${ref}`);
      continue;
    }
    if (fragment && target.endsWith('.html') && !idsOf(target).has(decodeURIComponent(fragment))) {
      problems.push(`${pagePath}: missing anchor ${ref}`);
    }
  }
}

if (external) {
  const check = async (url: string): Promise<string | null> => {
    for (const method of ['HEAD', 'GET']) {
      try {
        const res = await fetch(url, {
          method,
          redirect: 'follow',
          signal: AbortSignal.timeout(15000),
          headers: { 'User-Agent': 'site-link-check/1.0' },
        });
        if (res.ok) return null;
        if (method === 'GET') return `HTTP ${res.status}`;
      } catch (error) {
        if (method === 'GET') return (error as Error).message;
      }
    }
    return 'unreachable';
  };
  // Hosts that refuse automated requests (e.g. LinkedIn answers HTTP 999):
  // reported as unverified for a manual check rather than as broken.
  const BOT_BLOCKING = /(^|\.)linkedin\.com$/;
  for (const [url, from] of externals) {
    const error = await check(url);
    if (!error) continue;
    if (BOT_BLOCKING.test(new URL(url).hostname)) console.log(`  unverified (blocks automated checks): ${url} → ${error}`);
    else problems.push(`${[...from][0]}: external link ${url} → ${error}`);
  }
}

console.log(
  `check-links: ${pages.length} pages, ${checked} references, ${externals.size} external URL(s)` +
    (external ? ' (checked)' : ' (not fetched; use --external)'),
);
if (!external && externals.size) for (const url of externals.keys()) console.log(`  external: ${url}`);
if (problems.length) {
  console.error(`\n${problems.length} problem(s):`);
  for (const p of problems) console.error(`  ✗ ${p}`);
  process.exit(1);
}
console.log('check-links: no broken links.');
