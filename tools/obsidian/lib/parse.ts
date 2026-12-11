/**
 * Markdown parsing for Obsidian notes: frontmatter, wikilinks, Markdown links,
 * embeds, tags and aliases. Pure functions, no I/O.
 */
import { parse as parseYaml } from 'yaml';

export interface RawLink {
  /** Link target as written, without heading/block anchors or display text. */
  target: string;
  kind: 'wikilink' | 'markdown';
  embed: boolean;
  /** Set when the link was found in a frontmatter property. */
  property?: string;
}

export interface ParsedNote {
  frontmatter: Record<string, unknown>;
  frontmatterError: boolean;
  aliases: string[];
  tags: string[];
  links: RawLink[];
  externalLinks: number;
  wordCount: number;
}

const FRONTMATTER = /^﻿?---[ \t]*\r?\n([\s\S]*?)\r?\n(?:---|\.\.\.)[ \t]*(?:\r?\n|$)/;
const WIKILINK = /(!?)\[\[([^\[\]\n]+?)\]\]/g;
const MD_LINK = /(!?)\[(?:[^\[\]\n]|\[[^\[\]\n]*\])*\]\(\s*(<[^>\n]+>|[^)\s]+)(?:\s+(?:"[^"\n]*"|'[^'\n]*'))?\s*\)/g;
const INLINE_TAG = /(?<=^|[\s(,;])#([\p{L}\p{N}_\-/]*[\p{L}_\-/][\p{L}\p{N}_\-/]*)/gmu;
const URL_SCHEME = /^[a-z][a-z0-9+.-]*:/i;

export function splitFrontmatter(raw: string): { yaml: string | null; body: string } {
  const match = raw.match(FRONTMATTER);
  if (!match) return { yaml: null, body: raw.replace(/^﻿/, '') };
  return { yaml: match[1] ?? '', body: raw.slice(match[0].length) };
}

/** Remove regions where links and tags are not interpreted by Obsidian. */
export function stripNonContent(body: string): string {
  return body
    .replace(/^([ \t]*)(`{3,}|~{3,})[^\n]*\n[\s\S]*?^\1\2[ \t]*$/gm, '') // fenced code
    .replace(/`[^`\n]+`/g, '') // inline code
    .replace(/<!--[\s\S]*?-->/g, '') // HTML comments
    .replace(/%%[\s\S]*?%%/g, '') // Obsidian comments
    .replace(/\$\$[\s\S]*?\$\$/g, ''); // display math
}

const toStringList = (value: unknown): string[] => {
  if (value == null) return [];
  const list = Array.isArray(value) ? value : [value];
  return list.flatMap((item) =>
    typeof item === 'string' ? item.split(/[,]/).map((s) => s.trim()) : typeof item === 'number' ? [String(item)] : [],
  ).filter(Boolean);
};

const normaliseTag = (tag: string) => tag.replace(/^#/, '').trim().toLowerCase();

/** Reduce a raw link target to the note/file part: drop display text, anchors and block refs. */
export function cleanTarget(inner: string): string {
  let target = inner.replace(/\\\|/g, '|');
  const pipe = target.indexOf('|');
  if (pipe !== -1) target = target.slice(0, pipe);
  const hash = target.indexOf('#');
  if (hash !== -1) target = target.slice(0, hash);
  const caret = target.indexOf('^');
  if (caret !== -1) target = target.slice(0, caret);
  return target.trim();
}

function extractWikilinks(text: string, property?: string): RawLink[] {
  const links: RawLink[] = [];
  for (const match of text.matchAll(WIKILINK)) {
    const target = cleanTarget(match[2] ?? '');
    if (!target) continue; // same-note heading links like [[#Heading]]
    links.push({ target, kind: 'wikilink', embed: match[1] === '!', ...(property ? { property } : {}) });
  }
  return links;
}

function extractMarkdownLinks(text: string): { links: RawLink[]; external: number } {
  const links: RawLink[] = [];
  let external = 0;
  for (const match of text.matchAll(MD_LINK)) {
    let href = (match[2] ?? '').trim();
    if (href.startsWith('<') && href.endsWith('>')) href = href.slice(1, -1);
    if (!href || href.startsWith('#')) continue;
    if (URL_SCHEME.test(href)) {
      external++;
      continue;
    }
    href = href.split('#')[0]!.split('?')[0]!;
    try {
      href = decodeURIComponent(href);
    } catch {
      /* keep undecoded */
    }
    if (href) links.push({ target: href, kind: 'markdown', embed: match[1] === '!' });
  }
  return { links, external };
}

/** Collect wikilinks found anywhere inside a frontmatter value (Obsidian link properties). */
function frontmatterLinks(frontmatter: Record<string, unknown>): RawLink[] {
  const links: RawLink[] = [];
  const visit = (value: unknown, key: string) => {
    if (typeof value === 'string') links.push(...extractWikilinks(value, key));
    else if (Array.isArray(value)) value.forEach((item) => visit(item, key));
  };
  for (const [key, value] of Object.entries(frontmatter)) visit(value, key);
  return links;
}

export function parseNote(raw: string): ParsedNote {
  const { yaml, body } = splitFrontmatter(raw);
  let frontmatter: Record<string, unknown> = {};
  let frontmatterError = false;
  if (yaml !== null && yaml.trim()) {
    try {
      const data = parseYaml(yaml, { schema: 'core', uniqueKeys: false });
      if (data && typeof data === 'object' && !Array.isArray(data)) frontmatter = data as Record<string, unknown>;
      else frontmatterError = data != null;
    } catch {
      frontmatterError = true;
    }
  }

  const content = stripNonContent(body);
  const markdown = extractMarkdownLinks(content);
  const links = [...extractWikilinks(content), ...markdown.links, ...frontmatterLinks(frontmatter)];

  const tags = new Set<string>();
  for (const tag of toStringList(frontmatter.tags ?? frontmatter.tag)) {
    const t = normaliseTag(tag);
    if (t) tags.add(t);
  }
  // Inline tags: ignore heading markers and link anchors by requiring a non-digit and a word boundary.
  for (const match of content.replace(WIKILINK, ' ').matchAll(INLINE_TAG)) {
    const t = normaliseTag(match[1] ?? '');
    if (t) tags.add(t);
  }

  const aliases = [...new Set(toStringList(frontmatter.aliases ?? frontmatter.alias))];
  const wordCount = (content.match(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu) ?? []).length;

  return {
    frontmatter,
    frontmatterError,
    aliases,
    tags: [...tags].sort(),
    links,
    externalLinks: markdown.external,
    wordCount,
  };
}
