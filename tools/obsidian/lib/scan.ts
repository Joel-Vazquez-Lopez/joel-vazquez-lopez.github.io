/**
 * Read-only vault walker.
 *
 * - Uses only read operations (readdir, lstat, readFile). Nothing is ever
 *   written inside the vault.
 * - Does not follow symbolic links, so it cannot escape the vault.
 * - Skips dot-folders (.obsidian, .trash, .git …), node_modules and any
 *   explicitly excluded vault-relative folders.
 */
import { lstat, readdir, readFile } from 'node:fs/promises';
import path from 'node:path';

export interface ScannedNote {
  path: string;
  raw: string;
}

export interface ScanResult {
  notes: ScannedNote[];
  /** Vault-relative POSIX paths of non-Markdown files (used only to resolve links). */
  attachments: string[];
  folders: string[];
  skippedSymlinks: number;
}

export interface ScanOptions {
  /** Vault-relative folders to skip entirely (e.g. "Private", "Journal"). */
  exclude?: string[];
  /** Absolute directories to skip (e.g. this repository, if nested in the vault). */
  excludeAbsolute?: string[];
}

const SKIP_NAMES = new Set(['node_modules']);

export async function scanVault(root: string, options: ScanOptions = {}): Promise<ScanResult> {
  const exclude = (options.exclude ?? []).map((p) => p.replace(/^\/+|\/+$/g, '').toLowerCase()).filter(Boolean);
  const excludeAbs = (options.excludeAbsolute ?? []).map((p) => path.resolve(p));
  const result: ScanResult = { notes: [], attachments: [], folders: [], skippedSymlinks: 0 };

  const isExcluded = (rel: string, abs: string) => {
    const lower = rel.toLowerCase();
    if (exclude.some((ex) => lower === ex || lower.startsWith(`${ex}/`))) return true;
    return excludeAbs.some((ex) => abs === ex || abs.startsWith(ex + path.sep));
  };

  const walk = async (absDir: string, relDir: string): Promise<void> => {
    const entries = await readdir(absDir, { withFileTypes: true });
    entries.sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of entries) {
      if (entry.name.startsWith('.') || SKIP_NAMES.has(entry.name)) continue;
      const abs = path.join(absDir, entry.name);
      const rel = relDir ? `${relDir}/${entry.name}` : entry.name;
      const info = await lstat(abs);
      if (info.isSymbolicLink()) {
        result.skippedSymlinks++;
        continue;
      }
      if (isExcluded(rel, abs)) continue;
      if (info.isDirectory()) {
        result.folders.push(rel);
        await walk(abs, rel);
      } else if (info.isFile()) {
        if (/\.md$/i.test(entry.name)) {
          result.notes.push({ path: rel, raw: await readFile(abs, 'utf8') });
        } else {
          result.attachments.push(rel);
        }
      }
    }
  };

  await walk(root, '');
  return result;
}
