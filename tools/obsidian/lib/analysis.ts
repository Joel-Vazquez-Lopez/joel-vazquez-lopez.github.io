/**
 * Graph topology: degrees, PageRank, connected components and Louvain
 * communities. Generic over any node count + edge list, so the same code
 * analyses the private vault graph and the public subgraph.
 */

export interface WeightedEdge {
  source: number;
  target: number;
  weight: number;
}

/** Connected components on the undirected graph, numbered by size (0 = largest). */
export function connectedComponents(n: number, edges: WeightedEdge[]): { component: Int32Array; sizes: number[] } {
  const parent = Int32Array.from({ length: n }, (_, i) => i);
  const find = (x: number): number => {
    while (parent[x] !== x) {
      parent[x] = parent[parent[x]!]!;
      x = parent[x]!;
    }
    return x;
  };
  for (const { source, target } of edges) {
    const a = find(source);
    const b = find(target);
    if (a !== b) parent[Math.max(a, b)] = Math.min(a, b);
  }
  return renumberBySize(Int32Array.from({ length: n }, (_, i) => find(i)));
}

/** Relabel group ids 0..k-1 by descending size (ties: lowest member index). */
function renumberBySize(labels: Int32Array): { component: Int32Array; sizes: number[] } {
  const members = new Map<number, number[]>();
  labels.forEach((label, i) => {
    const list = members.get(label);
    if (list) list.push(i);
    else members.set(label, [i]);
  });
  const groups = [...members.values()].sort((a, b) => b.length - a.length || a[0]! - b[0]!);
  const out = new Int32Array(labels.length);
  groups.forEach((group, id) => group.forEach((i) => (out[i] = id)));
  return { component: out, sizes: groups.map((g) => g.length) };
}

/** PageRank on the directed graph with uniform teleport and dangling redistribution. */
export function pagerank(n: number, edges: WeightedEdge[], damping = 0.85, iterations = 100): Float64Array {
  if (n === 0) return new Float64Array();
  const outWeight = new Float64Array(n);
  for (const e of edges) outWeight[e.source]! += e.weight;
  let rank = new Float64Array(n).fill(1 / n);
  for (let iter = 0; iter < iterations; iter++) {
    const next = new Float64Array(n);
    let dangling = 0;
    for (let i = 0; i < n; i++) if (outWeight[i] === 0) dangling += rank[i]!;
    const base = (1 - damping) / n + (damping * dangling) / n;
    next.fill(base);
    for (const e of edges) next[e.target]! += (damping * rank[e.source]! * e.weight) / outWeight[e.source]!;
    let delta = 0;
    for (let i = 0; i < n; i++) delta += Math.abs(next[i]! - rank[i]!);
    rank = next;
    if (delta < 1e-10) break;
  }
  return rank;
}

/**
 * Louvain community detection (Blondel et al. 2008) on the undirected,
 * weighted graph. Deterministic: nodes are visited in index order.
 */
export function louvain(n: number, edges: WeightedEdge[]): { community: Int32Array; sizes: number[]; modularity: number } {
  // Symmetric adjacency; self-loops stored as 2w so that k_i = Σ_j A_ij.
  let adj: Array<Map<number, number>> = Array.from({ length: n }, () => new Map());
  for (const { source, target, weight } of edges) {
    if (source === target) {
      adj[source]!.set(source, (adj[source]!.get(source) ?? 0) + 2 * weight);
    } else {
      adj[source]!.set(target, (adj[source]!.get(target) ?? 0) + weight);
      adj[target]!.set(source, (adj[target]!.get(source) ?? 0) + weight);
    }
  }

  let membership = Int32Array.from({ length: n }, (_, i) => i);
  const m2 = adj.reduce((sum, row) => sum + [...row.values()].reduce((s, w) => s + w, 0), 0);
  if (m2 === 0) {
    const { component, sizes } = renumberBySize(membership);
    return { community: component, sizes, modularity: 0 };
  }

  for (let level = 0; level < 32; level++) {
    const size = adj.length;
    const k = adj.map((row) => [...row.values()].reduce((s, w) => s + w, 0));
    const comm = Int32Array.from({ length: size }, (_, i) => i);
    const tot = Float64Array.from(k);
    let movedAny = false;

    for (let pass = 0; pass < 100; pass++) {
      let moved = false;
      for (let i = 0; i < size; i++) {
        const ki = k[i]!;
        if (ki === 0) continue;
        const current = comm[i]!;
        const links = new Map<number, number>();
        for (const [j, w] of adj[i]!) {
          if (j === i) continue;
          links.set(comm[j]!, (links.get(comm[j]!) ?? 0) + w);
        }
        tot[current]! -= ki;
        let best = current;
        let bestGain = (links.get(current) ?? 0) - (tot[current]! * ki) / m2;
        for (const [c, w] of links) {
          const gain = w - (tot[c]! * ki) / m2;
          if (gain > bestGain + 1e-12) {
            bestGain = gain;
            best = c;
          }
        }
        tot[best]! += ki;
        if (best !== current) {
          comm[i] = best;
          moved = true;
          movedAny = true;
        }
      }
      if (!moved) break;
    }
    if (!movedAny) break;

    // Aggregate communities into super-nodes.
    const remap = new Map<number, number>();
    comm.forEach((c) => {
      if (!remap.has(c)) remap.set(c, remap.size);
    });
    membership = membership.map((c) => remap.get(comm[c]!)!);
    const next: Array<Map<number, number>> = Array.from({ length: remap.size }, () => new Map());
    adj.forEach((row, i) => {
      const ci = remap.get(comm[i]!)!;
      for (const [j, w] of row) {
        const cj = remap.get(comm[j]!)!;
        next[ci]!.set(cj, (next[ci]!.get(cj) ?? 0) + w);
      }
    });
    adj = next;
  }

  // Modularity of the final partition: Σ_c (A_cc / 2m − (tot_c / 2m)²)
  let modularity = 0;
  adj.forEach((row, c) => {
    const internal = row.get(c) ?? 0;
    const total = [...row.values()].reduce((s, w) => s + w, 0);
    modularity += internal / m2 - (total / m2) ** 2;
  });

  const { component, sizes } = renumberBySize(membership);
  return { community: component, sizes, modularity };
}

/** Degrees: in/out on directed edges, and distinct undirected neighbours. */
export function degrees(n: number, edges: WeightedEdge[]) {
  const inDegree = new Int32Array(n);
  const outDegree = new Int32Array(n);
  const neighbours: Array<Set<number>> = Array.from({ length: n }, () => new Set());
  for (const { source, target } of edges) {
    outDegree[source]!++;
    inDegree[target]!++;
    neighbours[source]!.add(target);
    neighbours[target]!.add(source);
  }
  return { inDegree, outDegree, degree: Int32Array.from(neighbours, (s) => s.size) };
}

/** Map a score to a 1–5 importance weight by rank quantile. */
export function importanceWeights(scores: ArrayLike<number>): number[] {
  const n = scores.length;
  const order = Array.from({ length: n }, (_, i) => i).sort((a, b) => scores[b]! - scores[a]! || a - b);
  const weights = new Array<number>(n).fill(1);
  const cut = [0.05, 0.2, 0.5, 0.8]; // top 5% → 5, next 15% → 4, next 30% → 3, next 30% → 2, rest → 1
  order.forEach((node, rank) => {
    const q = n <= 1 ? 0 : rank / n;
    weights[node] = q < cut[0]! ? 5 : q < cut[1]! ? 4 : q < cut[2]! ? 3 : q < cut[3]! ? 2 : 1;
  });
  return weights;
}

/** Summary helpers for aggregate reporting. */
export function distribution(values: ArrayLike<number>) {
  const sorted = Array.from(values).sort((a, b) => a - b);
  const n = sorted.length;
  if (n === 0) return { mean: 0, median: 0, p90: 0, max: 0 };
  const at = (q: number) => sorted[Math.min(n - 1, Math.floor(q * (n - 1)))]!;
  return { mean: sorted.reduce((s, v) => s + v, 0) / n, median: at(0.5), p90: at(0.9), max: sorted[n - 1]! };
}

export function gini(values: ArrayLike<number>): number {
  const sorted = Array.from(values).sort((a, b) => a - b);
  const n = sorted.length;
  const sum = sorted.reduce((s, v) => s + v, 0);
  if (n === 0 || sum === 0) return 0;
  let acc = 0;
  sorted.forEach((v, i) => (acc += (2 * (i + 1) - n - 1) * v));
  return acc / (n * sum);
}
