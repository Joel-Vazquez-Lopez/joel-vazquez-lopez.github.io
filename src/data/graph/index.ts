/**
 * Single entry point for the site's graph data.
 *
 * The public graph is composed of:
 *   1. `public-graph.json` — written by `npm run obsidian:export` from
 *      explicitly approved notes only (plus curated.json). Reviewed and
 *      committed by hand. Contains no private paths, filenames or content.
 *   2. The site's own published content: every publication, research line and
 *      software project (src/content) becomes a node, linked to its topics and
 *      to the nodes it names in `related`. An entry whose `graphNode` already
 *      exists in the export is linked to that node instead of duplicated.
 *
 * If that yields too little to be a meaningful network, the graph is not
 * shown in production (`graphAvailable` is false: no nav item, no homepage
 * section, no /graph page). Only the dev server falls back to the clearly
 * labelled placeholder data in `illustrative.ts`, so the design can be worked on.
 *
 * The site build never reads the Obsidian vault.
 */
import { STATUS, entryHref, getEntries, getProfile, hasPage, primaryUrl, slugify, type Entry } from '../../lib/content';
import { prepareGraph } from '../../lib/graph/prepare';
import { candidateGroups, mergeLayer, type CollectedFile, type DecisionsFile, type KnowledgeFile } from '../../lib/graph/sources';
import type { CategoryDef, GraphDataset, GraphEdge, GraphNode, NodeKind, NodeLink, NodeStatus, SectionKey } from '../../lib/graph/types';
import categoriesFile from './categories.json';
import { illustrativeGraph } from './illustrative';

const optional = <T>(files: Record<string, T>) => Object.values(files)[0];
const exported = optional(import.meta.glob<GraphDataset>('./public-graph.json', { eager: true, import: 'default' }));
const collected = optional(import.meta.glob<CollectedFile>('./sources/collected.json', { eager: true, import: 'default' }));
const knowledge = optional(import.meta.glob<KnowledgeFile>('./sources/knowledge.json', { eager: true, import: 'default' }));
const decisions = optional(import.meta.glob<DecisionsFile>('./sources/decisions.json', { eager: true, import: 'default' }));
/** Stored layout of the whole public network (`npm run network:layout`): stable positions, communities, hub weights. */
interface LayoutFile {
  nodes: Record<string, { position: [number, number]; community?: number; weight?: number }>;
}
const layout = optional(import.meta.glob<LayoutFile>('./layout.json', { eager: true, import: 'default' }));

const defaultCategories = categoriesFile.categories as Record<string, CategoryDef>;

/** Below this, the network is not worth showing as a feature. */
const MIN_NODES = 4;
const MIN_EDGES = 3;

const ENTRY_NODE: Record<Entry['collection'], { prefix: string; kind: NodeKind; sections: SectionKey[] }> = {
  publications: { prefix: 'publication', kind: 'publication', sections: ['publications', 'research'] },
  research: { prefix: 'research', kind: 'project', sections: ['research'] },
  projects: { prefix: 'software', kind: 'repository', sections: ['projects'] },
  articles: { prefix: 'article', kind: 'note', sections: ['knowledge'] },
};

const STATUS_MAP: Record<string, NodeStatus | undefined> = {
  ongoing: 'active',
  active: 'active',
  maintained: 'active',
  prototype: 'complete',
  coursework: 'complete',
  planned: 'planned',
  complete: 'complete',
  archived: 'complete',
};

/** Node id of a content entry (shared with pages that link to /graph#id). */
export const entryNodeId = (entry: Entry) =>
  entry.data.graphNode ?? `${ENTRY_NODE[entry.collection].prefix}-${slugify(entry.id)}`;

/** Ids of nodes derived from site content or the public layer (not from the approved Obsidian export). */
const derivedIds = new Set<string>();

const LISTING_LABEL: Record<Entry['collection'], string> = {
  publications: 'On the Publications page',
  research: 'On the Research page',
  projects: 'On the Projects page',
  articles: 'On the Articles page',
};

/** Typed resource links of a content entry, internal page first. */
function entryResourceLinks(entry: Entry): NodeLink[] {
  const l = entry.data.links;
  const out: NodeLink[] = [];
  if (hasPage(entry)) out.push({ type: 'page', url: entryHref(entry), label: 'Read more on this site' });
  else out.push({ type: 'page', url: `/${entry.collection}/#entry-${entry.id}`, label: LISTING_LABEL[entry.collection] });
  if (l.paper) out.push({ type: 'paper', url: l.paper });
  if (l.pdf) out.push({ type: 'pdf', url: l.pdf });
  if (l.repository) out.push({ type: /^https:\/\/github\.com\//.test(l.repository) ? 'github' : 'code', url: l.repository });
  if (l.source) out.push({ type: 'code', url: l.source, label: 'Source' });
  if (l.demo) out.push({ type: 'demo', url: l.demo });
  if (l.slides) out.push({ type: 'slides', url: l.slides });
  if (l.video) out.push({ type: /youtube\.com|youtu\.be/.test(l.video) ? 'youtube' : 'video', url: l.video });
  for (const o of l.other ?? []) {
    const type = /dataset/i.test(o.label) ? 'dataset' : /^doi$/i.test(o.label) ? 'doi' : /notebook/i.test(o.label) ? 'notebook' : /doc/i.test(o.label) ? 'documentation' : 'website';
    out.push({ type, url: o.url, label: o.label });
  }
  return out;
}

async function compose(): Promise<GraphDataset> {
  const nodes: GraphNode[] = (exported?.nodes ?? []).map((n) => ({ ...n }));
  const edges: GraphEdge[] = [...(exported?.edges ?? [])];
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const byLabel = new Map(nodes.map((n) => [n.label.toLowerCase(), n.id]));
  const profile = await getProfile();
  const interests = new Set(profile.interests.map((i) => i.toLowerCase()));

  const entries: Entry[] = [
    ...(await getEntries('publications')),
    ...(await getEntries('research')),
    ...(await getEntries('projects')),
    ...(await getEntries('articles')),
  ];

  for (const entry of entries) {
    const spec = ENTRY_NODE[entry.collection];
    const id = entryNodeId(entry);
    const url = primaryUrl(entry);
    const existing = byId.get(id);
    if (existing) {
      if (!existing.url && url) existing.url = url;
      existing.links = [...(existing.links ?? []), ...entryResourceLinks(entry)];
    } else {
      const node: GraphNode = {
        id,
        label: entry.data.title,
        kind: spec.kind,
        sections: spec.sections,
        visibility: 'public',
        source: 'manual',
      };
      if (entry.data.summary) node.summary = entry.data.summary;
      if (url) node.url = url;
      node.links = entryResourceLinks(entry);
      const status = STATUS_MAP[entry.data.status ?? ''];
      if (status) node.status = status;
      const statusLabel = entry.data.status ? STATUS[entry.data.status]?.label : undefined;
      if (statusLabel) node.statusLabel = statusLabel;
      if (entry.data.featured) node.prominence = 2;
      nodes.push(node);
      byId.set(id, node);
      byLabel.set(node.label.toLowerCase(), id);
      derivedIds.add(id);
    }

    for (const topic of entry.data.topics) {
      let topicId = byLabel.get(topic.toLowerCase());
      if (!topicId) {
        topicId = `topic-${slugify(topic)}`;
        if (!byId.has(topicId)) {
          const node: GraphNode = {
            id: topicId,
            label: topic,
            kind: 'concept',
            sections: ['research'],
            visibility: 'public',
            source: 'manual',
          };
          if (interests.has(topic.toLowerCase())) node.prominence = 2;
          nodes.push(node);
          byId.set(topicId, node);
          derivedIds.add(topicId);
        }
        byLabel.set(topic.toLowerCase(), topicId);
      }
      edges.push({ source: id, target: topicId, relation: 'explores' });
    }
    for (const target of entry.data.related) edges.push({ source: id, target, relation: 'related-to' });
  }

  // Public knowledge layer: only candidates included in sources/decisions.json.
  const merged = mergeLayer({ nodes, edges }, candidateGroups(collected, knowledge), decisions);
  merged.added.forEach((id) => derivedIds.add(id));
  nodes.splice(0, nodes.length, ...merged.nodes);
  edges.splice(0, edges.length, ...merged.edges);

  // Stored layout: stable positions, communities and topology weights for the whole network.
  for (const node of nodes) {
    const stored = layout?.nodes[node.id];
    if (!stored) continue;
    node.position = stored.position;
    if (typeof stored.community === 'number') node.community = stored.community;
    if (typeof stored.weight === 'number') node.weight = stored.weight;
  }

  // Size nodes nothing weighed yet, by their number of connections.
  const degree = new Map<string, number>();
  for (const { source, target } of edges) {
    degree.set(source, (degree.get(source) ?? 0) + 1);
    degree.set(target, (degree.get(target) ?? 0) + 1);
  }
  for (const node of nodes) {
    if (typeof node.weight !== 'number') node.weight = Math.min(5, 1 + Math.round(Math.log2(1 + (degree.get(node.id) ?? 0))));
  }

  return {
    meta: exported?.meta ?? {
      schema: 1,
      title: 'Knowledge network',
      description: 'Publications, research, projects, teaching, concepts and approved notes, connected by their real relationships.',
      illustrative: false,
      updated: new Date().toISOString().slice(0, 10),
      generator: 'manual',
    },
    nodes,
    edges,
  };
}

const composed = prepareGraph(await compose(), defaultCategories);
const meaningful = composed.nodes.length >= MIN_NODES && composed.edges.length >= MIN_EDGES;

export const graph: GraphDataset =
  meaningful || !import.meta.env.DEV ? composed : prepareGraph(illustrativeGraph, defaultCategories);
export const isIllustrative = graph.meta.illustrative;
/** Whether the knowledge network is shown at all (nav item, homepage section, /graph). */
export const graphAvailable = meaningful || (import.meta.env.DEV && isIllustrative);
/** Whether an approved Obsidian/curated export is part of the graph. */
export const hasExport = Boolean(exported);

/**
 * Graph nodes of a section that come from the approved export rather than from
 * site content — e.g. approved notes listed on the Research page.
 */
export const networkNodes = (section: SectionKey) =>
  isIllustrative ? [] : graph.nodes.filter((n) => n.sections?.includes(section) && !derivedIds.has(n.id));
