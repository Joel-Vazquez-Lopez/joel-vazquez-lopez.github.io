/**
 * Pipeline tests against a SYNTHETIC vault created in the OS temp directory.
 * No real vault is read. Run: npm test
 */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync, readFileSync, existsSync, statSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { connectedComponents, louvain, pagerank } from '../lib/analysis.ts';
import { REPO_ROOT, loadVault } from '../lib/cli.ts';
import { parseNote } from '../lib/parse.ts';
import { buildPublicGraph, type CategoriesFile, type CuratedFile } from '../lib/public.ts';
import { inventory } from '../inventory.ts';
import { normaliseManifest, type Manifest } from '../lib/manifest.ts';
import { buildReviewState } from '../review.ts';

const categories = JSON.parse(readFileSync(path.join(REPO_ROOT, 'src/data/graph/categories.json'), 'utf8')) as CategoriesFile;
const emptyCurated: CuratedFile = { nodes: [], edges: [] };

let vault = '';
const write = (rel: string, body: string) => {
  const abs = path.join(vault, rel);
  mkdirSync(path.dirname(abs), { recursive: true });
  writeFileSync(abs, body);
};

before(() => {
  vault = mkdtempSync(path.join(os.tmpdir(), 'synthetic-vault-'));
  mkdirSync(path.join(vault, '.obsidian'));
  write('.obsidian/app.json', '{}');
  write(
    'Concepts/Alpha.md',
    `---\nsite-publish: true\nsite-category: concept\nsite-description: An approved description.\naliases: [A1]\ntags: [topic/one]\nbuilds-on: "[[Beta]]"\nsite-links: [paper-x]\n---\n# Alpha\nSee [[Beta|the beta note]], [[Secret Diary]] and [[Gamma#Heading]].\n\n\`\`\`\n[[Inside Code]]\n\`\`\`\nInline #tag-two and \`[[NotALink]]\`. ![[image.png]] [ext](https://example.com)`,
  );
  write('Concepts/Beta.md', `---\nsite-publish: "yes"\nsite-title: Beta, publicly\n---\nBack to [[A1]] and [Gamma](../Methods/Gamma.md).`);
  write('Methods/Gamma.md', `---\nsite-publish: true\nsite-category: method\n---\nGamma links to [[Secret Diary]].`);
  write('Private/Secret Diary.md', `---\ntags: [private]\n---\nVery private [[Alpha]] [[Beta]] [[Gamma]] text.`);
  write('Private/Nested/Hidden Plan.md', `---\nsite-publish: false\n---\n[[Alpha]] [[Missing Note]]`);
  write('Other/Gamma.md', `Duplicate name in another folder.`);
  write('Lonely.md', `No links at all.`);
  write('image.png', 'not really an image');
});

after(() => rmSync(vault, { recursive: true, force: true }));

describe('parser', () => {
  it('extracts wikilinks, embeds, markdown links, tags and aliases; ignores code', () => {
    const p = parseNote(`---\naliases: X\ntags: "#a, b"\nrel: "[[P]]"\n---\n[[One|label]] ![[Two#h]] [t](Three%20Four.md) \`[[No]]\`\n~~~\n[[No2]]\n~~~\n#c #123 [x](https://e.com)`);
    assert.deepEqual(p.aliases, ['X']);
    assert.deepEqual(p.tags, ['a', 'b', 'c']);
    const targets = p.links.map((l) => `${l.target}:${l.embed ? 'e' : ''}${l.property ?? ''}`);
    assert.deepEqual(targets.sort(), ['One:', 'P:rel', 'Three Four.md:', 'Two:e'].sort());
    assert.equal(p.externalLinks, 1);
  });
});

describe('vault graph', () => {
  it('resolves names, aliases, relative paths and ambiguous names like Obsidian', async () => {
    const g = await loadVault(vault, []);
    const byTitle = (t: string, folder?: string) => g.notes.find((n) => n.title === t && (folder === undefined || n.folder === folder))!;
    const has = (a: string, b: string, af?: string, bf?: string) =>
      g.edges.some((e) => e.source === byTitle(a, af).index && e.target === byTitle(b, bf).index);
    assert.equal(g.notes.length, 7, '.obsidian is skipped; all notes found');
    assert.ok(has('Alpha', 'Beta'));
    assert.ok(has('Beta', 'Alpha'), 'alias A1 resolves to Alpha');
    assert.ok(has('Beta', 'Gamma', 'Concepts', 'Methods'), 'relative markdown link');
    assert.ok(has('Alpha', 'Gamma', 'Concepts', 'Other'), 'ambiguous name → shortest path');
    assert.equal(g.stats.attachmentLinkOccurrences, 1);
    assert.equal(g.stats.unresolvedLinkOccurrences, 1);
    assert.ok(!g.notes.some((n) => n.title === 'Inside Code'));
  });

  it('never writes into the vault', async () => {
    const before = execFileSync('find', [vault, '-type', 'f']).toString();
    await loadVault(vault, []);
    await inventory(vault, []);
    assert.equal(execFileSync('find', [vault, '-type', 'f']).toString(), before);
  });
});

describe('analysis', () => {
  it('finds components, communities and importance', () => {
    const e = (s: number, t: number) => ({ source: s, target: t, weight: 1 });
    // two triangles joined by one edge, plus an isolated node
    const edges = [e(0, 1), e(1, 2), e(2, 0), e(3, 4), e(4, 5), e(5, 3), e(2, 3)];
    assert.equal(connectedComponents(7, edges).sizes.length, 2);
    const { community, modularity } = louvain(7, edges);
    assert.equal(community[0], community[1]);
    assert.notEqual(community[0], community[4]);
    assert.ok(modularity > 0.3);
    const pr = pagerank(3, [e(0, 2), e(1, 2)]);
    assert.ok(pr[2]! > pr[0]!);
    assert.ok(Math.abs(pr.reduce((s, v) => s + v, 0) - 1) < 1e-9);
  });
});

describe('inventory', () => {
  it('reports aggregates without titles, paths, tags or folder names', async () => {
    const report = JSON.stringify(await inventory(vault, []));
    for (const secret of ['Secret', 'Diary', 'Alpha', 'Private', 'Concepts', 'topic', 'Hidden', vault]) {
      assert.ok(!report.includes(secret), `inventory leaked "${secret}"`);
    }
    assert.match(report, /"notes":7/);
  });
});

describe('public export', () => {
  it('exports only approved notes and edges between them', async () => {
    const g = await loadVault(vault, []);
    const curated: CuratedFile = { nodes: [{ id: 'paper-x', label: 'Paper X', category: 'publication' }], edges: [] };
    const { dataset, errors } = buildPublicGraph(g, { categories, curated, today: '2026-01-01' });
    assert.deepEqual(errors, []);
    assert.deepEqual(dataset.nodes.map((n) => n.id).sort(), ['alpha', 'beta-publicly', 'gamma', 'paper-x']);
    const json = JSON.stringify(dataset);
    for (const secret of ['Secret', 'Diary', 'Hidden', 'Private', 'Concepts/', '.md', 'topic', vault, 'Missing']) {
      assert.ok(!json.includes(secret), `public export leaked "${secret}"`);
    }
    const edge = (s: string, t: string, r: string) => dataset.edges.some((e) => e.source === s && e.target === t && e.relation === r);
    assert.ok(edge('alpha', 'beta-publicly', 'builds-on'), 'typed relation from frontmatter property');
    assert.ok(!dataset.edges.some((e) => e.relation === 'related-to' && [e.source, e.target].sort().join() === 'alpha,beta-publicly'));
    assert.ok(edge('alpha', 'paper-x', 'related-to'), 'site-links to curated node');
    // Gamma and Alpha are both linked to the private diary, but no edge may be inferred through it
    assert.ok(!dataset.edges.some((e) => [e.source, e.target].includes('gamma') && [e.source, e.target].includes('beta-publicly') && e.relation !== 'related-to'));
    const alpha = dataset.nodes.find((n) => n.id === 'alpha')!;
    assert.equal(alpha.summary, 'An approved description.');
    assert.equal(alpha.tags, undefined, 'vault tags are never exported');
    assert.deepEqual(Object.keys(alpha).sort(), ['categories', 'community', 'id', 'kind', 'label', 'position', 'source', 'summary', 'visibility', 'weight']);
  });

  it('honours the allowlist but site-publish: false always wins', async () => {
    const g = await loadVault(vault, []);
    const allowlist = new Set(['lonely.md', 'private/nested/hidden plan.md']);
    const { dataset } = buildPublicGraph(g, { categories, curated: emptyCurated, allowlist });
    const ids = dataset.nodes.map((n) => n.id);
    assert.ok(ids.includes('lonely'));
    assert.ok(!ids.includes('hidden-plan'));
  });

  it('fails on duplicate public ids and unknown categories', async () => {
    const g = await loadVault(vault, []);
    const curated: CuratedFile = { nodes: [{ id: 'alpha', label: 'Dup' }, { id: 'z', label: 'Z', category: 'nope' }], edges: [] };
    const { errors } = buildPublicGraph(g, { categories, curated });
    assert.equal(errors.length, 2);
  });
});

describe('unresolved link targets (Obsidian "ghost" nodes)', () => {
  it('are kept in the private model with their referencing notes', async () => {
    const g = await loadVault(vault, []);
    const missing = g.unresolved.find((u) => u.label === 'Missing Note');
    assert.ok(missing, 'unresolved target recorded');
    const sources = [...missing!.sources.keys()].map((i) => g.notes[i]!.title);
    assert.deepEqual(sources, ['Hidden Plan']);
    assert.equal(g.unresolved.length, g.stats.unresolvedDistinctTargets);
    assert.equal(g.linkedAttachments, 1);
  });

  it('are reported to the inventory only as aggregate counts', async () => {
    const report = JSON.stringify(await inventory(vault, []));
    assert.ok(!report.includes('Missing'), 'no unresolved target names in the inventory');
    assert.match(report, /"nodesIncludingUnresolved":8/);
  });

  it('are never exported, even when a public note links to one', async () => {
    const v = mkdtempSync(path.join(os.tmpdir(), 'synthetic-vault-'));
    try {
      writeFileSync(path.join(v, 'Pub.md'), '---\nsite-publish: true\n---\nSee [[Unwritten Idea]].');
      const { dataset } = buildPublicGraph(await loadVault(v, []), { categories, curated: emptyCurated });
      assert.deepEqual(dataset.nodes.map((n) => n.id), ['pub']);
      assert.equal(dataset.edges.length, 0);
      assert.ok(!JSON.stringify(dataset).includes('Unwritten'));
    } finally {
      rmSync(v, { recursive: true, force: true });
    }
  });
});

describe('categories and sections', () => {
  it('supports several categories and explicit sections per node', async () => {
    const v = mkdtempSync(path.join(os.tmpdir(), 'synthetic-vault-'));
    try {
      writeFileSync(
        path.join(v, 'Paper.md'),
        '---\nsite-publish: true\nsite-category: [publication, project]\nsite-sections: [publications, research, projects, knowledge]\n---\nx',
      );
      writeFileSync(path.join(v, 'Idea.md'), '---\nsite-publish: true\n---\n[[Paper]]');
      const curated: CuratedFile = {
        nodes: [{ id: 'repo-y', label: 'Repo Y', categories: ['repository', 'project'], sections: ['projects'] }],
        edges: [],
      };
      const { dataset, errors } = buildPublicGraph(await loadVault(v, []), { categories, curated });
      assert.deepEqual(errors, []);
      const paper = dataset.nodes.find((n) => n.id === 'paper')!;
      assert.deepEqual(paper.categories, ['publication', 'project']);
      assert.equal(paper.kind, 'publication', 'kind follows the primary category');
      assert.deepEqual(paper.sections, ['publications', 'research', 'projects', 'knowledge']);
      const idea = dataset.nodes.find((n) => n.id === 'idea')!;
      assert.deepEqual(idea.categories, [categories.default]);
      assert.equal(idea.sections, undefined, 'sections default at build time');
      assert.deepEqual(dataset.nodes.find((n) => n.id === 'repo-y')!.categories, ['repository', 'project']);
    } finally {
      rmSync(v, { recursive: true, force: true });
    }
  });

  it('rejects unknown sections', async () => {
    const v = mkdtempSync(path.join(os.tmpdir(), 'synthetic-vault-'));
    try {
      writeFileSync(path.join(v, 'X.md'), '---\nsite-publish: true\nsite-sections: [blog]\n---\nx');
      const { errors } = buildPublicGraph(await loadVault(v, []), { categories, curated: emptyCurated });
      assert.equal(errors.length, 1);
      assert.match(errors[0]!, /site-sections/);
    } finally {
      rmSync(v, { recursive: true, force: true });
    }
  });
});

describe('approval manifest', () => {
  const manifest = (m: Partial<Manifest>): Manifest => ({ version: 1, notes: {}, unresolved: {}, ...m });

  it('approves only entries with publish: true, and the note\'s own site-publish: false still wins', async () => {
    const g = await loadVault(vault, []);
    const { dataset } = buildPublicGraph(g, {
      categories,
      curated: emptyCurated,
      manifest: manifest({
        notes: {
          'Lonely.md': { publish: true, title: 'A public lonely note', sections: ['personal'], prominence: 2 },
          'Other/Gamma.md': { title: 'Draft only' },
          'Private/Nested/Hidden Plan.md': { publish: true },
        },
      }),
    });
    const ids = dataset.nodes.map((n) => n.id);
    assert.ok(ids.includes('a-public-lonely-note'));
    assert.ok(!ids.includes('draft-only'), 'drafts are not published');
    assert.ok(!ids.includes('hidden-plan'), 'site-publish: false in the note wins');
    const lonely = dataset.nodes.find((n) => n.id === 'a-public-lonely-note')!;
    assert.deepEqual(lonely.sections, ['personal']);
    assert.equal(lonely.prominence, 2);
  });

  it('manifest values override frontmatter and can veto genuine connections', async () => {
    const g = await loadVault(vault, []);
    const { dataset } = buildPublicGraph(g, {
      categories,
      curated: emptyCurated,
      manifest: manifest({ notes: { 'Concepts/Alpha.md': { publish: true, id: 'alpha', title: 'Alpha (reviewed)', omitLinks: ['beta-publicly'] } } }),
    });
    assert.equal(dataset.nodes.find((n) => n.id === 'alpha')!.label, 'Alpha (reviewed)');
    assert.ok(!dataset.edges.some((e) => [e.source, e.target].sort().join() === 'alpha,beta-publicly'), 'vetoed edge removed');
  });

  it('publishes an unresolved target only when approved, linked only to approved notes', async () => {
    const g = await loadVault(vault, []);
    // "Missing Note" is referenced only by the unapproved Hidden Plan.
    const r1 = buildPublicGraph(g, { categories, curated: emptyCurated, manifest: manifest({ unresolved: { 'missing note': { publish: true, title: 'An open question' } } }) });
    const q = r1.dataset.nodes.find((n) => n.id === 'an-open-question')!;
    assert.ok(q, 'approved unresolved target exported');
    assert.equal(q.kind, 'direction', 'defaults to a future direction');
    assert.ok(!r1.dataset.edges.some((e) => e.source === q.id || e.target === q.id), 'no edge from an unapproved note');
    const r2 = buildPublicGraph(g, { categories, curated: emptyCurated, manifest: manifest({ unresolved: { 'Missing Note': { title: 'x' } } }) });
    assert.ok(!r2.dataset.nodes.some((n) => n.label === 'x'));
  });

  it('keeps positions stable across exports and records snapshot changes', async () => {
    const g = await loadVault(vault, []);
    const first = buildPublicGraph(g, { categories, curated: emptyCurated }).dataset;
    const again = buildPublicGraph(g, { categories, curated: emptyCurated }).dataset;
    assert.deepEqual(first.nodes.map((n) => n.position), again.nodes.map((n) => n.position), 'deterministic');
    const curated: CuratedFile = { nodes: [{ id: 'new-paper', label: 'New paper', category: 'publication' }], edges: [{ source: 'new-paper', target: 'alpha' }] };
    const next = buildPublicGraph(g, { categories, curated, previous: first }).dataset;
    const drift = first.nodes.map((n) => {
      const m = next.nodes.find((x) => x.id === n.id)!;
      return Math.hypot(m.position![0] - n.position![0], m.position![1] - n.position![1]);
    });
    assert.ok(Math.max(...drift) < 40, `existing nodes stay close (max drift ${Math.max(...drift).toFixed(1)})`);
    assert.deepEqual(next.meta.snapshot?.added, ['new-paper']);
    assert.deepEqual(next.meta.snapshot?.removed, []);
  });

  it('the review studio state has suggestions but never note bodies, and approves nothing', async () => {
    const g = await loadVault(vault, []);
    const state = buildReviewState(g, categories);
    const json = JSON.stringify(state);
    assert.ok(!json.includes('Very private'), 'no note body text');
    assert.equal(state.notes.length, 7);
    assert.equal(state.unresolved.length, g.unresolved.length);
    const gamma = state.notes.find((n) => n.key === 'Methods/Gamma.md')!;
    assert.ok(gamma.suggested.categories.includes('method'), 'folder name suggests a category');
    assert.ok(!('publish' in gamma), 'suggestions never include a decision');
  });

  it('rejects malformed manifests', () => {
    assert.throws(() => normaliseManifest({ version: 2 }));
    assert.throws(() => normaliseManifest({ notes: { a: { publish: 'yes' } } }));
    assert.throws(() => normaliseManifest({ notes: { a: { prominence: 9 } } }));
    assert.deepEqual(normaliseManifest({ notes: { a: { publish: true, evil: 1 } } }).notes.a, { publish: true });
  });
});

describe('CLI guards', () => {
  const node = (args: string[]) => {
    try {
      return { code: 0, out: execFileSync(process.execPath, args, { cwd: REPO_ROOT, stdio: 'pipe' }).toString() };
    } catch (error) {
      const e = error as { status: number; stderr: Buffer; stdout: Buffer };
      return { code: e.status, out: `${e.stdout}${e.stderr}` };
    }
  };

  it('refuses to write the private preview inside the repository', () => {
    const target = path.join(REPO_ROOT, 'preview-test.html');
    const r = node(['tools/obsidian/preview.ts', '--vault', vault, '--out', target]);
    assert.notEqual(r.code, 0);
    assert.match(r.out, /Refusing to write private output inside the website repository/);
    assert.ok(!existsSync(target));
  });

  it('refuses a vault located inside the repository', () => {
    const r = node(['tools/obsidian/inventory.ts', '--vault', path.join(REPO_ROOT, 'src')]);
    assert.notEqual(r.code, 0);
    assert.match(r.out, /inside the website repository/);
  });

  it('writes the preview outside the repo with owner-only permissions and no network references', () => {
    const outDir = mkdtempSync(path.join(os.tmpdir(), 'preview-out-'));
    const out = path.join(outDir, 'index.html');
    try {
      const r = node(['tools/obsidian/preview.ts', '--vault', vault, '--out', out]);
      assert.equal(r.code, 0, r.out);
      const html = readFileSync(out, 'utf8');
      assert.ok(html.includes('Secret Diary'), 'private preview shows the full vault');
      assert.ok(!/<(script|link)[^>]+(src|href)=["']https?:/i.test(html), 'no external resources');
      assert.ok(!html.includes('Very private'), 'note bodies are not embedded');
      assert.ok(html.includes('window.GraphLayout') && html.includes('window.GraphLabels'), 'shared layout modules inlined');
      assert.ok(html.includes('Missing Note'), 'unresolved targets available to the private preview');
      assert.ok(!/^\s*import\s/m.test(html), 'no module imports left in the inlined code');
      const { mode } = statSync(out);
      assert.equal(mode & 0o077, 0);
    } finally {
      rmSync(outDir, { recursive: true, force: true });
    }
  });

  it('export --dry-run writes nothing', () => {
    const out = path.join(os.tmpdir(), `dry-run-${process.pid}.json`);
    const r = node(['tools/obsidian/export.ts', '--vault', vault, '--dry-run', '--out', out]);
    assert.equal(r.code, 0, r.out);
    assert.ok(!existsSync(out));
    assert.ok(!r.out.includes('Secret'), 'export report never names unapproved notes');
  });
});
