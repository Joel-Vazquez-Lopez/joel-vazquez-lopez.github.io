/* Private vault preview viewer. Runs offline from a local file; no network access.
 * Layout and label placement come from the website's shared modules
 * (window.GraphLayout, window.GraphLabels), inlined by preview.ts. */
(function () {
  'use strict';
  const V = window.__VAULT__;
  const L = window.GraphLayout;
  const LB = window.GraphLabels;
  const $ = (id) => document.getElementById(id);
  const canvas = $('canvas');
  const ctx = canvas.getContext('2d');
  // The website's restrained community palette (tokens.css), then neutral.
  const PALETTE = ['#a99cf0', '#74c2b4', '#ddb36c', '#86a8dc', '#c79bb8', '#a7bf8a', '#d6c6a5', '#8f9bb0'];
  const NEUTRAL = '#6f6a62';
  const BG = '#0c0b0a';
  const TEXT = '#ece6dc';
  const PRESET = L.LAYOUT_PRESETS.preview;
  const FONT = 'system-ui, -apple-system, sans-serif';
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // ── Data: notes ───────────────────────────────────────────────────
  const n = V.notes.length;
  const rankOrder = V.notes.map((_, i) => i).sort((a, b) => V.notes[b].pr - V.notes[a].pr);
  const rankOf = new Array(n);
  rankOrder.forEach((idx, r) => (rankOf[idx] = r));
  const maxPr = Math.max(...V.notes.map((x) => x.pr), 1e-9);
  const noteNodes = V.notes.map((x, i) => {
    // Importance: PageRank (relative) blended with rank, so hierarchy is clear but not winner-take-all.
    const importance = Math.min(1, 0.6 * Math.sqrt(x.pr / maxPr) + 0.4 * (1 - rankOf[i] / Math.max(n - 1, 1)));
    return { ...x, key: `n${i}`, idx: i, ghost: false, label: x.t, importance, degree: x.d, rank: rankOf[i], r: L.radiusFor(importance, PRESET) };
  });
  const noteLinks = V.edges.map(([s, t]) => ({ s, t }));

  // ── Data: unresolved targets (ghosts) ─────────────────────────────
  const ghostNodes = V.unresolved.map((u, i) => {
    const importance = Math.min(0.5, 0.12 * u.s.length);
    return { key: `u${i}`, idx: n + i, ghost: true, label: u.t, t: u.t, sources: u.s, importance, degree: u.s.length, rank: Infinity, r: L.radiusFor(importance, PRESET, true) };
  });
  const ghostLinks = ghostNodes.flatMap((g) => g.sources.map((s) => ({ s, t: g.idx, ghost: true })));
  $('unresolvedCount').textContent = `(${ghostNodes.length})`;

  // ── Data: public export view ──────────────────────────────────────
  const pubIndex = new Map(V.public.nodes.map((x, i) => [x.id, i]));
  const pubNodes = V.public.nodes.map((x, i) => ({
    ...x, key: `p${i}`, idx: i, ghost: false, c: x.community, importance: ((x.weight || 1) - 1) / 4, degree: 0, rank: i,
  }));
  const pubLinks = V.public.edges.map((e) => ({ s: pubIndex.get(e.source), t: pubIndex.get(e.target), relation: e.relation }));
  pubLinks.forEach((l) => { pubNodes[l.s].degree++; pubNodes[l.t].degree++; });
  [...pubNodes].sort((a, b) => b.importance - a.importance || b.degree - a.degree).forEach((p, r) => (p.rank = r));
  pubNodes.forEach((p) => (p.r = L.radiusFor(p.importance, PRESET)));

  const folders = [...new Set(V.notes.map((x) => x.f.split('/')[0] || '(root)'))];
  $('stats').textContent = `${V.stats.notes} notes · ${V.stats.edges} links · ${V.stats.components} component${V.stats.components === 1 ? '' : 's'} · ${V.stats.communities} communities (Q = ${V.stats.modularity}) · ${V.stats.unresolvedTargets} unresolved targets`;
  $('titles').innerHTML = V.notes.slice(0, 5000).map((x) => `<option value="${esc(x.t)}"></option>`).join('');

  // ── State ─────────────────────────────────────────────────────────
  let mode = 'vault';
  let nodes = [], links = [], adj = new Map();
  let sim = null;
  let selected = null, hovered = null;
  let view = { k: 1, x: 0, y: 0 }, fitK = 1, following = true, anim = null;
  let width = 0, height = 0, dpr = 1;
  let drag = null, moved = 0;
  const measureCache = new Map();
  const measure = (text, font) => {
    const key = font + '|' + text;
    if (!measureCache.has(key)) { ctx.font = font; measureCache.set(key, ctx.measureText(text).width); }
    return measureCache.get(key);
  };

  const colourOf = (d) => {
    if (d.ghost) return NEUTRAL;
    const by = $('colour').value;
    if (mode === 'public') return by === 'approval' ? PALETTE[0] : PALETTE[d.c] || NEUTRAL;
    if (by === 'community') return PALETTE[d.c] || NEUTRAL;
    if (by === 'component') return PALETTE[d.k] || NEUTRAL;
    if (by === 'folder') return PALETTE[folders.indexOf(d.f.split('/')[0] || '(root)') % PALETTE.length];
    return d.pub ? PALETTE[0] : NEUTRAL;
  };

  function build() {
    const prev = new Set(nodes.map((d) => d.key));
    let ns, ls;
    if (mode === 'public') {
      ns = pubNodes; ls = pubLinks;
    } else {
      ns = noteNodes.slice(); ls = noteLinks.slice();
      if ($('unresolved').checked) { ns = ns.concat(ghostNodes); ls = ls.concat(ghostLinks); }
    }
    const byIdx = new Map(ns.map((d) => [d.idx, d]));
    adj = new Map(ns.map((d) => [d, new Set()]));
    let linkObjs = ls.map((l) => ({ source: byIdx.get(l.s), target: byIdx.get(l.t), ghost: !!l.ghost, relation: l.relation })).filter((l) => l.source && l.target);
    linkObjs.forEach((l) => { adj.get(l.source).add(l.target); adj.get(l.target).add(l.source); });
    if ($('hideIsolated').checked) {
      ns = ns.filter((d) => adj.get(d).size > 0);
      const keep = new Set(ns);
      linkObjs = linkObjs.filter((l) => keep.has(l.source) && keep.has(l.target));
    }
    nodes = ns; links = linkObjs;
    // Keep positions when toggling layers so the map does not jump; place new nodes next to a neighbour.
    const fresh = nodes.filter((d) => !prev.has(d.key) || !Number.isFinite(d.x));
    const fullRestart = fresh.length === nodes.length;
    if (fullRestart) L.seedPositions(nodes);
    else fresh.forEach((d) => {
      const anchor = [...adj.get(d)].find((m) => Number.isFinite(m.x));
      d.x = (anchor ? anchor.x : 0) + (Math.random() - 0.5) * 24;
      d.y = (anchor ? anchor.y : 0) + (Math.random() - 0.5) * 24;
      d.vx = d.vy = 0;
    });

    if (sim) sim.stop();
    sim = d3.forceSimulation(nodes).alphaDecay(0.025).stop();
    L.applyForces(sim, links, PRESET);
    sim.alpha(fullRestart ? 1 : 0.5);
    for (let i = 0; i < (reduced ? 400 : fullRestart ? 160 : 60); i++) sim.tick();
    following = true;
    view = computeFit();
    legend();
    start();
  }

  function computeFit() {
    const t = L.fitTransform(L.layoutBounds(nodes), { x: 0, y: 0, w: width, h: height }, 48, 3);
    fitK = t.k;
    return t;
  }

  function resize() {
    const rect = canvas.getBoundingClientRect();
    width = rect.width; height = rect.height; dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = width * dpr; canvas.height = height * dpr;
    if (following) view = computeFit();
    draw();
  }

  // ── Loop ──────────────────────────────────────────────────────────
  let running = false;
  function start() {
    if (running) return;
    running = true;
    const frame = (now) => {
      if (!reduced || drag) sim.tick();
      if (anim) {
        const t = Math.min(1, (now - anim.start) / 600);
        view = L.lerpTransform(anim.from, anim.to, 1 - Math.pow(1 - t, 3));
        if (t >= 1) anim = null;
      } else if (following) {
        const fit = computeFit();
        view = reduced ? fit : L.lerpTransform(view, fit, 0.08);
      }
      draw();
      const busy = anim || drag || (!reduced && sim.alpha() > sim.alphaMin());
      if (busy) requestAnimationFrame(frame);
      else running = false;
    };
    requestAnimationFrame(frame);
  }
  const redraw = () => { if (!running) requestAnimationFrame(draw); };

  // ── Drawing ───────────────────────────────────────────────────────
  const toScreen = (d) => ({ x: d.x * view.k + view.x, y: d.y * view.k + view.y });

  function draw() {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = BG;
    ctx.fillRect(0, 0, width, height);
    ctx.setTransform(dpr * view.k, 0, 0, dpr * view.k, dpr * view.x, dpr * view.y);
    const px = 1 / view.k;
    const focus = hovered || selected;
    const near = focus ? adj.get(focus) : null;
    const lit = (d) => !focus || d === focus || near.has(d);

    // Edges: quiet by default; the focused neighbourhood brightens.
    for (const l of links) {
      const on = focus && (l.source === focus || l.target === focus);
      ctx.globalAlpha = focus ? (on ? 0.75 : 0.04) : l.ghost ? 0.14 : 0.2;
      ctx.strokeStyle = on ? colourOf(focus.ghost ? l.source : focus) : TEXT;
      ctx.lineWidth = (on ? 1.2 : 0.7) * px;
      ctx.setLineDash(l.ghost ? [3 * px, 3 * px] : []);
      ctx.beginPath(); ctx.moveTo(l.source.x, l.source.y); ctx.lineTo(l.target.x, l.target.y); ctx.stroke();
    }
    ctx.setLineDash([]);

    const ordered = [...nodes].sort((a, b) => a.importance - b.importance);
    for (const d of ordered) {
      const r = Math.max(d.r, 1.4 * px) * (d === focus ? 1.15 : 1);
      const base = lit(d) ? 1 : 0.13;
      const c = colourOf(d);
      ctx.globalAlpha = base;
      if (d.ghost) {
        // Unresolved targets: small hollow dashed rings, clearly not notes.
        ctx.fillStyle = BG; ctx.beginPath(); ctx.arc(d.x, d.y, r, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = c; ctx.lineWidth = px; ctx.setLineDash([2 * px, 2 * px]); ctx.stroke(); ctx.setLineDash([]);
      } else {
        if (d.importance > 0.7 || d === focus) {
          ctx.globalAlpha = base * (d === focus ? 0.25 : 0.1);
          ctx.fillStyle = c; ctx.beginPath(); ctx.arc(d.x, d.y, r * 2.2, 0, Math.PI * 2); ctx.fill();
          ctx.globalAlpha = base;
        }
        ctx.fillStyle = c; ctx.beginPath(); ctx.arc(d.x, d.y, r, 0, Math.PI * 2); ctx.fill();
      }
      if (d === selected) {
        ctx.globalAlpha = 1; ctx.strokeStyle = TEXT; ctx.lineWidth = 1.3 * px;
        ctx.beginPath(); ctx.arc(d.x, d.y, r + 3 * px, 0, Math.PI * 2); ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;
    if ($('labels').checked || focus) drawLabels(focus, near);
  }

  function drawLabels(focus, near) {
    const zoomRatio = view.k / fitK;
    const noteCount = nodes.filter((d) => !d.ghost).length;
    const budget = focus ? 0 : $('labels').checked ? LB.labelBudget(10, zoomRatio, noteCount) : 0;
    const forced = new Set();
    if (focus) { forced.add(focus); near.forEach((m) => forced.add(m)); }
    if (selected) forced.add(selected);
    const candidates = [], obstacles = [];
    for (const d of nodes) {
      const s = toScreen(d);
      const r = Math.max(d.r * view.k, 1.4);
      obstacles.push({ x: s.x, y: s.y, r });
      const isForced = forced.has(d);
      // Ghost labels only on focus or when zoomed well in.
      if (!isForced && (d.ghost ? zoomRatio < 2.5 : d.rank >= budget)) continue;
      const strong = d === focus || d === selected;
      candidates.push({
        item: d, text: d.label, x: s.x, y: s.y, r, forced: isForced,
        priority: (strong ? 10 : 0) + (d.ghost ? -1 : 0) + d.importance,
        font: `${d.ghost ? 'italic ' : ''}${strong || d.importance > 0.7 ? 500 : 400} ${strong ? 13 : 12}px ${FONT}`,
      });
    }
    const placed = LB.placeLabels(candidates, measure, { height: 15, gap: 4, margin: 5, viewport: { w: width, h: height }, max: 400, obstacles });
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.lineJoin = 'round';
    for (const p of placed) {
      const d = p.candidate.item;
      ctx.font = p.candidate.font; ctx.textAlign = p.align; ctx.textBaseline = p.baseline;
      ctx.globalAlpha = d === focus || d === selected ? 1 : d.ghost ? 0.55 : p.candidate.forced ? 0.9 : 0.72;
      ctx.lineWidth = 3; ctx.strokeStyle = BG; ctx.strokeText(d.label, p.tx, p.ty);
      ctx.fillStyle = d.ghost ? '#a39d92' : TEXT; ctx.fillText(d.label, p.tx, p.ty);
    }
    ctx.globalAlpha = 1;
  }

  function legend() {
    const by = $('colour').value;
    let items = [];
    if (by === 'community' || mode === 'public') {
      const sizes = new Map();
      nodes.forEach((d) => { if (!d.ghost) sizes.set(d.c, (sizes.get(d.c) || 0) + 1); });
      items = [...sizes].sort((a, b) => a[0] - b[0]).slice(0, 8).map(([c, size]) => [PALETTE[c] || NEUTRAL, `community ${c + 1} · ${size}`]);
    } else if (by === 'folder') items = folders.slice(0, 8).map((f, i) => [PALETTE[i % PALETTE.length], f]);
    else if (by === 'approval') items = [[PALETTE[0], 'approved'], [NEUTRAL, 'private']];
    else items = [[PALETTE[0], 'largest component']];
    let html = items.map(([c, t]) => `<span><i style="background:${c}"></i>${esc(t)}</span>`).join('');
    if (mode === 'vault' && $('unresolved').checked) html += '<span><i class="ring"></i>unresolved link (no note)</span>';
    $('legend').innerHTML = html;
  }

  // ── Interaction ───────────────────────────────────────────────────
  const local = (e) => { const r = canvas.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  const toWorld = (p) => ({ x: (p.x - view.x) / view.k, y: (p.y - view.y) / view.k });
  function pick(p) {
    let best = null, bestD = Infinity;
    for (const d of nodes) {
      const s = toScreen(d);
      const dist = Math.hypot(s.x - p.x, s.y - p.y);
      if (dist < Math.max(d.r * view.k + 5, 9) && dist < bestD) { best = d; bestD = dist; }
    }
    return best;
  }
  const clampK = (t) => {
    const k = Math.max(fitK * 0.3, Math.min(fitK * 12, t.k));
    return k === t.k ? t : L.zoomAt(t, k / t.k, width / 2, height / 2, k, k);
  };
  const animateTo = (to) => { anim = { from: view, to, start: performance.now() }; start(); };

  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    const p = local(e);
    following = false; anim = null;
    view = clampK(L.zoomAt(view, Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0022)), p.x, p.y, 0, Infinity));
    redraw();
  }, { passive: false });
  canvas.addEventListener('pointerdown', (e) => {
    const p = local(e);
    moved = 0;
    const d = pick(p);
    drag = d ? { node: d } : { pan: p };
    if (d) { d.fx = d.x; d.fy = d.y; sim.alphaTarget(0.15); start(); }
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', (e) => {
    const p = local(e);
    if (drag) {
      moved += Math.abs(e.movementX) + Math.abs(e.movementY);
      if (drag.node) { const w = toWorld(p); drag.node.fx = w.x; drag.node.fy = w.y; }
      else if (moved > 3) { view = { ...view, x: view.x + p.x - drag.pan.x, y: view.y + p.y - drag.pan.y }; drag.pan = p; following = false; anim = null; redraw(); }
      return;
    }
    const d = pick(p);
    if (d !== hovered) { hovered = d; canvas.style.cursor = d ? 'pointer' : 'grab'; redraw(); }
  });
  const end = (e) => {
    const d = drag && drag.node;
    if (d) { d.fx = null; d.fy = null; sim.alphaTarget(0); }
    const wasClick = moved < 5;
    drag = null;
    if (e.type === 'pointerup' && wasClick) select(d || pick(local(e)));
  };
  canvas.addEventListener('pointerup', end);
  canvas.addEventListener('pointercancel', end);
  canvas.addEventListener('pointerleave', () => { if (!drag && hovered) { hovered = null; redraw(); } });

  $('zoomIn').onclick = () => { following = false; animateTo(clampK(L.zoomAt(view, 1.5, width / 2, height / 2, 0, Infinity))); };
  $('zoomOut').onclick = () => { following = false; animateTo(clampK(L.zoomAt(view, 1 / 1.5, width / 2, height / 2, 0, Infinity))); };
  $('fit').onclick = () => { following = true; animateTo(computeFit()); };
  $('reset').onclick = () => { select(null); nodes.forEach((d) => { d.fx = d.fy = null; }); nodes = []; build(); };
  window.addEventListener('keydown', (e) => {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
    if (e.key === 'f' || e.key === 'F' || e.key === '0') $('fit').click();
    else if (e.key === '+' || e.key === '=') $('zoomIn').click();
    else if (e.key === '-') $('zoomOut').click();
    else if (e.key === 'r' || e.key === 'R') $('reset').click();
    else if (e.key === 'Escape') select(null);
  });

  function centreOn(d) {
    const k = Math.max(view.k, fitK * 1.8);
    following = false;
    animateTo({ k, x: width / 2 - d.x * k, y: height / 2 - d.y * k });
  }

  function select(d, centre) {
    selected = d || null;
    const panel = $('details');
    if (!d) { panel.hidden = true; redraw(); return; }
    panel.hidden = false;
    const nb = [...(adj.get(d) || [])].sort((a, b) => b.importance - a.importance);
    const nbList = nb.slice(0, 80).map((m) => `<li><button data-key="${m.key}" class="${m.ghost ? 'ghost' : ''}">${esc(m.label)}</button>${m.pub ? ' <span class="badge pub">public</span>' : ''}</li>`).join('');
    if (d.ghost) {
      panel.innerHTML = `<h2><em>${esc(d.label)}</em></h2><span class="badge ghost">unresolved link</span>
        <p class="small muted" style="margin-top:8px">No note with this name exists in the vault. Obsidian draws it as a node when “Existing files only” is off. It is never exported and cannot be approved; to publish it, create the note and approve that note.</p>
        <p class="small muted" style="margin-top:8px">Referenced by ${d.sources.length} note(s):</p><ul class="list">${nbList}</ul>`;
    } else if (mode === 'public') {
      panel.innerHTML = `<h2>${esc(d.label)}</h2><span class="badge pub">public · ${esc(d.id)}</span>
        <dl><dt>categories</dt><dd>${esc((d.categories || []).join(', '))}</dd><dt>sections</dt><dd>${esc((d.sections || ['(default)']).join(', '))}</dd>
        <dt>weight</dt><dd>${d.weight}</dd><dt>community</dt><dd>${d.community + 1}</dd>
        ${d.summary ? `<dt>description</dt><dd>${esc(d.summary)}</dd>` : ''}${d.url ? `<dt>url</dt><dd>${esc(d.url)}</dd>` : ''}</dl>
        <p class="small muted">${nb.length} public connection(s)</p><ul class="list">${nbList}</ul>`;
    } else {
      const snippet = `site-publish: true\nsite-title: ${JSON.stringify(d.t)}\nsite-category: concept\nsite-description: ""`;
      panel.innerHTML = `<h2>${esc(d.t)}</h2>${d.pub ? `<span class="badge pub">approved · ${esc(d.pub)}</span>` : '<span class="badge">private</span>'}
        <dl><dt>path</dt><dd>${esc(d.p)}</dd><dt>tags</dt><dd>${esc(d.g.join(', ') || '—')}</dd><dt>aliases</dt><dd>${esc(d.al.join(', ') || '—')}</dd>
        <dt>words</dt><dd>${d.w}</dd><dt>links</dt><dd>${d.o} out · ${d.i} backlinks · ${d.d} neighbours</dd>
        <dt>importance</dt><dd>#${d.rank + 1} of ${n} (PageRank)</dd><dt>community</dt><dd>${d.c + 1}</dd>
        ${Object.keys(d.site).length ? `<dt>site-*</dt><dd>${esc(JSON.stringify(d.site))}</dd>` : ''}</dl>
        ${d.pub ? '' : `<p class="small muted">To approve, add to the note's properties yourself:</p><pre>${esc(snippet)}</pre><button class="copy" id="copy">Copy</button>`}
        <p class="small muted" style="margin-top:8px">${nb.length} neighbour(s)</p><ul class="list">${nbList}</ul>`;
      const copy = $('copy');
      if (copy) copy.onclick = () => navigator.clipboard && navigator.clipboard.writeText(snippet).then(() => (copy.textContent = 'Copied'));
    }
    const byKey = new Map(nodes.map((m) => [m.key, m]));
    panel.querySelectorAll('button[data-key]').forEach((b) => (b.onclick = () => select(byKey.get(b.dataset.key), true)));
    if (centre) centreOn(d);
    redraw();
  }

  $('search').addEventListener('change', (e) => {
    const q = e.target.value.trim().toLowerCase();
    if (!q) return;
    const hit = nodes.find((d) => d.label.toLowerCase() === q) ||
      nodes.find((d) => d.label.toLowerCase().includes(q) || (d.al || []).some((a) => a.toLowerCase().includes(q)) || (d.p || '').toLowerCase().includes(q));
    if (hit) select(hit, true);
  });

  $('view').addEventListener('change', (e) => { mode = e.target.value; selected = hovered = null; $('details').hidden = true; nodes = []; build(); });
  $('colour').addEventListener('change', () => { legend(); redraw(); });
  $('labels').addEventListener('change', redraw);
  $('unresolved').addEventListener('change', build);
  $('hideIsolated').addEventListener('change', build);

  // Candidates + export report
  $('candidates').innerHTML = rankOrder.filter((i) => !V.notes[i].pub).slice(0, 30)
    .map((i) => `<li><button data-i="${i}">${esc(V.notes[i].t)}</button> <span class="muted small">${V.notes[i].d}</span></li>`).join('');
  $('candidates').querySelectorAll('button').forEach((b) => (b.onclick = () => {
    if (mode !== 'vault') { $('view').value = 'vault'; mode = 'vault'; nodes = []; build(); }
    select(noteNodes[+b.dataset.i], true);
  }));
  const P = V.public;
  $('exportReport').innerHTML = `<p>${P.nodes.length} public nodes · ${P.edges.length} public edges</p>` +
    P.errors.map((x) => `<p class="err">✗ ${esc(x)}</p>`).join('') + P.warnings.map((w) => `<p class="warn">• ${esc(w)}</p>`).join('') +
    (P.nodes.length ? '' : '<p class="muted">No notes approved yet. Add <code>site-publish: true</code> to a note’s properties to include it.</p>');

  window.addEventListener('resize', resize);
  const rect = canvas.getBoundingClientRect();
  width = rect.width; height = rect.height; dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = width * dpr; canvas.height = height * dpr;
  build();
})();
