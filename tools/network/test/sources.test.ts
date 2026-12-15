/**
 * Public knowledge layer: candidates, decisions, deduplication, stable layout
 * and the release leak check. Synthetic data only (plus one test that uses the
 * repository's own decisions to plant a leak in a temporary dist/).
 */
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { candidateGroups, identityUrls, mergeLayer, type CollectedFile, type KnowledgeFile } from '../../../src/lib/graph/sources.ts';
import type { GraphEdge, GraphNode } from '../../../src/lib/graph/types.ts';
import { computeLayout, stableCommunities } from '../layout.ts';
import { checkNetwork } from '../../release/check-network.ts';

const node = (id: string, label: string, extra: Partial<GraphNode> = {}): GraphNode => ({ id, label, kind: 'concept', visibility: 'public', source: 'manual', ...extra });

const collected: CollectedFile = {
  collected: '2026-01-01',
  owner: { github: 'someone', huggingface: 'someone' },
  github: [
    { name: 'someone', url: 'https://github.com/someone/someone' }, // profile repo: never a candidate
    { name: 'tool', url: 'https://github.com/someone/tool', description: 'A tool.' },
    { name: 'secret-ish', url: 'https://github.com/someone/secret-ish', description: 'Pending.' },
    { name: 'umbrella', url: 'https://github.com/someone/umbrella' },
  ],
  huggingface: { datasets: [{ id: 'someone/data', url: 'https://huggingface.co/datasets/someone/data', title: 'Data' }], spaces: [{ id: 'someone/tool-demo', url: 'https://huggingface.co/spaces/someone/tool-demo' }], models: [] },
  youtube: { videos: [] },
};

const knowledge: KnowledgeFile = {
  groups: [
    {
      id: 'g',
      title: 'G',
      description: '',
      basis: [],
      nodes: [
        { id: 'concept-retrieval', label: 'Retrieval', kind: 'concept' },
        { id: 'programme', label: 'Programme', kind: 'project', links: [{ type: 'github', url: 'https://github.com/someone/umbrella' }], sameAs: ['repo-umbrella'] },
        { id: 'concept-hidden', label: 'Hidden', kind: 'concept' },
      ],
      edges: [
        { source: 'software-tool', target: 'concept-retrieval', relation: 'explores' },
        { source: 'software-tool', target: 'concept-hidden', relation: 'explores' },
        { source: 'concept-retrieval', target: 'repo-secret-ish', relation: 'related-to' },
      ],
    },
    { id: 'descriptions', title: 'D', description: '', basis: [], enrichOnly: true, nodes: [{ id: 'topic-retrieval', label: 'x', kind: 'concept', summary: 'Defined.' }, { id: 'topic-gone', label: 'gone', kind: 'concept', summary: 'Orphan.' }], edges: [] },
  ],
};

// Base graph = site content: a project linking its repository, demo and dataset, two
// research lines sharing one umbrella repository, and a topic.
const base = {
  nodes: [
    node('software-tool', 'Tool', { kind: 'repository', links: [{ type: 'github', url: 'https://github.com/someone/tool/' }, { type: 'demo', url: 'https://huggingface.co/spaces/someone/tool-demo' }, { type: 'dataset', url: 'https://huggingface.co/datasets/someone/data' }] }),
    node('research-a', 'A', { kind: 'project', links: [{ type: 'github', url: 'https://github.com/someone/umbrella' }] }),
    node('research-b', 'B', { kind: 'project', links: [{ type: 'github', url: 'https://github.com/someone/umbrella' }] }),
    node('topic-retrieval', 'Retrieval'),
  ],
  edges: [] as GraphEdge[],
};

const groups = candidateGroups(collected, knowledge);
const all = groups.flatMap((g) => g.nodes.map((n) => n.id));
const include = (ids: string[]) => ({ decisions: Object.fromEntries(ids.map((id) => [id, 'include' as const])) });

test('collected candidates skip the profile repository; ids are stable and prefixed', () => {
  assert.ok(all.includes('repo-tool') && all.includes('dataset-data') && all.includes('space-tool-demo'));
  assert.ok(!all.includes('repo-someone'));
});

test('nothing is published without an include decision', () => {
  const r = mergeLayer(base, groups, undefined);
  assert.equal(r.nodes.length, base.nodes.length);
  assert.equal(r.edges.length, 0);
});

test('pending candidates never appear, not even through edges or merges', () => {
  const r = mergeLayer(base, groups, include(all.filter((id) => id !== 'repo-secret-ish' && id !== 'concept-hidden')));
  const ids = new Set(r.nodes.map((n) => n.id));
  assert.ok(!ids.has('repo-secret-ish') && !ids.has('concept-hidden'));
  assert.ok(!r.edges.some((e) => e.target === 'repo-secret-ish' || e.target === 'concept-hidden'));
  assert.ok(!JSON.stringify(r).includes('secret-ish'));
});

test('deduplication: repository and Space merge into the project; label match merges concepts; dataset stays separate and is linked', () => {
  const r = mergeLayer(base, groups, include(all));
  const ids = new Set(r.nodes.map((n) => n.id));
  assert.ok(!ids.has('repo-tool') && !ids.has('space-tool-demo'), 'repository and demo merged into the project');
  assert.ok(!ids.has('concept-retrieval'), 'same label as the existing topic: merged');
  assert.ok(r.edges.some((e) => e.source === 'software-tool' && e.target === 'topic-retrieval'), 'edge rewritten onto the surviving node');
  assert.ok(ids.has('dataset-data'));
  assert.ok(r.edges.some((e) => e.source === 'software-tool' && e.target === 'dataset-data' && e.label === 'uses dataset'));
});

test('a URL shared by two nodes is not used to merge; sameAs merges explicitly', () => {
  const r = mergeLayer(base, groups, include(all));
  const ids = new Set(r.nodes.map((n) => n.id));
  assert.ok(ids.has('programme'), 'the programme was not swallowed by a research line');
  assert.ok(!ids.has('repo-umbrella'), 'the umbrella repository merged into the programme via sameAs');
  assert.equal(r.nodes.find((n) => n.id === 'research-a')!.label, 'A');
});

test('enrich-only groups fill descriptions but never add nodes', () => {
  const r = mergeLayer(base, groups, include(all));
  assert.equal(r.nodes.find((n) => n.id === 'topic-retrieval')!.summary, 'Defined.');
  assert.ok(!r.nodes.some((n) => n.id === 'topic-gone'));
});

test('identity URLs exclude references (a project does not *become* its dataset)', () => {
  const urls = identityUrls(base.nodes[0]!);
  assert.ok(urls.includes('github.com/someone/tool'));
  assert.ok(!urls.some((u) => u.includes('datasets/someone/data')));
});

test('layout: positions are deterministic and kept when nothing changes; new nodes join without moving others', () => {
  const nodes = Array.from({ length: 12 }, (_, i) => node(`n${i}`, `N${i}`));
  const edges: GraphEdge[] = nodes.slice(1).map((n, i) => ({ source: `n${i}`, target: n.id, relation: 'related-to' }));
  const g = { meta: { schema: 1 as const, title: '', description: '', illustrative: false, updated: '' }, nodes, edges };
  const first = computeLayout(g);
  assert.deepEqual(computeLayout(g), first, 'deterministic');
  assert.deepEqual(computeLayout(g, first), first, 'unchanged input keeps positions exactly');
  const grown = { ...g, nodes: [...nodes, node('n12', 'N12')], edges: [...edges, { source: 'n3', target: 'n12', relation: 'related-to' as const }] };
  const next = computeLayout(grown, first);
  const moved = nodes.map((n) => Math.hypot(next.nodes[n.id]!.position[0] - first.nodes[n.id]!.position[0], next.nodes[n.id]!.position[1] - first.nodes[n.id]!.position[1]));
  const span = Math.max(...Object.values(first.nodes).map((v) => Math.hypot(...v.position)));
  assert.ok(Math.max(...moved) < span * 0.25, 'existing nodes stay close to their stored positions');
});

test('community numbers follow the previous run where they overlap', () => {
  const ids = ['a', 'b', 'c', 'd'];
  const previous = new Map([['a', 3], ['b', 3], ['c', 7], ['d', 7]]);
  assert.deepEqual(stableCommunities(ids, [0, 0, 1, 1], previous), [3, 3, 7, 7]);
  assert.deepEqual(stableCommunities(['a', 'b', 'x'], [1, 1, 0], previous), [3, 3, 0]);
});

test('release check: a pending candidate planted in dist/ fails the release', () => {
  const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../../..');
  const decisions = JSON.parse(readFileSync(path.join(root, 'src/data/graph/sources/decisions.json'), 'utf8')).decisions as Record<string, string>;
  const real = candidateGroups(
    JSON.parse(readFileSync(path.join(root, 'src/data/graph/sources/collected.json'), 'utf8')),
    JSON.parse(readFileSync(path.join(root, 'src/data/graph/sources/knowledge.json'), 'utf8')),
  ).flatMap((g) => g.nodes);
  const pending = real.find((n) => decisions[n.id] !== 'include' && identityUrls(n).length > 0);
  if (!pending) return; // everything is decided: nothing to plant
  const dist = mkdtempSync(path.join(tmpdir(), 'network-dist-'));
  try {
    mkdirSync(path.join(dist, 'x'));
    writeFileSync(path.join(dist, 'x/index.html'), '<p>clean</p>');
    assert.equal(checkNetwork(dist).problems.length, 0);
    writeFileSync(path.join(dist, 'x/index.html'), `<a href="https://${identityUrls(pending)[0]}">leak</a>`);
    assert.ok(checkNetwork(dist).problems.some((p) => p.includes(pending.id)));
  } finally {
    rmSync(dist, { recursive: true, force: true });
  }
});

test('nodes curated in the same group never merge by a shared URL', () => {
  const knowledge: KnowledgeFile = {
    groups: [
      {
        id: 'course',
        title: 'Course',
        description: '',
        basis: ['test'],
        nodes: [
          { id: 'resource-course', label: 'Course', kind: 'note', links: [{ type: 'demo', url: 'https://example.org/playground/' }] },
          { id: 'lesson-one', label: 'Lesson one', kind: 'note', links: [{ type: 'demo', url: 'https://example.org/playground/' }] },
        ],
        edges: [{ source: 'resource-course', target: 'lesson-one', relation: 'related-to' }],
      },
    ],
  };
  const groups = candidateGroups(undefined, knowledge);
  const r = mergeLayer({ nodes: [], edges: [] }, groups, { decisions: { 'resource-course': 'include', 'lesson-one': 'include' } });
  assert.deepEqual(r.nodes.map((n) => n.id).sort(), ['lesson-one', 'resource-course']);
  assert.equal(r.edges.length, 1);
});
