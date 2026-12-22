/**
 * End-to-end site test with SYNTHETIC content.
 *
 * Copies the project into the OS temp directory, replaces its content with
 * obviously fictitious fixtures (every optional field, every status, a draft,
 * an approved-graph export), runs a production build there and checks the
 * result. Nothing synthetic is ever written inside the repository.
 *
 *   npm run test:site            (KEEP_FIXTURE=1 keeps the build for inspection)
 */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';

const REPO = path.resolve(import.meta.dirname, '../../..');
let dir = '';
const write = (rel: string, body: string) => {
  const abs = path.join(dir, rel);
  mkdirSync(path.dirname(abs), { recursive: true });
  writeFileSync(abs, body);
};
const page = (rel: string) => readFileSync(path.join(dir, 'dist', rel), 'utf8');
const built = (rel: string) => existsSync(path.join(dir, 'dist', rel));

const PROFILE = `
name: Fixture Person
authorNames: [F. Person]
pronouns: they/them
role: Synthetic researcher
affiliations: [{ name: Example Institute, url: https://example.org }]
location: Nowhere
portrait: { src: fixture.png, alt: Synthetic portrait }
tagline: A synthetic profile used only by the site test.
bio:
  - First synthetic paragraph with a [link](https://example.org/bio).
  - Second paragraph with *emphasis*.
interests: [Synthetic topic, Second interest]
currentWork:
  - text: Building fixture sites.
    url: /research/line-one
news:
  - date: 2026-02
    text: A synthetic news item.
education:
  - { title: Synthetic degree, organisation: Example University, start: 2020, end: 2024 }
experience:
  - { title: Synthetic role, organisation: Example Lab, start: 2024, end: present }
personal:
  text: [Synthetic personal paragraph.]
  interests: [Hiking, Music]
links:
  email: fixture@example.org
  cv: /cv.pdf
  github: https://github.com/example
  scholar: https://scholar.google.com/citations?user=example
`;

const pub = (file: string, fm: string, body = '') => write(`src/content/publications/${file}.md`, `---\n${fm}\n---\n${body}\n`);

before(() => {
  dir = mkdtempSync(path.join(os.tmpdir(), 'site-fixture-'));
  cpSync(REPO, dir, {
    recursive: true,
    filter: (src) => !/(^|\/)(node_modules|dist|\.git|\.astro)(\/|$)/.test(path.relative(REPO, src)),
  });
  symlinkSync(path.join(REPO, 'node_modules'), path.join(dir, 'node_modules'), 'dir');
  for (const c of ['publications', 'research', 'projects', 'articles', 'i18n']) {
    rmSync(path.join(dir, 'src/content', c), { recursive: true, force: true });
  }
  write('src/content/profile.yaml', PROFILE);
  cpSync(path.join(REPO, 'public/og.png'), path.join(dir, 'src/content/media/fixture.png'));
  write('public/cv.pdf', '%PDF-1.4 synthetic');
  write('public/papers/paper-one.pdf', '%PDF-1.4 synthetic');

  pub(
    'paper-one',
    `title: "Synthetic Paper One"
authors: ["Ada Example", "F. Person", "Bo Example"]
date: 2025-06
venue: "Fixture Conference 2025"
status: published
summary: "Summary of paper one."
image: { src: fixture.png, alt: "Synthetic figure", caption: "A caption." }
links: { paper: "https://example.org/paper-one", pdf: /papers/paper-one.pdf, repository: "https://github.com/example/one", other: [{ label: Dataset, url: "https://example.org/data" }] }
bibtex: |
  @inproceedings{one2025,
    title = {Synthetic Paper One},
  }
topics: [Synthetic topic, Shared idea]
graphNode: approved-paper
featured: true`,
    'Detailed description of **paper one**.',
  );
  pub('paper-two', `title: "Synthetic Paper Two"\nauthors: ["Fixture Person"]\ndate: 2026\nstatus: accepted\nvenue: "Fixture Journal"\ntopics: [Shared idea]`);
  pub('paper-three', `title: "Synthetic Preprint"\ndate: 2026-01\nstatus: preprint\nlinks: { paper: "https://example.org/preprint" }\ntopics: [Synthetic topic]`);
  pub('paper-four', `title: "Synthetic Manuscript"\nstatus: in-preparation\nrelated: [research-line-one]`);
  pub('paper-draft', `title: "Unpublished Draft Paper"\nstatus: preprint\ndraft: true\ntopics: [Synthetic topic]`, 'Secret draft body.');
  write(
    'src/content/research/line-one.md',
    `---\ntitle: "Synthetic Research Line"\nstatus: ongoing\nsummary: "An ongoing line."\ntopics: [Shared idea]\n---\nLonger research description.\n`,
  );
  write('src/content/research/line-two.md', `---\ntitle: "Planned Line"\nstatus: planned\n---\n`);
  write(
    'src/content/projects/tool.md',
    `---\ntitle: "Synthetic Tool"\nstatus: active\nsummary: "A tool."\nlinks: { repository: "https://github.com/example/tool", demo: "https://example.org/demo" }\ntopics: [Synthetic topic]\n---\n`,
  );
  // Articles: one English essay, one note written in Spanish, and a draft that must never appear.
  write(
    'src/content/articles/essay-one.md',
    `---\ntitle: "Synthetic Essay"\ndate: 2026-11-03\nsummary: "An essay & its summary."\ntopics: [Shared idea]\n---\n${'word '.repeat(700)}\n`,
  );
  write('src/content/articles/nota-uno.md', `---\ntitle: "Nota sintética"\ndate: 2025-02-01\nstatus: note\nlang: es\n---\nUna nota breve.\n`);
  write('src/content/articles/draft-essay.md', `---\ntitle: "Unfinished Draft Essay"\ndate: 2026-12-01\ndraft: true\n---\nSecret.\n`);
  // A story, and Spanish: a translated profile (which tries, and must fail, to change the name and a link),
  // one fully translated entry and one with only a translated title; everything else stays in English.
  write('src/content/writing/story.md', `---\ntitle: "Synthetic Story"\nkind: Story\nlanguage: English\nsummary: "A short story."\n---\nOnce upon a synthetic time.\n`);
  write('src/content/i18n/es/writing/story.md', `---\ntitle: "Relato sintético"\nkind: Relato\nlanguage: Inglés\n---\n`);
  write(
    'src/content/i18n/es/profile.yaml',
    `name: Nombre Cambiado\nrole: Investigadora sintética\nbio:\n  - Primer párrafo sintético con un [enlace](/research/line-one).\nlinks:\n  github: https://evil.example\n`,
  );
  write(
    'src/content/i18n/es/publications/paper-one.md',
    `---\ntitle: "Artículo sintético uno"\nsummary: "Resumen del artículo uno."\n---\nDescripción detallada del **artículo uno**.\n`,
  );
  write('src/content/i18n/es/research/line-one.md', `---\ntitle: "Línea de investigación sintética"\n---\n`);
  write(
    'src/data/graph/public-graph.json',
    JSON.stringify({
      meta: { schema: 1, title: 'Fixture', description: 'Fixture export', illustrative: false, updated: '2026-01-01', generator: 'obsidian-export' },
      nodes: [
        { id: 'approved-paper', label: 'Approved Paper Node', kind: 'publication', visibility: 'public', source: 'manual', weight: 3 },
        { id: 'approved-note', label: 'Approved Note', kind: 'note', visibility: 'public', source: 'obsidian', summary: 'An approved note.', weight: 2 },
        { id: 'shared-idea', label: 'Shared idea', kind: 'concept', visibility: 'public', source: 'obsidian', weight: 2 },
        { id: 'edu-node', label: 'Approved Education Note', kind: 'note', visibility: 'public', source: 'obsidian', sections: ['education'] },
      ],
      edges: [
        { source: 'approved-note', target: 'approved-paper', relation: 'related-to' },
        { source: 'approved-note', target: 'shared-idea', relation: 'explores' },
      ],
    }),
  );

  execFileSync('npx', ['astro', 'build'], { cwd: dir, stdio: 'pipe', env: { ...process.env, ASTRO_TELEMETRY_DISABLED: '1' } });
});

after(() => {
  if (process.env.KEEP_FIXTURE) console.log(`fixture kept at ${dir}`);
  else if (dir) rmSync(dir, { recursive: true, force: true });
});

describe('site build with complete content', () => {
  it('generates every section page, and detail pages only for entries with a description', () => {
    for (const p of ['index.html', 'publications/index.html', 'research/index.html', 'projects/index.html', 'cv/index.html', 'graph/index.html', '404.html', 'robots.txt', 'sitemap-index.xml']) {
      assert.ok(built(p), `${p} missing`);
    }
    assert.ok(built('publications/paper-one/index.html'));
    assert.ok(built('research/line-one/index.html'));
    assert.ok(!built('publications/paper-two/index.html'), 'no page without a description');
    assert.ok(!built('projects/tool/index.html'));
  });

  it('never publishes drafts', () => {
    assert.ok(!built('publications/paper-draft/index.html'));
    for (const p of ['index.html', 'publications/index.html', 'graph/index.html']) {
      assert.ok(!page(p).includes('Unpublished Draft Paper'), `draft leaked into ${p}`);
    }
  });

  it('groups and labels publications by status', () => {
    const html = page('publications/index.html');
    for (const id of ['published', 'accepted', 'preprints', 'in-preparation']) assert.match(html, new RegExp(`id="${id}"`));
    for (const label of ['Published', 'Accepted', 'Preprint', 'In preparation']) assert.ok(html.includes(label));
    assert.ok(html.indexOf('>Synthetic Paper One<') < html.indexOf('>Synthetic Preprint<'));
  });

  it('renders only the links an entry actually has', () => {
    const html = page('publications/index.html');
    const block = (title: string) => {
      const start = html.indexOf(`>${title}<`);
      return html.slice(start, html.indexOf('</article>', start));
    };
    assert.match(block('Synthetic Paper One'), />PDF</);
    assert.match(block('Synthetic Paper One'), />Code</);
    assert.match(block('Synthetic Paper One'), />Dataset</);
    assert.match(block('Synthetic Paper One'), /BibTeX/);
    assert.doesNotMatch(block('Synthetic Paper Two'), />(Paper|PDF|Code|Demo|Source)</);
    assert.doesNotMatch(block('Synthetic Paper Two'), /BibTeX/);
    assert.match(page('projects/index.html'), />Demo</);
  });

  it('emphasises the owner in author lists', () => {
    assert.match(page('publications/index.html'), /<strong[^>]*>F\. Person<\/strong>/);
  });

  it('builds a homepage with the network hero and every section', () => {
    const html = page('index.html');
    for (const id of ['now', 'interests', 'current', 'news', 'publications', 'projects', 'background', 'personal']) {
      assert.match(html, new RegExp(`id="${id}"`), `section ${id}`);
    }
    // The hero: the name over the ambient network, then the biography.
    assert.match(html, /data-variant="ambient"/, 'hero network');
    assert.ok(html.indexOf('id="name"') < html.indexOf('First synthetic paragraph'), 'name comes before the biography');
    assert.ok(html.indexOf('First synthetic paragraph') < html.indexOf('id="now"'), 'biography comes before the sections');
    assert.match(html, /href="\/graph"/);
    assert.match(html, /mailto:fixture@example\.org/);
    assert.match(html, /"@type":"Person"/);
  });

  it('merges the approved export with content-derived nodes', () => {
    const json = /data-graph-json[^>]*>([\s\S]*?)<\/script>/.exec(page('graph/index.html'))![1];
    const graph = JSON.parse(json);
    const ids = graph.nodes.map((n: { id: string }) => n.id);
    assert.ok(ids.includes('approved-note'));
    assert.ok(ids.includes('approved-paper'));
    assert.ok(!ids.includes('publication-paper-one'), 'graphNode reuses the exported node');
    assert.ok(ids.includes('software-tool'));
    assert.ok(ids.includes('shared-idea') && !ids.includes('topic-shared-idea'), 'topics reuse approved concepts by label');
    assert.equal(graph.meta.illustrative, false);
    assert.ok(!json.includes('"source":"illustrative"'));
  });

  it('lists approved notes on section pages', () => {
    assert.ok(page('cv/index.html').includes('Approved Education Note'));
    assert.ok(page('cv/index.html').includes('Synthetic degree'));
  });

  it('publishes articles by year, with reading time and a feed, never drafts', () => {
    const list = page('articles/index.html');
    assert.match(list, /id="y2026"/);
    assert.match(list, /id="y2025"/);
    assert.ok(list.indexOf('>Synthetic Essay<') < list.indexOf('>Nota sintética<'), 'newest first');
    assert.match(list, />Note</);
    assert.match(page('articles/essay-one/index.html'), /3 min read/);
    assert.match(page('index.html'), /id="articles"/);
    assert.match(page('index.html'), /href="\/articles"/, 'in the navigation');
    const rss = page('rss.xml');
    assert.match(rss, /<link>https:\/\/[^<]+\/articles\/essay-one<\/link>/);
    assert.match(rss, /<link>https:\/\/[^<]+\/es\/articles\/nota-uno<\/link>/, 'Spanish articles link to the Spanish page');
    assert.ok(rss.includes('An essay &amp; its summary.'));
    for (const p of ['articles/index.html', 'es/articles/index.html', 'index.html', 'rss.xml']) {
      assert.ok(!page(p).includes('Unfinished Draft Essay'), `draft article leaked into ${p}`);
    }
    assert.ok(!built('articles/draft-essay/index.html'));
    // An article written in Spanish: no note on the Spanish page, a note on the English one.
    assert.match(page('articles/nota-uno/index.html'), /only available in Spanish/);
    assert.ok(!page('es/articles/nota-uno/index.html').includes('only available'));
    assert.match(page('es/articles/index.html'), />Artículos</);
  });

  it('publishes a Spanish version of every page under /es', () => {
    for (const p of ['index.html', 'publications/index.html', 'research/index.html', 'projects/index.html', 'cv/index.html', 'graph/index.html', 'publications/paper-one/index.html', 'research/line-one/index.html', 'writing/story/index.html']) {
      assert.ok(built(p), p);
      assert.ok(built(`es/${p}`), `es/${p}`);
    }
    const home = page('es/index.html');
    assert.match(home, /<html lang="es"/);
    assert.match(page('index.html'), /<html lang="en"/);
    assert.match(home, /hreflang="en" href="https:\/\/[^"]+\/"/);
    assert.match(page('publications/index.html'), /hreflang="es" href="https:\/\/[^"]+\/es\/publications"/);
    assert.match(home, />Publicaciones</, 'Spanish navigation');
    assert.match(home, /href="\/es\/publications"/, 'links stay in Spanish');
    assert.match(home, /class="lang" href="\/"/, 'language switch to the English page');
    assert.match(page('publications/paper-one/index.html'), /class="lang" href="\/es\/publications\/paper-one"/);
  });

  it('applies translations without changing facts, and falls back to English', () => {
    const home = page('es/index.html');
    assert.match(home, /Investigadora sintética/);
    assert.match(home, /Primer párrafo sintético con un <a href="\/es\/research\/line-one">/);
    assert.ok(home.includes('Fixture Person') && !home.includes('Nombre Cambiado'), 'the name cannot be translated');
    assert.ok(home.includes('https://github.com/example') && !home.includes('evil.example'), 'links cannot be translated');
    assert.match(home, /href="\/es\/writing\/story"[^>]*>Relato sintético</);
    const paper = page('es/publications/paper-one/index.html');
    assert.match(paper, /Artículo sintético uno/);
    assert.match(paper, /Descripción detallada/);
    assert.ok(!paper.includes('solo está disponible en inglés'));
    const line = page('es/research/line-one/index.html');
    assert.match(line, /Línea de investigación sintética/);
    assert.match(line, /solo está disponible en inglés/);
    assert.match(line, /Longer research description/);
    assert.match(page('es/projects/index.html'), /Synthetic Tool/, 'untranslated entries are listed in English');
    assert.match(page('es/publications/index.html'), />Publicadas</);
    const story = page('es/writing/story/index.html');
    assert.match(story, /Relato sintético/);
    assert.match(story, /su idioma original, el inglés/);
    assert.match(story, /Once upon a synthetic time/);
    assert.match(page('sitemap-0.xml'), /hreflang="es"/);
  });

  it('has no broken internal links or anchors', () => {
    execFileSync('node', [path.join(REPO, 'tools/release/check-links.ts'), path.join(dir, 'dist')], { stdio: 'pipe' });
  });
});
