/**
 * Production privacy check. Fails (exit 1) if anything private could be
 * committed or deployed.
 *
 *   node tools/release/check-privacy.ts [dist-dir]
 *
 * Scans
 *   1. every file git would commit: tracked files plus untracked files that
 *      are not ignored (so it also protects the very first commit);
 *   2. the build output (default dist/), i.e. exactly what GitHub Pages serves.
 *
 * Looks for: private Obsidian artefacts (vault folders, approval manifests,
 * allowlists, previews, inventories), credentials and keys, local absolute
 * paths, the configured vault path, raw note front matter, draft content in
 * the build, placeholder (illustrative) data in the build, unexpected e-mail
 * addresses, and unapproved fields in public-graph.json.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, join, relative, resolve } from 'node:path';
import { parse as parseYaml } from 'yaml';

const repo = resolve(import.meta.dirname, '../..');
const dist = resolve(process.argv[2] ?? join(repo, 'dist'));
const SELF = relative(repo, import.meta.filename);

const errors: string[] = [];
const warnings: string[] = [];

// ── What would be committed ──────────────────────────────────────────────────
let committable: string[] = [];
try {
  committable = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', '-z'], {
    cwd: repo,
    encoding: 'utf8',
  })
    .split('\0')
    .filter(Boolean)
    .filter((f) => existsSync(join(repo, f)));
} catch {
  warnings.push('git is unavailable: repository files were not scanned.');
}

const walk = (dir: string): string[] =>
  existsSync(dir)
    ? readdirSync(dir).flatMap((name) => {
        const path = join(dir, name);
        return statSync(path).isDirectory() ? walk(path) : [path];
      })
    : [];
const built = walk(dist);
if (!built.length) errors.push(`No build output in ${relative(repo, dist) || dist}. Run the build first.`);

// ── Forbidden files ──────────────────────────────────────────────────────────
const FORBIDDEN_FILES: Array<[RegExp, string]> = [
  [/(^|\/)\.obsidian(\/|$)/, 'Obsidian vault configuration'],
  [/(^|\/)\.obsidian-preview(\/|$)/, 'private graph preview'],
  [/(^|\/)approvals\.json$/, 'approval manifest'],
  [/obsidian-allowlist/i, 'Obsidian allowlist'],
  [/\.private\.[a-z]+$/, 'private artefact'],
  [/(^|\/)inventory[^/]*\.(json|txt|csv)$/i, 'vault inventory'],
  [/(^|\/)\.env(\.|$)/, 'environment file'],
  [/\.(pem|key|p12|pfx)$/, 'key or certificate'],
  [/(^|\/)id_(rsa|ed25519|ecdsa)/, 'SSH key'],
  [/(^|\/)\.npmrc$/, 'npm credentials file'],
];
for (const [label, list] of [
  ['repo', committable],
  ['build', built.map((f) => relative(dist, f))],
] as const) {
  for (const file of list) {
    for (const [re, what] of FORBIDDEN_FILES) if (re.test(file)) errors.push(`${label}: ${file} looks like a ${what}.`);
  }
}

// ── Content patterns ─────────────────────────────────────────────────────────
const home = homedir();
const vault = process.env.OBSIDIAN_VAULT?.trim();
const SECRET_PATTERNS: Array<[RegExp, string]> = [
  [new RegExp('-----BEGIN [A-Z ]*PRIVATE ' + 'KEY-----'), 'private key'],
  [/\bghp_[A-Za-z0-9]{36}\b|\bgithub_pat_[A-Za-z0-9_]{40,}/, 'GitHub token'],
  [/\bsk-(?:ant-|proj-)?[A-Za-z0-9_-]{24,}/, 'API secret key'],
  [/\bAKIA[0-9A-Z]{16}\b/, 'AWS access key'],
  [/\bxox[abprs]-[A-Za-z0-9-]{10,}/, 'Slack token'],
  [/\bAIza[0-9A-Za-z_-]{35}\b/, 'Google API key'],
];
const PATH_PATTERNS: Array<[RegExp, string]> = [
  [/\/Users\/[A-Za-z0-9._-]+\//, 'local macOS path'],
  [/\/home\/(?!runner\/)[A-Za-z0-9._-]+\//, 'local Linux path'],
  [/[A-Z]:\\Users\\/, 'local Windows path'],
];
const TEXT = /\.(astro|ts|mts|js|mjs|cjs|json|md|mdx|ya?ml|html|css|txt|xml|svg|bib|webmanifest|toml)$|(^|\/)\.[a-z]+rc$|(^|\/)\.gitignore$/i;

function scanText(label: string, file: string, text: string) {
  for (const [re, what] of SECRET_PATTERNS) if (re.test(text)) errors.push(`${label}: ${file} contains what looks like a ${what}.`);
  for (const [re, what] of PATH_PATTERNS) if (re.test(text)) errors.push(`${label}: ${file} contains a ${what}.`);
  if (home.length > 4 && text.includes(home)) errors.push(`${label}: ${file} contains your home directory path.`);
  if (vault && vault.length > 4 && text.includes(vault)) errors.push(`${label}: ${file} contains the Obsidian vault path.`);
}

for (const file of committable) {
  if (file === SELF || !TEXT.test(file) || file === 'package-lock.json') continue;
  scanText('repo', file, readFileSync(join(repo, file), 'utf8'));
}
// Lock file: secrets only (it legitimately contains many URLs).
if (committable.includes('package-lock.json')) {
  const lock = readFileSync(join(repo, 'package-lock.json'), 'utf8');
  for (const [re, what] of SECRET_PATTERNS) if (re.test(lock)) errors.push(`repo: package-lock.json contains what looks like a ${what}.`);
}
for (const file of committable) {
  const size = statSync(join(repo, file)).size;
  if (size > 5 * 1024 * 1024) warnings.push(`repo: ${file} is ${(size / 1048576).toFixed(1)} MB — is it meant to be public?`);
}

// ── The build ────────────────────────────────────────────────────────────────
const profileText = existsSync(join(repo, 'src/content/profile.yaml'))
  ? readFileSync(join(repo, 'src/content/profile.yaml'), 'utf8')
  : '';
const profile = (parseYaml(profileText) ?? {}) as { links?: { email?: string } };
const allowedEmails = new Set([profile.links?.email?.toLowerCase()].filter(Boolean));

/** Titles of draft entries: they must not appear anywhere in the build. */
const drafts: string[] = [];
for (const dir of ['publications', 'research', 'projects', 'articles']) {
  for (const file of walk(join(repo, 'src/content', dir))) {
    if (!file.endsWith('.md') || basename(file).startsWith('_')) continue;
    const fm = /^---\n([\s\S]*?)\n---/.exec(readFileSync(file, 'utf8'));
    const data = fm ? (parseYaml(fm[1]) as { draft?: boolean; title?: string }) : null;
    if (data?.draft && data.title) drafts.push(data.title);
  }
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const htmlEscape = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
for (const path of built) {
  const file = relative(dist, path);
  if (!TEXT.test(file)) continue;
  const text = readFileSync(path, 'utf8');
  scanText('build', file, text);
  if (/^\s*site-publish\s*:/m.test(text) || /"site-publish"/.test(text)) errors.push(`build: ${file} contains raw note front matter (site-publish).`);
  if (/"source"\s*:\s*"illustrative"/.test(text) || /ILLUSTRATIVE/.test(text)) errors.push(`build: ${file} contains illustrative placeholder data.`);
  if (/\[\[[^\]\n]{1,120}\]\]/.test(text) && file.endsWith('.html')) warnings.push(`build: ${file} contains [[wikilink]] syntax — check nothing raw leaked.`);
  for (const m of text.matchAll(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g)) {
    const email = m[0].toLowerCase();
    if (/\.(png|jpe?g|webp|avif|svg|woff2?|js|css)$/.test(email)) continue; // asset names like icon@2x.png
    if (!allowedEmails.has(email)) errors.push(`build: ${file} contains an e-mail address not in profile.yaml: ${m[0]}`);
  }
  for (const title of drafts) {
    if (new RegExp(escapeRe(htmlEscape(title)) + '|' + escapeRe(title)).test(text)) errors.push(`build: ${file} contains the draft "${title}".`);
  }
}

// ── public-graph.json: approved fields only ──────────────────────────────────
const graphFile = join(repo, 'src/data/graph/public-graph.json');
if (existsSync(graphFile)) {
  const NODE_FIELDS = new Set(['id', 'label', 'kind', 'summary', 'url', 'tags', 'status', 'categories', 'sections', 'community', 'weight', 'prominence', 'position', 'visibility', 'source']);
  const EDGE_FIELDS = new Set(['source', 'target', 'relation', 'strength', 'label']);
  const data = JSON.parse(readFileSync(graphFile, 'utf8'));
  for (const node of data.nodes ?? []) {
    for (const key of Object.keys(node)) if (!NODE_FIELDS.has(key)) errors.push(`public-graph.json: node ${node.id} has unapproved field "${key}".`);
    if (node.visibility !== 'public') errors.push(`public-graph.json: node ${node.id} is not marked public.`);
    if (node.source === 'illustrative') errors.push(`public-graph.json: node ${node.id} is illustrative.`);
    if (/\.md\b|[\\/]/.test(String(node.label))) warnings.push(`public-graph.json: node ${node.id} label looks like a file path.`);
  }
  for (const edge of data.edges ?? []) {
    for (const key of Object.keys(edge)) if (!EDGE_FIELDS.has(key)) errors.push(`public-graph.json: edge ${edge.source}→${edge.target} has unapproved field "${key}".`);
  }
}

// ── Report ───────────────────────────────────────────────────────────────────
console.log(`check-privacy: ${committable.length} committable file(s), ${built.length} built file(s) scanned.`);
for (const w of warnings) console.warn(`  ! ${w}`);
if (errors.length) {
  console.error(`\n${errors.length} problem(s):`);
  for (const e of [...new Set(errors)]) console.error(`  ✗ ${e}`);
  process.exit(1);
}
console.log('check-privacy: nothing private found.');
