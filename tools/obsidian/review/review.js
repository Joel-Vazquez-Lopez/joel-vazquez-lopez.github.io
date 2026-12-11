/* Curation studio (private, local only). Talks only to the local review server.
 * Nothing is approved unless you choose "Publish" for an item and save. */
(function () {
  'use strict';
  const TOKEN = window.__REVIEW_TOKEN__;
  const L = window.GraphLayout;
  const LB = window.GraphLabels;
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const PALETTE = ['#a99cf0', '#74c2b4', '#ddb36c', '#86a8dc', '#c79bb8', '#a7bf8a', '#d6c6a5', '#8f9bb0'];
  const BG = '#0c0b0a', TEXT = '#ece6dc', FAINT = '#6f6a62', APPROVED = '#f4efe6';
  const SECTION_LABELS = { research: 'Research', publications: 'Publications', projects: 'Projects', knowledge: 'Knowledge', education: 'Education & CV', personal: 'Personal & creative' };
  const PROMINENCE = ['None', 'Noted', 'Featured', 'Headline'];

  const slugify = (s) => String(s).normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80).replace(/-+$/g, '');

  const api = async (path, body) => {
    const res = await fetch(path, {
      method: body === undefined ? 'GET' : 'POST',
      headers: { 'X-Review-Token': TOKEN, ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const json = await res.json();
    if (!res.ok) throw new Error(json.error || res.statusText);
    return json;
  };

  // ── State ─────────────────────────────────────────────────────────
  let S = null;            // vault review state from the server
  let M = null;            // working manifest
  let R = null;            // latest export result for M
  let dirty = false;
  let tab = 'notes', filter = 'all', query = '';
  let selected = null;     // { type: 'note' | 'unresolved', i }
  let items = { note: [], unresolved: [] };
  let neighbours = [];     // per note: Set of note indexes
  let noteGhosts = [];     // per note: unresolved indexes it links to

  const groupOf = (type) => (type === 'note' ? M.notes : M.unresolved);
  const entryOf = (it) => groupOf(it.type)[it.key];
  const statusOf = (it) => {
    const e = entryOf(it);
    if (e && e.publish === true) return 'approved';
    if (e && e.publish === false) return 'private';
    if (it.type === 'note' && (it.fm === false || it.fm === 'false' || it.fm === 'no')) return 'private';
    if (e) return 'draft';
    return 'undecided';
  };
  const publicIdOf = (it) => {
    if (!R) return null;
    const hit = R.approved.find((a) => (it.type === 'note' ? a.note === it.i : a.unresolved === it.i));
    return hit ? hit.id : null;
  };

  async function load(path = '/api/state', body) {
    const state = await api(path, body);
    S = state;
    if (!M) M = JSON.parse(JSON.stringify(state.manifest));
    R = state.result;
    items.note = S.notes.map((n, i) => ({ type: 'note', i, key: n.key, title: n.title, sub: [n.folder, ...n.tags.map((t) => '#' + t)].filter(Boolean).join(' · '), rank: n.pagerank, degree: n.degree, community: n.community, fm: n.frontmatterDecision, suggested: n.suggested, search: [n.title, n.folder, ...n.tags, ...n.aliases].join(' ').toLowerCase() }));
    items.unresolved = S.unresolved.map((u, i) => ({ type: 'unresolved', i, key: u.key, title: u.title, sub: `linked from ${u.sources.length} note${u.sources.length === 1 ? '' : 's'}`, rank: u.sources.length, degree: u.sources.length, community: -1, sources: u.sources, suggested: u.suggested, search: u.title.toLowerCase() }));
    neighbours = S.notes.map(() => new Set());
    for (const [a, b] of S.edges) { neighbours[a].add(b); neighbours[b].add(a); }
    noteGhosts = S.notes.map(() => []);
    S.unresolved.forEach((u, gi) => u.sources.forEach((s) => noteGhosts[s].push(gi)));
    $('countNotes').textContent = `(${items.note.length})`;
    $('countUnresolved').textContent = `(${items.unresolved.length})`;
    buildGraph();
    renderAll();
  }

  // ── Summary / report ──────────────────────────────────────────────
  function renderSummary() {
    const approvedNotes = items.note.filter((it) => statusOf(it) === 'approved').length;
    const approvedGhosts = items.unresolved.filter((it) => statusOf(it) === 'approved').length;
    const d = R ? R.dataset : { nodes: [], edges: [] };
    $('summary').innerHTML = `Vault: ${S.stats.notes} notes · ${S.stats.edges} links · ${S.stats.unresolved} unresolved — ` +
      `Approved: <b>${approvedNotes}</b> notes, <b>${approvedGhosts}</b> unresolved — ` +
      `Public result: <b>${d.nodes.length}</b> nodes · <b>${d.edges.length}</b> connections` +
      (R && R.errors.length ? ` · <span class="err">${R.errors.length} error(s)</span>` : '');
    $('dirty').hidden = !dirty;
    $('save').disabled = !dirty || (R && R.errors.length > 0);
    $('report').innerHTML = !R ? '' :
      `<h3>Export check</h3>` +
      (R.errors.map((e) => `<p class="err">✗ ${esc(e)}</p>`).join('') || '<p class="muted">No errors.</p>') +
      R.warnings.map((w) => `<p class="warn">• ${esc(w)}</p>`).join('') +
      `<p class="muted" style="margin-top:12px">Manifest: ${esc(S.manifestPath)}</p>`;
  }

  // ── List ──────────────────────────────────────────────────────────
  function renderList() {
    const list = items[tab === 'notes' ? 'note' : 'unresolved']
      .filter((it) => filter === 'all' || statusOf(it) === filter)
      .filter((it) => !query || it.search.includes(query))
      .sort((a, b) => b.rank - a.rank || a.title.localeCompare(b.title));
    $('list').innerHTML = list.map((it) => {
      const cur = selected && selected.type === it.type && selected.i === it.i;
      return `<li><button type="button" data-type="${it.type}" data-i="${it.i}" aria-current="${cur}">` +
        `<span class="st ${statusOf(it)}" title="${statusOf(it)}"></span>` +
        `<span class="t">${esc(it.title)}<small>${esc(it.sub)}</small></span><span class="d">${it.degree}</span></button></li>`;
    }).join('') || '<li class="hint small">Nothing here.</li>';
  }
  $('list').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-type]');
    if (b) select({ type: b.dataset.type, i: +b.dataset.i });
  });
  document.querySelectorAll('[data-tab]').forEach((b) => b.addEventListener('click', () => {
    tab = b.dataset.tab;
    document.querySelectorAll('[data-tab]').forEach((x) => x.setAttribute('aria-selected', String(x === b)));
    if (tab === 'unresolved' && !$('showUnresolved').checked) { $('showUnresolved').checked = true; buildGraph(); }
    renderList();
  }));
  document.querySelectorAll('[data-filter]').forEach((b) => b.addEventListener('click', () => {
    filter = b.dataset.filter;
    document.querySelectorAll('[data-filter]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    renderList();
  }));
  $('query').addEventListener('input', (e) => { query = e.target.value.trim().toLowerCase(); renderList(); });

  // ── Editing ───────────────────────────────────────────────────────
  const itemOf = (sel) => sel && items[sel.type][sel.i];

  function ensureEntry(it) {
    const g = groupOf(it.type);
    if (!g[it.key]) g[it.key] = {};
    return g[it.key];
  }

  function setDecision(it, decision) {
    const g = groupOf(it.type);
    if (decision === 'undecided') { delete g[it.key]; return; }
    const e = ensureEntry(it);
    if (decision === 'approve') {
      // Pre-fill proposals once; every value stays editable and is shown before saving.
      e.publish = true;
      if (!e.title) e.title = it.title;
      if (!e.id) e.id = slugify(e.title) || it.suggested.id;
      if (!e.categories || !e.categories.length) e.categories = [...it.suggested.categories];
      if (!e.sections || !e.sections.length) e.sections = [...it.suggested.sections];
    } else e.publish = false;
  }

  let previewTimer = 0;
  function changed({ list = true } = {}) {
    dirty = true;
    if (list) renderList();
    renderSummary();
    clearTimeout(previewTimer);
    previewTimer = setTimeout(async () => {
      try {
        const out = await api('/api/preview', M);
        R = out.result;
        renderSummary();
        renderPublicBox();
        if (view === 'public') buildGraph();
        else draw();
      } catch (err) { $('summary').innerHTML = `<span class="err">${esc(err.message)}</span>`; }
    }, 250);
    draw();
  }

  function renderEditor() {
    const it = itemOf(selected);
    const form = $('editor');
    $('empty').hidden = !!it;
    form.hidden = !it;
    if (!it) return;
    const e = entryOf(it) || {};
    const status = statusOf(it);
    const decision = e.publish === true ? 'approve' : e.publish === false || status === 'private' ? 'private' : 'undecided';
    const fmLocked = it.type === 'note' && status === 'private' && e.publish !== false && !entryOf(it);
    const approved = decision === 'approve';
    const cats = Object.entries(S.categories);
    const chosenCats = e.categories || it.suggested.categories;
    const chosenSections = e.sections || it.suggested.sections;
    const prom = e.prominence || 0;

    let html = `<p class="eyebrow">${it.type === 'note' ? 'Vault note' : 'Unresolved link (no note exists)'}</p>
      <h2>${esc(it.title)}</h2>
      <p class="meta">${it.type === 'note' ? `${esc(it.sub) || 'vault root'} · ${it.degree} neighbours · rank #${rankOf(it)} of ${items.note.length}` : esc(it.sub)}</p>`;
    if (fmLocked) {
      html += `<p class="notice">This note says <code>site-publish: false</code>. That always wins; change it in Obsidian if you want to publish it.</p>`;
    }
    html += `<div class="decision" role="radiogroup" aria-label="Decision">
        ${[['undecided', 'Undecided'], ['approve', 'Publish'], ['private', 'Keep private']].map(([v, l]) =>
          `<label><input type="radio" name="decision" value="${v}" ${decision === v ? 'checked' : ''} ${fmLocked && v === 'approve' ? 'disabled' : ''}><span>${l}</span></label>`).join('')}
      </div>`;
    if (approved) {
      html += `<h3>Public presentation</h3>
        <label class="field"><span>Public title</span><input type="text" name="title" value="${esc(e.title)}" maxlength="120" required></label>
        <label class="field"><span>Public id (URL: /graph#id)</span><input type="text" name="id" value="${esc(e.id)}" pattern="[a-z0-9]+(-[a-z0-9]+)*" maxlength="80">
          <small>Keep it stable once published: links and the node's position depend on it.</small></label>
        <label class="field"><span>Public description <span class="muted" id="descCount"></span></span>
          <textarea name="description" maxlength="600" placeholder="One or two sentences you are happy to publish. Leave empty for none.">${esc(e.description)}</textarea>
          <small>Write only what may be public: no unpublished results or private details.</small></label>
        <div class="field"><span>Categories <small>(first chosen = primary colour)</small></span><div class="chips">
          ${cats.map(([k, d]) => `<label class="chip"><input type="checkbox" name="cat" value="${k}" ${chosenCats.includes(k) ? 'checked' : ''}><i style="background:${d.color.dark}"></i>${esc(d.label)}${chosenCats[0] === k ? ' <span class="primary-mark">primary</span>' : ''}</label>`).join('')}
        </div></div>
        <div class="field"><span>Aspects <small>(where it appears on the site)</small></span><div class="chips">
          ${S.sections.map((k) => `<label class="chip"><input type="checkbox" name="sec" value="${k}" ${chosenSections.includes(k) ? 'checked' : ''}>${SECTION_LABELS[k] || k}</label>`).join('')}
        </div></div>
        <div class="field"><span>Professional prominence <small>(manual; independent of how central it is in the vault)</small></span>
          <div class="prom" role="radiogroup" aria-label="Prominence">${PROMINENCE.map((l, v) => `<label><input type="radio" name="prominence" value="${v}" ${prom === v ? 'checked' : ''}>${l}</label>`).join('')}</div>
          <small>Higher prominence makes the label appear sooner; node size always comes from the real topology.</small></div>
        <div class="row">
          <label class="field"><span>Page or link (optional)</span><input type="text" name="url" value="${esc(e.url)}" placeholder="/projects/… or https://…"></label>
          <label class="field"><span>Status</span><select name="status">${['', 'active', 'complete', 'planned', 'exploratory'].map((s) => `<option value="${s}" ${e.status === s ? 'selected' : ''}>${s || '—'}</option>`).join('')}</select></label>
        </div>`;
    }
    html += renderConnections(it, e, approved);
    html += `<label class="field"><span>Private reviewer note (never exported)</span><input type="text" name="note" value="${esc(e.note)}"></label>`;
    html += `<div id="publicBox"></div>`;
    form.innerHTML = html;
    updateDescCount();
    renderPublicBox();
  }

  const rankOf = (it) => [...items.note].sort((a, b) => b.rank - a.rank).indexOf(it) + 1;

  function renderConnections(it, e, approved) {
    const omit = new Set(e.omitLinks || []);
    const rows = [];
    const add = (other, ghost) => {
      const st = statusOf(other);
      const oe = entryOf(other) || {};
      const otherId = st === 'approved' ? (publicIdOf(other) || oe.id) : null;
      if (approved && st === 'approved' && otherId) {
        const vetoed = omit.has(otherId) || (oe.omitLinks || []).includes(e.id);
        rows.push(`<li><input type="checkbox" data-link="${esc(otherId)}" ${vetoed ? '' : 'checked'} aria-label="Publish connection to ${esc(other.title)}">
          <span class="${ghost ? 'ghostlink' : ''}">${esc(other.title)}</span><span class="tag">${vetoed ? 'hidden' : 'public'}</span></li>`);
      } else {
        rows.push(`<li><span class="st ${st}"></span><span class="hidden-link ${ghost ? 'ghostlink' : ''}">${esc(other.title)}</span>
          <button type="button" data-goto="${other.type}:${other.i}">${st === 'approved' ? 'view' : 'review'}</button></li>`);
      }
    };
    if (it.type === 'note') {
      [...neighbours[it.i]].map((j) => items.note[j]).sort((a, b) => b.rank - a.rank).forEach((o) => add(o, false));
      noteGhosts[it.i].map((g) => items.unresolved[g]).forEach((o) => add(o, true));
    } else {
      it.sources.map((s) => items.note[s]).sort((a, b) => b.rank - a.rank).forEach((o) => add(o, false));
    }
    const publicCount = approved ? rows.filter((r) => r.includes('data-link') && r.includes('checked')).length : 0;
    return `<h3>Connections</h3>
      <p class="small muted">${approved
        ? `Genuine links to other <em>approved</em> items are published (${publicCount}). Untick one to keep that connection private. Links to unapproved items are never published.`
        : 'Genuine links in your vault. Only links between two approved items can ever become public.'}</p>
      <ul class="conn">${rows.join('') || '<li class="hidden-link">No links.</li>'}</ul>
      ${approved ? `<label class="field"><span>Extra public links (ids of approved or curated nodes, comma-separated)</span><input type="text" name="links" value="${esc((e.links || []).join(', '))}" list="publicIds"></label>
      <datalist id="publicIds">${(R ? R.dataset.nodes : []).map((n) => `<option value="${esc(n.id)}">${esc(n.label)}</option>`).join('')}</datalist>` : ''}`;
  }

  function renderPublicBox() {
    const box = $('publicBox');
    const it = itemOf(selected);
    if (!box || !it) return;
    const id = publicIdOf(it);
    const node = id && R ? R.dataset.nodes.find((n) => n.id === id) : null;
    if (!node) {
      box.innerHTML = statusOf(it) === 'approved' ? '<div class="publicbox">Not in the public result yet — see the export check for errors.</div>' : '';
      return;
    }
    const conns = R.dataset.edges.filter((x) => x.source === id || x.target === id).length;
    box.innerHTML = `<div class="publicbox"><b>Public node</b> <code>${esc(node.id)}</code><br>
      topology weight ${node.weight}/5 · community ${node.community + 1} · ${conns} public connection${conns === 1 ? '' : 's'}${node.prominence ? ` · prominence ${node.prominence}` : ''}<br>
      <span class="small">Exactly these fields are exported: title, id, description, categories, aspects, link, status, weight, prominence, community, position.</span></div>`;
  }

  function updateDescCount() {
    const ta = $('editor').querySelector('textarea[name=description]');
    const c = $('descCount');
    if (ta && c) c.textContent = `${ta.value.length}/600`;
  }

  $('editor').addEventListener('submit', (e) => e.preventDefault());
  $('editor').addEventListener('click', (ev) => {
    const g = ev.target.closest('button[data-goto]');
    if (g) { const [type, i] = g.dataset.goto.split(':'); select({ type, i: +i }, true); }
  });
  $('editor').addEventListener('input', (ev) => {
    const it = itemOf(selected);
    if (!it) return;
    const t = ev.target;
    if (t.name === 'decision') { setDecision(it, t.value); renderEditor(); changed(); return; }
    const e = ensureEntry(it);
    const opt = (k, v) => { if (v === '' || v == null) delete e[k]; else e[k] = v; };
    switch (t.name) {
      case 'title': {
        const followed = !e.id || e.id === slugify(e.title || '');
        e.title = t.value;
        if (followed && publicIdOf(it) === null) { e.id = slugify(t.value); const idInput = $('editor').querySelector('[name=id]'); if (idInput) idInput.value = e.id; }
        break;
      }
      case 'id': opt('id', t.value.trim()); break;
      case 'description': opt('description', t.value); updateDescCount(); break;
      case 'url': opt('url', t.value.trim()); break;
      case 'status': opt('status', t.value); break;
      case 'note': opt('note', t.value); break;
      case 'links': { const v = t.value.split(',').map((x) => x.trim()).filter(Boolean); opt('links', v.length ? v : ''); break; }
      case 'prominence': opt('prominence', +t.value || ''); break;
      case 'cat': {
        const cur = (e.categories || []).filter((c) => c !== t.value);
        e.categories = t.checked ? [...cur, t.value] : cur;
        if (!e.categories.length) delete e.categories;
        renderEditor();
        break;
      }
      case 'sec': {
        const cur = (e.sections || []).filter((c) => c !== t.value);
        e.sections = t.checked ? [...cur, t.value] : cur;
        if (!e.sections.length) delete e.sections;
        break;
      }
      default:
        if (t.dataset.link) {
          const set = new Set(e.omitLinks || []);
          if (t.checked) set.delete(t.dataset.link); else set.add(t.dataset.link);
          opt('omitLinks', set.size ? [...set] : '');
          const tag = t.parentElement.querySelector('.tag');
          if (tag) tag.textContent = t.checked ? 'public' : 'hidden';
        }
    }
    changed({ list: t.name === 'title' });
  });

  function select(sel, centre) {
    selected = sel;
    if (sel && ((sel.type === 'unresolved') !== (tab === 'unresolved'))) {
      tab = sel.type === 'unresolved' ? 'unresolved' : 'notes';
      document.querySelectorAll('[data-tab]').forEach((x) => x.setAttribute('aria-selected', String(x.dataset.tab === tab)));
      if (sel.type === 'unresolved' && !$('showUnresolved').checked) { $('showUnresolved').checked = true; buildGraph(); }
    }
    renderList();
    renderEditor();
    const btn = $('list').querySelector('[aria-current=true]');
    if (btn) btn.scrollIntoView({ block: 'nearest' });
    if (centre) centreOn(sel);
    draw();
  }

  // ── Save / reload ─────────────────────────────────────────────────
  async function save() {
    if (!dirty) return;
    // Drop empty draft entries before saving.
    for (const g of [M.notes, M.unresolved]) for (const k of Object.keys(g)) if (!Object.keys(g[k]).length) delete g[k];
    try {
      const out = await api('/api/save', M);
      R = out.result;
      dirty = false;
      renderSummary();
      renderPublicBox();
      $('dirty').hidden = false;
      $('dirty').textContent = 'Saved';
      setTimeout(() => { if (!dirty) $('dirty').hidden = true; $('dirty').textContent = 'Unsaved changes'; }, 1600);
    } catch (err) { alertInline(err.message); }
  }
  const alertInline = (msg) => { $('summary').innerHTML = `<span class="err">${esc(msg)}</span>`; };
  $('save').addEventListener('click', save);
  $('reload').addEventListener('click', () => load('/api/reload', {}).catch((e) => alertInline(e.message)));
  window.addEventListener('keydown', (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key === 's') { e.preventDefault(); save(); }
  });
  window.addEventListener('beforeunload', (e) => { if (dirty) e.preventDefault(); });

  // ── Graph ─────────────────────────────────────────────────────────
  const canvas = $('canvas');
  const ctx = canvas.getContext('2d');
  let view = 'vault';
  let G = { nodes: [], links: [], adj: new Map() };
  let T = { k: 1, x: 0, y: 0 }, fitK = 1, W = 0, H = 0, dpr = 1, hovered = null;
  const PRESET = L.LAYOUT_PRESETS.preview;
  const measureCache = new Map();
  const measure = (text, font) => { const k = font + text; if (!measureCache.has(k)) { ctx.font = font; measureCache.set(k, ctx.measureText(text).width); } return measureCache.get(k); };

  function buildGraph() {
    let nodes, links;
    if (view === 'public') {
      const d = R ? R.dataset : { nodes: [], edges: [] };
      const byId = new Map();
      nodes = d.nodes.map((n) => {
        const a = R.approved.find((x) => x.id === n.id);
        const item = a ? (a.note !== null ? items.note[a.note] : items.unresolved[a.unresolved]) : null;
        const imp = ((n.weight || 1) - 1) / 4;
        const o = { key: 'p:' + n.id, label: n.label, item, colour: (S.categories[(n.categories || [])[0]] || {}).color?.dark || TEXT, importance: imp, degree: 0, r: L.radiusFor(imp, PRESET), x: n.position ? n.position[0] : NaN, y: n.position ? n.position[1] : NaN, ring: n.kind === 'direction', prominence: n.prominence || 0 };
        byId.set(n.id, o);
        return o;
      });
      links = d.edges.map((e) => ({ source: byId.get(e.source), target: byId.get(e.target) })).filter((l) => l.source && l.target);
    } else {
      const maxRank = Math.max(...items.note.map((it) => it.rank), 1e-9);
      nodes = items.note.map((it) => { const imp = Math.sqrt(it.rank / maxRank); return { key: 'n:' + it.i, label: it.title, item: it, importance: imp, degree: it.degree, r: L.radiusFor(imp, PRESET) }; });
      links = S.edges.map(([a, b]) => ({ source: nodes[a], target: nodes[b] }));
      if ($('showUnresolved').checked) {
        const ghosts = items.unresolved.map((it) => ({ key: 'u:' + it.i, label: it.title, item: it, ghost: true, importance: Math.min(0.5, 0.12 * it.degree), degree: it.degree, r: L.radiusFor(0.1, PRESET, true) }));
        items.unresolved.forEach((it, gi) => it.sources.forEach((s) => links.push({ source: nodes[s], target: ghosts[gi], ghost: true })));
        nodes = nodes.concat(ghosts);
      }
    }
    G.adj = new Map(nodes.map((n) => [n, new Set()]));
    links.forEach((l) => { G.adj.get(l.source).add(l.target); G.adj.get(l.target).add(l.source); l.source.degree = Math.max(l.source.degree, G.adj.get(l.source).size); });
    const positioned = nodes.length && nodes.every((n) => Number.isFinite(n.x));
    if (!positioned) L.seedPositions(nodes);
    const sim = d3.forceSimulation(nodes).stop();
    L.applyForces(sim, links, PRESET);
    sim.alpha(positioned ? 0.05 : 1);
    for (let i = 0; i < (positioned ? 10 : 320); i++) sim.tick();
    G.nodes = nodes; G.links = links;
    fit();
    legend();
  }

  function fit() {
    const rect = canvas.getBoundingClientRect();
    W = rect.width; H = rect.height; dpr = Math.min(devicePixelRatio || 1, 2);
    canvas.width = W * dpr; canvas.height = H * dpr;
    T = G.nodes.length ? L.fitTransform(L.layoutBounds(G.nodes), { x: 0, y: 48, w: W, h: H - 80 }, 40, 3) : { k: 1, x: W / 2, y: H / 2 };
    fitK = T.k;
    draw();
  }

  function legend() {
    $('legend').innerHTML = view === 'public'
      ? '<span>Exactly what the website will receive · positions are the stored layout</span>'
      : `<span><i style="background:${APPROVED};box-shadow:0 0 0 3px rgba(244,239,230,.18)"></i>approved</span><span><i style="border:1px dashed #ddb36c"></i>draft</span><span><i style="background:${PALETTE[0]};opacity:.5"></i>undecided (community colour)</span>` +
        ($('showUnresolved').checked ? '<span><i style="border:1px dashed #6f6a62"></i>unresolved link</span>' : '');
  }

  const scr = (n) => ({ x: n.x * T.k + T.x, y: n.y * T.k + T.y });
  function colourOf(n) {
    if (view === 'public') return n.colour;
    const st = statusOf(n.item);
    return st === 'approved' ? APPROVED : st === 'draft' ? '#ddb36c' : n.ghost ? FAINT : PALETTE[n.item.community] || FAINT;
  }

  function draw() {
    if (!W) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = BG; ctx.fillRect(0, 0, W, H);
    ctx.setTransform(dpr * T.k, 0, 0, dpr * T.k, dpr * T.x, dpr * T.y);
    const px = 1 / T.k;
    const sel = G.nodes.find((n) => n.item && selected && n.item.type === selected.type && n.item.i === selected.i) || null;
    const focus = hovered || sel;
    const near = focus ? G.adj.get(focus) : null;
    const lit = (n) => !focus || n === focus || near.has(n);
    const approvedish = (n) => view === 'public' || statusOf(n.item) === 'approved';
    for (const l of G.links) {
      const on = focus && (l.source === focus || l.target === focus);
      const both = approvedish(l.source) && approvedish(l.target);
      ctx.globalAlpha = focus ? (on ? 0.8 : 0.04) : both && view === 'vault' ? 0.7 : l.ghost ? 0.12 : 0.16;
      ctx.strokeStyle = TEXT;
      ctx.lineWidth = (on || (both && view === 'vault') ? 1.2 : 0.7) * px;
      ctx.setLineDash(l.ghost ? [3 * px, 3 * px] : []);
      ctx.beginPath(); ctx.moveTo(l.source.x, l.source.y); ctx.lineTo(l.target.x, l.target.y); ctx.stroke();
    }
    ctx.setLineDash([]);
    for (const n of [...G.nodes].sort((a, b) => a.importance - b.importance)) {
      const r = Math.max(n.r, 1.4 * px);
      const c = colourOf(n);
      const st = view === 'vault' ? statusOf(n.item) : 'approved';
      ctx.globalAlpha = lit(n) ? (st === 'approved' || st === 'draft' || view === 'public' ? 1 : 0.45) : 0.1;
      ctx.beginPath(); ctx.arc(n.x, n.y, r, 0, Math.PI * 2);
      if (n.ghost || n.ring || st === 'draft') {
        ctx.fillStyle = BG; ctx.fill(); ctx.strokeStyle = c; ctx.lineWidth = 1.1 * px;
        if (n.ghost || st === 'draft') ctx.setLineDash([2 * px, 2 * px]);
        ctx.stroke(); ctx.setLineDash([]);
      } else {
        ctx.fillStyle = c; ctx.fill();
        if (st === 'approved' && view === 'vault') { ctx.globalAlpha *= 0.18; ctx.beginPath(); ctx.arc(n.x, n.y, r * 2.2, 0, Math.PI * 2); ctx.fill(); }
      }
      if (n === sel) { ctx.globalAlpha = 1; ctx.strokeStyle = TEXT; ctx.lineWidth = 1.4 * px; ctx.beginPath(); ctx.arc(n.x, n.y, r + 3.5 * px, 0, Math.PI * 2); ctx.stroke(); }
    }
    // Labels
    ctx.globalAlpha = 1;
    const zoom = T.k / fitK;
    const ranked = [...G.nodes].filter((n) => !n.ghost).sort((a, b) => (b.prominence || 0) - (a.prominence || 0) || b.importance - a.importance);
    const budget = LB.labelBudget(view === 'public' ? 14 : 10, zoom, ranked.length);
    const show = new Set(ranked.slice(0, budget));
    if (focus) { show.add(focus); near.forEach((m) => show.add(m)); }
    if (sel) show.add(sel);
    const cands = [], obstacles = [];
    for (const n of G.nodes) {
      const s = scr(n); const r = Math.max(n.r * T.k, 1.4);
      obstacles.push({ x: s.x, y: s.y, r });
      if (!show.has(n)) continue;
      const strong = n === focus || n === sel;
      cands.push({ item: n, text: n.label, x: s.x, y: s.y, r, forced: !!(focus && (n === focus || near.has(n))) || n === sel, priority: (strong ? 10 : 0) + n.importance, font: `${n.ghost ? 'italic ' : ''}${strong ? 500 : 400} ${strong ? 13 : 11.5}px system-ui, sans-serif` });
    }
    const placed = LB.placeLabels(cands, measure, { height: 15, gap: 4, margin: 5, viewport: { w: W, h: H }, max: 300, obstacles });
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.lineJoin = 'round';
    for (const p of placed) {
      const n = p.candidate.item;
      ctx.font = p.candidate.font; ctx.textAlign = p.align; ctx.textBaseline = p.baseline;
      ctx.globalAlpha = n === focus || n === sel ? 1 : 0.75;
      ctx.lineWidth = 3; ctx.strokeStyle = BG; ctx.strokeText(n.label, p.tx, p.ty);
      ctx.fillStyle = n.ghost ? '#a39d92' : TEXT; ctx.fillText(n.label, p.tx, p.ty);
    }
    ctx.globalAlpha = 1;
  }

  function centreOn(sel) {
    const n = G.nodes.find((m) => m.item && m.item.type === sel.type && m.item.i === sel.i);
    if (!n) return;
    const k = Math.max(T.k, fitK * 1.6);
    T = { k, x: W / 2 - n.x * k, y: H / 2 - n.y * k };
  }

  const local = (e) => { const r = canvas.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  const pick = (p) => {
    let best = null, bd = Infinity;
    for (const n of G.nodes) { const s = scr(n); const d = Math.hypot(s.x - p.x, s.y - p.y); if (d < Math.max(n.r * T.k + 5, 9) && d < bd) { best = n; bd = d; } }
    return best;
  };
  let pan = null, moved = 0;
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    const p = local(e);
    const f = Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0022));
    const k = Math.max(fitK * 0.4, Math.min(fitK * 10, T.k * f));
    T = L.zoomAt(T, k / T.k, p.x, p.y, 0, Infinity);
    draw();
  }, { passive: false });
  canvas.addEventListener('pointerdown', (e) => { pan = local(e); moved = 0; canvas.setPointerCapture(e.pointerId); });
  canvas.addEventListener('pointermove', (e) => {
    const p = local(e);
    if (pan) { moved += Math.abs(p.x - pan.x) + Math.abs(p.y - pan.y); if (moved > 3) { T = { ...T, x: T.x + p.x - pan.x, y: T.y + p.y - pan.y }; draw(); } pan = p; return; }
    const n = pick(p);
    if (n !== hovered) { hovered = n; canvas.style.cursor = n ? 'pointer' : 'grab'; draw(); }
  });
  canvas.addEventListener('pointerup', (e) => {
    const wasClick = moved < 5;
    pan = null;
    if (!wasClick) return;
    const n = pick(local(e));
    if (n && n.item) select({ type: n.item.type, i: n.item.i });
  });
  canvas.addEventListener('pointerleave', () => { if (hovered) { hovered = null; draw(); } });
  document.querySelectorAll('[data-view]').forEach((b) => b.addEventListener('click', () => {
    view = b.dataset.view;
    document.querySelectorAll('[data-view]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    $('showUnresolved').disabled = view === 'public';
    buildGraph();
  }));
  $('showUnresolved').addEventListener('change', buildGraph);
  $('fit').addEventListener('click', fit);
  window.addEventListener('resize', fit);

  function renderAll() { renderSummary(); renderList(); renderEditor(); }

  load().catch((e) => alertInline(e.message));
})();
