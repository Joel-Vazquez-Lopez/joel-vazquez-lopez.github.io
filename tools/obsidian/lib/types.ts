/**
 * PRIVATE vault-graph model.
 *
 * These structures hold note titles, paths and metadata from the local vault.
 * They exist only in memory inside the local tools (and in the private preview
 * file written outside the repository). They must never be written into the
 * repository or into the production build. The only thing that crosses into
 * the website is the sanitised output of `lib/public.ts`.
 */

export type LinkKind = 'body' | 'embed' | 'property';

export interface VaultNote {
  /** Dense numeric index, stable for one run only. */
  index: number;
  /** Vault-relative POSIX path including extension. PRIVATE. */
  path: string;
  /** File name without extension (Obsidian's note title). */
  title: string;
  /** Vault-relative folder ('' for the root). PRIVATE. */
  folder: string;
  aliases: string[];
  /** Frontmatter and inline tags, normalised to lowercase without '#'. */
  tags: string[];
  frontmatter: Record<string, unknown>;
  frontmatterError: boolean;
  wordCount: number;
}

export interface VaultEdge {
  source: number;
  target: number;
  /** Number of link occurrences source → target. */
  count: number;
  kinds: Set<LinkKind>;
  /** Frontmatter property names that produced this edge (for typed relations). */
  properties: Set<string>;
}

/**
 * A link target that matches no note or attachment (Obsidian shows these as
 * "unresolved"/ghost nodes when "Existing files only" is off). PRIVATE.
 */
export interface UnresolvedTarget {
  /** The target as first written (anchors and display text removed). */
  label: string;
  /** Referencing notes → number of link occurrences. */
  sources: Map<number, number>;
}

export interface VaultGraph {
  notes: VaultNote[];
  edges: VaultEdge[];
  unresolved: UnresolvedTarget[];
  /** Distinct attachments that are linked or embedded from notes. */
  linkedAttachments: number;
  folders: string[];
  attachmentCount: number;
  stats: {
    linkOccurrences: number;
    resolvedLinkOccurrences: number;
    unresolvedLinkOccurrences: number;
    unresolvedDistinctTargets: number;
    attachmentLinkOccurrences: number;
    externalLinkOccurrences: number;
    embedOccurrences: number;
    aliasResolvedOccurrences: number;
    ambiguousResolutions: number;
    notesWithFrontmatter: number;
    frontmatterErrors: number;
    distinctFrontmatterKeys: number;
    distinctTags: number;
    notesWithTags: number;
    aliasCount: number;
    skippedSymlinks: number;
  };
}

export interface GraphAnalysis {
  inDegree: Int32Array;
  outDegree: Int32Array;
  /** Undirected degree (distinct neighbours). */
  degree: Int32Array;
  pagerank: Float64Array;
  component: Int32Array;
  componentSizes: number[];
  community: Int32Array;
  communitySizes: number[];
  modularity: number;
}
