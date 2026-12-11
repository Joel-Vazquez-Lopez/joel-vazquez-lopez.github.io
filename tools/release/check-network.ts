/**
 * Release check for the public knowledge network (run after `astro build`).
 *
 * Fails when a candidate that is not included in
 * src/data/graph/sources/decisions.json (pending or excluded) appears anywhere
 * in dist/, by its id or by one of its identity URLs (repository, dataset,
 * demo…). Warns, without failing, when published nodes have no stored layout
 * position (run `npm run network:layout`) or decisions refer to candidates that
 * no longer exist.
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { candidateGroups, identityUrls, type CollectedFile, type DecisionsFile, type KnowledgeFile } from '../../src/lib/graph/sources.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const DIST = path.join(ROOT, 'dist');
const SOURCES = path.join(ROOT, 'src/data/graph/sources');
const readJson = <T>(file: string): T | undefined => (existsSync(file) ? (JSON.parse(readFileSync(file, 'utf8')) as T) : undefined);

const files = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    return statSync(full).isDirectory() ? files(full) : /\.(html|json|xml|txt|js|css)$/.test(name) ? [full] : [];
  });

export function checkNetwork(dist = DIST) {
  const problems: string[] = [];
  const warnings: string[] = [];
  const groups = candidateGroups(readJson<CollectedFile>(path.join(SOURCES, 'collected.json')), readJson<KnowledgeFile>(path.join(SOURCES, 'knowledge.json')));
  const decisions = readJson<DecisionsFile>(path.join(SOURCES, 'decisions.json'))?.decisions ?? {};
  const candidates = groups.flatMap((g) => g.nodes);
  const ids = new Set(candidates.map((n) => n.id));
  for (const id of Object.keys(decisions)) if (!ids.has(id)) warnings.push(`decision for unknown candidate "${id}" (removed from its source?)`);

  if (!existsSync(dist)) return { problems: ['dist/ not found: run `astro build` first.'], warnings, scanned: 0 };
  const texts = files(dist).map((f) => ({ f: path.relative(dist, f), text: readFileSync(f, 'utf8').toLowerCase() }));
  const included = new Set(Object.entries(decisions).filter(([, d]) => d === 'include').map(([id]) => id));
  const includedUrls = new Set(candidates.filter((n) => included.has(n.id)).flatMap(identityUrls));

  for (const node of candidates) {
    if (included.has(node.id)) continue;
    const state = decisions[node.id] === 'exclude' ? 'excluded' : 'pending';
    // The id as a graph id (quoted in JSON or as a #fragment); URLs as written in links.
    const needles = [`"${node.id}"`, `#${node.id}"`, ...identityUrls(node).filter((u) => !includedUrls.has(u))];
    for (const needle of needles) {
      const hit = texts.find((t) => t.text.includes(needle.toLowerCase()));
      if (hit) problems.push(`${state} candidate "${node.id}" appears in dist/${hit.f} (${needle})`);
    }
  }

  const page = path.join(dist, 'graph/index.html');
  if (existsSync(page)) {
    const match = /data-graph-json[^>]*>([\s\S]*?)<\/script>/.exec(readFileSync(page, 'utf8'));
    const graph = match ? (JSON.parse(match[1]!) as { nodes: Array<{ id: string; position?: unknown }> }) : { nodes: [] };
    const unplaced = graph.nodes.filter((n) => !n.position).map((n) => n.id);
    if (unplaced.length) warnings.push(`${unplaced.length} published node(s) without a stored position (run \`npm run network:layout\`): ${unplaced.slice(0, 8).join(', ')}${unplaced.length > 8 ? '…' : ''}`);
  }
  return { problems, warnings, scanned: texts.length };
}

if (import.meta.main) {
  const { problems, warnings, scanned } = checkNetwork();
  for (const w of warnings) console.log(`  warning: ${w}`);
  console.log(`check-network: ${scanned} built file(s) scanned for unpublished candidates.`);
  if (problems.length) {
    console.error(`\n${problems.length} problem(s):`);
    for (const p of problems) console.error(`  ✗ ${p}`);
    process.exit(1);
  }
  console.log('check-network: no pending or excluded candidate is published.');
}
