/**
 * Builds the PRIVATE vault graph: resolves wikilinks / Markdown links to notes
 * following Obsidian's rules as closely as practical.
 *
 * Resolution order for a target T written in note N:
 *   1. Path-qualified targets ("folder/Note"): relative to N's folder, then to
 *      the vault root, then any note whose path ends with "/T".
 *   2. Bare names: notes with that file name (case-insensitive); if several,
 *      prefer one in N's folder, then the shortest path (Obsidian's default).
 *   3. Aliases declared in frontmatter.
 *   4. Non-Markdown files (attachments) count as attachment links, not edges.
 * Anything else is an unresolved link (a "ghost" note in Obsidian).
 */
import path from 'node:path';
import { parseNote, type RawLink } from './parse.ts';
import type { ScanResult } from './scan.ts';
import type { UnresolvedTarget, VaultEdge, VaultGraph, VaultNote } from './types.ts';

const stripMd = (p: string) => p.replace(/\.md$/i, '');
const lower = (s: string) => s.normalize('NFC').toLowerCase();

export function buildVaultGraph(scan: ScanResult): VaultGraph {
  const notes: VaultNote[] = [];
  const parsed: Array<{ links: RawLink[]; external: number }> = [];

  const frontmatterKeys = new Set<string>();
  const allTags = new Set<string>();
  let notesWithFrontmatter = 0;
  let frontmatterErrors = 0;
  let notesWithTags = 0;
  let aliasCount = 0;

  for (const scanned of scan.notes) {
    const result = parseNote(scanned.raw);
    const folder = path.posix.dirname(scanned.path);
    const note: VaultNote = {
      index: notes.length,
      path: scanned.path,
      title: path.posix.basename(scanned.path).replace(/\.md$/i, ''),
      folder: folder === '.' ? '' : folder,
      aliases: result.aliases,
      tags: result.tags,
      frontmatter: result.frontmatter,
      frontmatterError: result.frontmatterError,
      wordCount: result.wordCount,
    };
    notes.push(note);
    parsed.push({ links: result.links, external: result.externalLinks });

    const keys = Object.keys(result.frontmatter);
    if (keys.length) notesWithFrontmatter++;
    keys.forEach((k) => frontmatterKeys.add(k));
    if (result.frontmatterError) frontmatterErrors++;
    if (result.tags.length) notesWithTags++;
    result.tags.forEach((t) => allTags.add(t));
    aliasCount += result.aliases.length;
  }

  // Indexes
  const byPath = new Map<string, VaultNote>();
  const byName = new Map<string, VaultNote[]>();
  const byAlias = new Map<string, VaultNote[]>();
  const push = (map: Map<string, VaultNote[]>, key: string, note: VaultNote) => {
    const list = map.get(key);
    if (list) list.push(note);
    else map.set(key, [note]);
  };
  for (const note of notes) {
    byPath.set(lower(stripMd(note.path)), note);
    push(byName, lower(note.title), note);
    for (const alias of note.aliases) push(byAlias, lower(alias), note);
  }
  const attachmentPaths = new Set(scan.attachments.map(lower));
  const attachmentNames = new Set(scan.attachments.map((a) => lower(path.posix.basename(a))));

  let ambiguous = 0;
  let aliasResolved = 0;

  const pick = (candidates: VaultNote[], from: VaultNote): VaultNote => {
    if (candidates.length === 1) return candidates[0]!;
    ambiguous++;
    const sameFolder = candidates.find((c) => c.folder === from.folder);
    if (sameFolder) return sameFolder;
    return [...candidates].sort((a, b) => a.path.length - b.path.length || a.path.localeCompare(b.path))[0]!;
  };

  type Resolution =
    | { type: 'note'; note: VaultNote }
    | { type: 'attachment'; key: string }
    | { type: 'unresolved'; key: string };

  const resolve = (link: RawLink, from: VaultNote): Resolution => {
    const target = link.target.replace(/\\/g, '/').replace(/^\.\//, '');
    const key = lower(stripMd(target));
    const isPathLike = target.includes('/');
    const hasOtherExtension = /\.[a-z0-9]{1,5}$/i.test(target) && !/\.md$/i.test(target);

    if (isPathLike || link.kind === 'markdown') {
      const relative = lower(stripMd(path.posix.normalize(path.posix.join(from.folder, target))));
      const rootRel = lower(stripMd(path.posix.normalize(target.replace(/^\/+/, ''))));
      for (const candidate of [relative, rootRel]) {
        const hit = byPath.get(candidate);
        if (hit) return { type: 'note', note: hit };
        if (attachmentPaths.has(candidate)) return { type: 'attachment', key: candidate };
        const joined = lower(path.posix.join(from.folder, target));
        if (attachmentPaths.has(joined)) return { type: 'attachment', key: joined };
      }
      if (isPathLike) {
        const suffix = `/${rootRel}`;
        const matches = notes.filter((n) => lower(stripMd(n.path)).endsWith(suffix));
        if (matches.length) return { type: 'note', note: pick(matches, from) };
      }
    }

    const name = lower(path.posix.basename(stripMd(target)));
    if (!hasOtherExtension) {
      const named = byName.get(name);
      if (named?.length) return { type: 'note', note: pick(named, from) };
      const aliased = byAlias.get(lower(target));
      if (aliased?.length) {
        aliasResolved++;
        return { type: 'note', note: pick(aliased, from) };
      }
    }
    if (attachmentNames.has(lower(path.posix.basename(target)))) return { type: 'attachment', key: lower(path.posix.basename(target)) };
    return { type: 'unresolved', key };
  };

  const edges = new Map<string, VaultEdge>();
  const unresolvedTargets = new Map<string, UnresolvedTarget>();
  const linkedAttachments = new Set<string>();
  let linkOccurrences = 0;
  let resolvedOccurrences = 0;
  let unresolvedOccurrences = 0;
  let attachmentOccurrences = 0;
  let externalOccurrences = 0;
  let embedOccurrences = 0;

  notes.forEach((from, i) => {
    const { links, external } = parsed[i]!;
    externalOccurrences += external;
    for (const link of links) {
      linkOccurrences++;
      if (link.embed) embedOccurrences++;
      const res = resolve(link, from);
      if (res.type === 'attachment') {
        attachmentOccurrences++;
        linkedAttachments.add(res.key);
        continue;
      }
      if (res.type === 'unresolved') {
        unresolvedOccurrences++;
        let target = unresolvedTargets.get(res.key);
        if (!target) {
          target = { label: stripMd(link.target).trim(), sources: new Map() };
          unresolvedTargets.set(res.key, target);
        }
        target.sources.set(from.index, (target.sources.get(from.index) ?? 0) + 1);
        continue;
      }
      resolvedOccurrences++;
      if (res.note === from) continue; // self-links carry no structure
      const id = `${from.index}>${res.note.index}`;
      let edge = edges.get(id);
      if (!edge) {
        edge = { source: from.index, target: res.note.index, count: 0, kinds: new Set(), properties: new Set() };
        edges.set(id, edge);
      }
      edge.count++;
      edge.kinds.add(link.property ? 'property' : link.embed ? 'embed' : 'body');
      if (link.property) edge.properties.add(link.property);
    }
  });

  return {
    notes,
    edges: [...edges.values()],
    unresolved: [...unresolvedTargets.values()],
    linkedAttachments: linkedAttachments.size,
    folders: scan.folders,
    attachmentCount: scan.attachments.length,
    stats: {
      linkOccurrences,
      resolvedLinkOccurrences: resolvedOccurrences,
      unresolvedLinkOccurrences: unresolvedOccurrences,
      unresolvedDistinctTargets: unresolvedTargets.size,
      attachmentLinkOccurrences: attachmentOccurrences,
      externalLinkOccurrences: externalOccurrences,
      embedOccurrences,
      aliasResolvedOccurrences: aliasResolved,
      ambiguousResolutions: ambiguous,
      notesWithFrontmatter,
      frontmatterErrors,
      distinctFrontmatterKeys: frontmatterKeys.size,
      distinctTags: allTags.size,
      notesWithTags,
      aliasCount,
      skippedSymlinks: scan.skippedSymlinks,
    },
  };
}
