/**
 * External approval manifest: the reviewed list of what may be published.
 *
 * It lives OUTSIDE the repository and outside the vault (default
 * ~/.config/obsidian-site/approvals.json, or OBSIDIAN_MANIFEST / --manifest),
 * because its keys are private vault paths and unresolved link names. The
 * website never reads it; only `obsidian:export` does, and the export emits
 * nothing but the approved public values.
 *
 * Nothing is approved unless an entry says `"publish": true`. An entry may
 * exist as a draft (publish absent) or as an explicit "no" (publish: false).
 */
import { mkdirSync, readFileSync, renameSync, writeFileSync, existsSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { NodeStatus, RelationKind, SectionKey } from '../../../src/lib/graph/types.ts';

export interface ManifestEntry {
  /** Only `true` publishes. */
  publish?: boolean;
  /** Stable public id; frozen at first approval so links and positions survive renames. */
  id?: string;
  title?: string;
  description?: string;
  /** Category keys from src/data/graph/categories.json; the first is primary. */
  categories?: string[];
  /** Aspects: research, publications, projects, knowledge, education, personal. */
  sections?: SectionKey[];
  /** Manual professional prominence 0–3 (independent of topology). */
  prominence?: number;
  url?: string;
  tags?: string[];
  status?: NodeStatus;
  /** Extra related-to links to public ids (curated papers, repositories…). */
  links?: string[];
  /** Typed links to public ids. */
  relations?: Partial<Record<RelationKind, string[]>>;
  /** Public ids whose genuine connection to this node must NOT be published. */
  omitLinks?: string[];
  /** Private reviewer note; never exported. */
  note?: string;
}

export interface Manifest {
  version: 1;
  /** Keyed by vault-relative note path. PRIVATE. */
  notes: Record<string, ManifestEntry>;
  /** Keyed by unresolved link target as written. PRIVATE. */
  unresolved: Record<string, ManifestEntry>;
}

export const emptyManifest = (): Manifest => ({ version: 1, notes: {}, unresolved: {} });

/** Matching key for unresolved targets (case- and whitespace-insensitive). */
export const unresolvedKey = (label: string) => label.trim().replace(/\s+/g, ' ').toLowerCase();

export function defaultManifestPath(): string {
  if (process.env.OBSIDIAN_MANIFEST) return path.resolve(process.env.OBSIDIAN_MANIFEST);
  const base = process.env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config');
  return path.join(base, 'obsidian-site', 'approvals.json');
}

const ENTRY_KEYS = new Set([
  'publish', 'id', 'title', 'description', 'categories', 'sections', 'prominence', 'url', 'tags', 'status',
  'links', 'relations', 'omitLinks', 'note',
]);

/** Validate shape and drop unknown keys. Throws on malformed input. */
export function normaliseManifest(raw: unknown): Manifest {
  if (!raw || typeof raw !== 'object') throw new Error('Manifest must be a JSON object.');
  const r = raw as Record<string, unknown>;
  if (r.version !== undefined && r.version !== 1) throw new Error(`Unsupported manifest version ${String(r.version)}.`);
  const clean = (group: unknown, name: string): Record<string, ManifestEntry> => {
    if (group === undefined) return {};
    if (!group || typeof group !== 'object' || Array.isArray(group)) throw new Error(`Manifest "${name}" must be an object.`);
    const out: Record<string, ManifestEntry> = {};
    for (const [key, value] of Object.entries(group as Record<string, unknown>)) {
      if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error(`Manifest entry in "${name}" must be an object.`);
      const entry = Object.fromEntries(Object.entries(value).filter(([k]) => ENTRY_KEYS.has(k))) as ManifestEntry;
      if (entry.publish !== undefined && typeof entry.publish !== 'boolean') throw new Error(`"publish" must be true or false.`);
      for (const k of ['categories', 'sections', 'tags', 'links', 'omitLinks'] as const) {
        const v = entry[k];
        if (v !== undefined && (!Array.isArray(v) || v.some((x) => typeof x !== 'string'))) throw new Error(`"${k}" must be a list of strings.`);
      }
      if (entry.prominence !== undefined && (typeof entry.prominence !== 'number' || entry.prominence < 0 || entry.prominence > 3)) {
        throw new Error(`"prominence" must be a number from 0 to 3.`);
      }
      out[key] = entry;
    }
    return out;
  };
  return { version: 1, notes: clean(r.notes, 'notes'), unresolved: clean(r.unresolved, 'unresolved') };
}

export function loadManifest(file: string): Manifest {
  if (!existsSync(file)) return emptyManifest();
  return normaliseManifest(JSON.parse(readFileSync(file, 'utf8')));
}

/** Atomic, owner-only write. Callers must have checked the location is outside the repo and vault. */
export function saveManifest(file: string, manifest: Manifest) {
  mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  const tmp = `${file}.${process.pid}.tmp`;
  const sortKeys = (o: Record<string, ManifestEntry>) => Object.fromEntries(Object.entries(o).sort(([a], [b]) => a.localeCompare(b)));
  const body = { version: 1, notes: sortKeys(manifest.notes), unresolved: sortKeys(manifest.unresolved) };
  writeFileSync(tmp, JSON.stringify(body, null, 2) + '\n', { mode: 0o600 });
  renameSync(tmp, file);
}
