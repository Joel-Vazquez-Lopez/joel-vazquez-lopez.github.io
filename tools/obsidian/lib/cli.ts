/**
 * Shared command-line handling and safety guards for the Obsidian tools.
 *
 * The vault path is only ever supplied locally: `--vault <path>` or the
 * OBSIDIAN_VAULT environment variable. It is never stored in the repository.
 */
import { realpathSync, statSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { connectedComponents, degrees, louvain, pagerank, type WeightedEdge } from './analysis.ts';
import { buildVaultGraph } from './graph.ts';
import { scanVault } from './scan.ts';
import type { GraphAnalysis, VaultGraph } from './types.ts';

export const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');

export class UsageError extends Error {}

const isInside = (child: string, parent: string) => {
  const rel = path.relative(parent, child);
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
};

const real = (p: string) => {
  // Resolve symlinks for existing paths; for new paths, resolve the nearest existing parent.
  let current = path.resolve(p);
  const tail: string[] = [];
  while (!existsSync(current)) {
    tail.unshift(path.basename(current));
    const parent = path.dirname(current);
    if (parent === current) break;
    current = parent;
  }
  return path.join(realpathSync(current), ...tail);
};

export interface CommonArgs {
  vault: string;
  exclude: string[];
  values: Record<string, string | boolean | string[] | undefined>;
}

export function parseCommonArgs(
  extra: Record<string, { type: 'string' | 'boolean'; short?: string; multiple?: boolean }> = {},
): CommonArgs {
  const { values } = parseArgs({
    options: {
      vault: { type: 'string', short: 'v' },
      exclude: { type: 'string', multiple: true },
      help: { type: 'boolean', short: 'h' },
      ...extra,
    },
    allowPositionals: false,
  });
  const raw = (values.vault as string | undefined) ?? process.env.OBSIDIAN_VAULT;
  if (values.help) throw new UsageError('help');
  if (!raw) throw new UsageError('No vault given. Pass --vault <path> or set OBSIDIAN_VAULT.');
  const vault = resolveVault(raw);
  const exclude = [
    ...((values.exclude as string[] | undefined) ?? []),
    ...(process.env.OBSIDIAN_EXCLUDE ?? '').split(',').map((s) => s.trim()),
  ].filter(Boolean);
  return { vault, exclude, values: values as CommonArgs['values'] };
}

export function resolveVault(input: string): string {
  const expanded = input.replace(/^~(?=$|\/)/, process.env.HOME ?? '~');
  let vault: string;
  try {
    vault = realpathSync(path.resolve(expanded));
  } catch {
    throw new UsageError('The vault path does not exist.');
  }
  if (!statSync(vault).isDirectory()) throw new UsageError('The vault path is not a directory.');
  if (isInside(vault, real(REPO_ROOT))) {
    throw new UsageError(
      'Refusing to read a vault located inside the website repository. Keep the vault outside the repository.',
    );
  }
  return vault;
}

/** Outputs must never land inside the vault (the tools are strictly read-only there). */
export function assertOutsideVault(output: string, vault: string) {
  if (isInside(real(output), vault)) throw new UsageError('Refusing to write inside the vault: the tools are read-only.');
}

/** Private artefacts must never land inside the repository (and therefore never in git or the build). */
export function assertOutsideRepo(output: string) {
  if (isInside(real(output), real(REPO_ROOT))) {
    throw new UsageError('Refusing to write private output inside the website repository. Choose a path outside it.');
  }
}

export async function loadVault(vault: string, exclude: string[]): Promise<VaultGraph> {
  const repo = real(REPO_ROOT);
  // If the repository happens to live inside the vault, never scan it as notes.
  const excludeAbsolute = isInside(repo, vault) ? [repo] : [];
  const scan = await scanVault(vault, { exclude, excludeAbsolute });
  return buildVaultGraph(scan);
}

export function analyse(n: number, edges: WeightedEdge[]): GraphAnalysis {
  const { inDegree, outDegree, degree } = degrees(n, edges);
  const components = connectedComponents(n, edges);
  const communities = louvain(n, edges);
  return {
    inDegree,
    outDegree,
    degree,
    pagerank: pagerank(n, edges),
    component: components.component,
    componentSizes: components.sizes,
    community: communities.community,
    communitySizes: communities.sizes,
    modularity: communities.modularity,
  };
}

export const vaultEdges = (graph: VaultGraph): WeightedEdge[] =>
  graph.edges.map((e) => ({ source: e.source, target: e.target, weight: 1 }));

export async function run(main: () => Promise<void>, usage: string) {
  try {
    await main();
  } catch (error) {
    if (error instanceof UsageError) {
      if (error.message !== 'help') console.error(`Error: ${error.message}\n`);
      console.error(usage);
      process.exitCode = error.message === 'help' ? 0 : 2;
      return;
    }
    // Never print stack traces that might include vault paths in messages from fs.
    const message = error instanceof Error ? error.message : String(error);
    console.error(`Error: ${message.replace(/'[^']*'/g, "'<path>'")}`);
    process.exitCode = 1;
  }
}
