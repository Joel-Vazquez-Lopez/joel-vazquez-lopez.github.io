/**
 * Read-only vault inventory: AGGREGATE statistics only.
 *
 * Prints counts and distributions. Never prints note titles, paths, folder
 * names, tag names, frontmatter keys/values or content. Writes nothing.
 *
 *   npm run obsidian:inventory -- --vault ~/path/to/vault [--json] [--exclude Folder]
 */
import { distribution, gini } from './lib/analysis.ts';
import { analyse, loadVault, parseCommonArgs, run, vaultEdges } from './lib/cli.ts';
import { APPROVAL_KEYS, isApproved } from './lib/public.ts';

const USAGE = `Usage: npm run obsidian:inventory -- --vault <path> [--json] [--exclude <vault-relative folder> ...]

Reports aggregate statistics about an Obsidian vault without revealing any
note titles, paths, tags or content. Read-only.`;

export async function inventory(vault: string, exclude: string[]) {
  const graph = await loadVault(vault, exclude);
  const n = graph.notes.length;
  const a = analyse(n, vaultEdges(graph));

  const depth = graph.folders.map((f) => f.split('/').length);
  const nonTrivialCommunities = a.communitySizes.filter((s) => s > 1);
  const isolated = a.degree.filter((d) => d === 0).length;
  const sortedRank = Array.from(a.pagerank).sort((x, y) => y - x);
  const top = Math.max(1, Math.round(n * 0.1));
  const approved = graph.notes.filter((note) => isApproved(note.frontmatter) === true).length;
  const usesApprovalKeys = graph.notes.filter((note) =>
    Object.keys(note.frontmatter).some((k) => APPROVAL_KEYS.has(k)),
  ).length;

  const round = (x: number, d = 2) => Math.round(x * 10 ** d) / 10 ** d;
  return {
    notes: n,
    folders: { count: graph.folders.length, maxDepth: depth.length ? Math.max(...depth) : 0 },
    attachments: graph.attachmentCount,
    words: { total: graph.notes.reduce((s, x) => s + x.wordCount, 0), ...mapRound(distribution(graph.notes.map((x) => x.wordCount))) },
    links: {
      occurrences: graph.stats.linkOccurrences,
      resolvedToNotes: graph.stats.resolvedLinkOccurrences,
      unresolved: graph.stats.unresolvedLinkOccurrences,
      unresolvedDistinctTargets: graph.stats.unresolvedDistinctTargets,
      toAttachments: graph.stats.attachmentLinkOccurrences,
      external: graph.stats.externalLinkOccurrences,
      embeds: graph.stats.embedOccurrences,
      resolvedViaAlias: graph.stats.aliasResolvedOccurrences,
      ambiguousNameResolutions: graph.stats.ambiguousResolutions,
    },
    graph: {
      edges: graph.edges.length,
      reciprocalPairs: countReciprocal(graph.edges),
      density: n > 1 ? round(graph.edges.length / (n * (n - 1)), 5) : 0,
      degree: mapRound(distribution(a.degree)),
      inDegree: mapRound(distribution(a.inDegree)),
      outDegree: mapRound(distribution(a.outDegree)),
      isolatedNotes: isolated,
      orphansWithoutBacklinks: a.inDegree.filter((d) => d === 0).length,
    },
    components: {
      count: a.componentSizes.length,
      largest: a.componentSizes[0] ?? 0,
      largestShare: n ? round((a.componentSizes[0] ?? 0) / n, 3) : 0,
      sizesTop10: a.componentSizes.slice(0, 10),
    },
    communities: {
      method: 'louvain',
      count: a.communitySizes.length,
      nonTrivial: nonTrivialCommunities.length,
      modularity: round(a.modularity, 3),
      sizesTop10: a.communitySizes.slice(0, 10),
    },
    importance: {
      method: 'pagerank (d=0.85)',
      top10PercentShare: round(sortedRank.slice(0, top).reduce((s, v) => s + v, 0), 3),
      gini: round(gini(a.pagerank), 3),
    },
    metadata: {
      notesWithFrontmatter: graph.stats.notesWithFrontmatter,
      frontmatterParseErrors: graph.stats.frontmatterErrors,
      distinctFrontmatterKeys: graph.stats.distinctFrontmatterKeys,
      notesWithTags: graph.stats.notesWithTags,
      distinctTags: graph.stats.distinctTags,
      aliases: graph.stats.aliasCount,
      skippedSymlinks: graph.stats.skippedSymlinks,
    },
    obsidianGraphFidelity: {
      unresolvedTargets: graph.unresolved.length,
      unresolvedReferencedByTwoOrMoreNotes: graph.unresolved.filter((u) => u.sources.size >= 2).length,
      noteToUnresolvedEdges: graph.unresolved.reduce((sum, u) => sum + u.sources.size, 0),
      notesWithUnresolvedLinks: new Set(graph.unresolved.flatMap((u) => [...u.sources.keys()])).size,
      linkedAttachments: graph.linkedAttachments,
      distinctTags: graph.stats.distinctTags,
      nodesWithExistingFilesOnly: n,
      nodesIncludingUnresolved: n + graph.unresolved.length,
      nodesIncludingUnresolvedAndAttachments: n + graph.unresolved.length + graph.linkedAttachments,
    },
    publication: {
      notesUsingApprovalKeys: usesApprovalKeys,
      notesApprovedViaFrontmatter: approved,
    },
  };

  function mapRound<T extends Record<string, number>>(obj: T): T {
    return Object.fromEntries(Object.entries(obj).map(([k, v]) => [k, round(v)])) as T;
  }
}

function countReciprocal(edges: Array<{ source: number; target: number }>) {
  const set = new Set(edges.map((e) => `${e.source}>${e.target}`));
  return edges.filter((e) => e.source < e.target && set.has(`${e.target}>${e.source}`)).length;
}

function print(report: Awaited<ReturnType<typeof inventory>>) {
  const fmt = (v: unknown) => (typeof v === 'number' ? v.toLocaleString('en-GB') : Array.isArray(v) ? v.join(', ') : String(v));
  const lines: string[] = ['Obsidian vault inventory — aggregate only (no titles, paths, tags or content)', ''];
  const section = (title: string, obj: Record<string, unknown>, indent = '  ') => {
    lines.push(title);
    for (const [k, v] of Object.entries(obj)) {
      if (v && typeof v === 'object' && !Array.isArray(v)) {
        section(`${indent}${k}`, v as Record<string, unknown>, `${indent}  `);
        continue;
      }
      const label = k.replace(/([A-Z])/g, ' $1').toLowerCase();
      lines.push(`${indent}${label.padEnd(34 - indent.length, '.')} ${fmt(v)}`);
    }
  };
  const { notes, attachments, ...rest } = report;
  section('Overview', { notes, attachments });
  for (const [k, v] of Object.entries(rest)) section(`\n${k[0]!.toUpperCase()}${k.slice(1)}`, v as Record<string, unknown>);
  console.log(lines.join('\n'));
}

if (import.meta.main) {
  run(async () => {
    const { vault, exclude, values } = parseCommonArgs({ json: { type: 'boolean' } });
    const report = await inventory(vault, exclude);
    if (values.json) console.log(JSON.stringify(report, null, 2));
    else print(report);
  }, USAGE);
}
