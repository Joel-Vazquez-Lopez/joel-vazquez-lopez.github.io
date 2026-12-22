/**
 * Read-side helpers for the content layer (src/content). Pages and components
 * use these instead of calling getCollection directly, so draft handling,
 * ordering and labels are consistent everywhere.
 */
import { getCollection, getEntry, type CollectionEntry } from 'astro:content';
import type { ImageMetadata } from 'astro';
import { DEFAULT_LANG, localize, useT, type Lang, type UiKey } from '../i18n';

export type EntryCollection = 'publications' | 'research' | 'projects' | 'articles';
export type Entry = CollectionEntry<EntryCollection>;
export type Profile = CollectionEntry<'profile'>['data'];

/** Drafts are visible (and marked) in `astro dev`, never in a production build. */
const showDrafts = import.meta.env.DEV;

const byDate = (a: Entry, b: Entry) =>
  (b.data.date?.iso ?? '').localeCompare(a.data.date?.iso ?? '') ||
  b.data.order - a.data.order ||
  a.data.title.localeCompare(b.data.title);

/** The translation file of an entry (src/content/i18n/<lang>/<collection>/<id>.md), if there is one. */
export async function getTranslation(entry: Entry, lang: Lang) {
  if (lang === DEFAULT_LANG) return undefined;
  return getEntry('translations', `${lang}/${entry.collection}/${entry.id}`);
}

/** The entry with its title, summary, venue and image text in the given language (English when untranslated). */
export async function localizeEntry<T extends Entry>(entry: T, lang: Lang): Promise<T> {
  const tr = await getTranslation(entry, lang);
  if (!tr) return entry;
  const d = tr.data;
  const image = entry.data.image && {
    ...entry.data.image,
    alt: d.imageAlt ?? entry.data.image.alt,
    caption: d.imageCaption ?? entry.data.image.caption,
  };
  return {
    ...entry,
    data: { ...entry.data, title: d.title, summary: d.summary ?? entry.data.summary, venue: d.venue ?? entry.data.venue, image },
  };
}

export async function getEntries<C extends EntryCollection>(collection: C, lang: Lang = DEFAULT_LANG): Promise<CollectionEntry<C>[]> {
  const entries = (await getCollection(collection, ({ data }) => showDrafts || !data.draft)) as Entry[];
  const local = await Promise.all(entries.map((e) => localizeEntry(e, lang)));
  return local.sort(byDate) as CollectionEntry<C>[];
}

/** A book or story with the title, kind, language and summary shown in lists in the given language. */
export async function localizeWork(work: CollectionEntry<'writing'>, lang: Lang): Promise<CollectionEntry<'writing'>['data']> {
  if (lang === DEFAULT_LANG) return work.data;
  const tr = await getEntry('translations', `${lang}/writing/${work.id}`);
  if (!tr) return work.data;
  const d = tr.data;
  return {
    ...work.data,
    title: d.title,
    kind: d.kind ?? work.data.kind,
    language: d.language ?? work.data.language,
    summary: d.summary ?? work.data.summary,
  };
}

/** Fields that identify rather than describe: never replaced by a translation. */
const FIXED_TOP = new Set(['name', 'authorNames', 'links']);
const FIXED_ANY = new Set(['url', 'src', 'date', 'iso', 'email']);

/** Applies translated strings onto the English value at the same place; anything else is kept. */
function overlay(base: unknown, tr: unknown, top = false): unknown {
  if (typeof base === 'string') return typeof tr === 'string' && tr.trim() ? tr : base;
  if (Array.isArray(base)) return Array.isArray(tr) ? base.map((b, i) => overlay(b, tr[i])) : base;
  if (base && typeof base === 'object' && tr && typeof tr === 'object' && !Array.isArray(tr)) {
    const out: Record<string, unknown> = { ...(base as Record<string, unknown>) };
    for (const [k, v] of Object.entries(out)) {
      if (FIXED_ANY.has(k) || (top && FIXED_TOP.has(k))) continue;
      out[k] = overlay(v, (tr as Record<string, unknown>)[k]);
    }
    return out;
  }
  return base;
}

export async function getProfile(lang: Lang = DEFAULT_LANG): Promise<Profile> {
  const entry = await getEntry('profile', 'profile');
  if (!entry) throw new Error('[content] src/content/profile.yaml is missing.');
  if (lang === DEFAULT_LANG) return entry.data;
  const tr = await getEntry('profileTranslations', `${lang}/profile`);
  return tr ? (overlay(entry.data, tr.data, true) as Profile) : entry.data;
}

/** Featured entries for the homepage; falls back to the most recent ones. */
export function selected<T extends Entry>(entries: T[], count: number): T[] {
  const featured = entries.filter((e) => e.data.featured);
  return (featured.length ? featured : entries).slice(0, count);
}

/** Whether an entry has a detailed description, and therefore its own page. */
export const hasPage = (entry: Entry) => Boolean(entry.body?.trim());
export const entryHref = (entry: Entry, lang: Lang = DEFAULT_LANG) => localize(`/${entry.collection}/${entry.id}`, lang);

// ── Status ───────────────────────────────────────────────────────────────────

export const STATUS: Record<string, { label: string; tone: 'done' | 'firm' | 'open' | 'draft' | 'quiet' }> = {
  published: { label: 'Published', tone: 'done' },
  accepted: { label: 'Accepted', tone: 'firm' },
  'under-review': { label: 'Under review', tone: 'open' },
  preprint: { label: 'Preprint', tone: 'open' },
  'in-preparation': { label: 'In preparation', tone: 'draft' },
  ongoing: { label: 'Ongoing', tone: 'firm' },
  planned: { label: 'Planned', tone: 'draft' },
  complete: { label: 'Complete', tone: 'quiet' },
  active: { label: 'Active', tone: 'firm' },
  maintained: { label: 'Maintained', tone: 'done' },
  prototype: { label: 'Prototype', tone: 'open' },
  coursework: { label: 'Coursework', tone: 'quiet' },
  archived: { label: 'Archived', tone: 'quiet' },
  essay: { label: 'Essay', tone: 'quiet' },
  note: { label: 'Note', tone: 'quiet' },
};

const STATUS_ES: Record<string, string> = {
  published: 'Publicado',
  accepted: 'Aceptado',
  'under-review': 'En revisión',
  preprint: 'Preprint',
  'in-preparation': 'En preparación',
  ongoing: 'En curso',
  planned: 'Previsto',
  complete: 'Terminado',
  active: 'Activo',
  maintained: 'Mantenido',
  prototype: 'Prototipo',
  coursework: 'Trabajo de curso',
  archived: 'Archivado',
  essay: 'Ensayo',
  note: 'Nota',
};

export const statusLabel = (status: string, lang: Lang = DEFAULT_LANG) =>
  (lang === 'es' ? STATUS_ES[status] : undefined) ?? STATUS[status]?.label ?? status;


/** Estimated reading time of a text, in whole minutes (at least 1). */
export const readingMinutes = (body: string | undefined) =>
  Math.max(1, Math.round((body ?? '').split(/\s+/).filter(Boolean).length / 230));

/** The language an entry was written in (articles may be in Spanish; everything else is English). */
export const sourceLang = (entry: Entry): Lang => ('lang' in entry.data ? (entry.data.lang as Lang) : DEFAULT_LANG);

/** Publication groups, in display order. */
export const PUBLICATION_GROUPS: ReadonlyArray<{ key: string; title: UiKey; statuses: readonly string[] }> = [
  { key: 'published', title: 'group.published', statuses: ['published'] },
  { key: 'accepted', title: 'group.accepted', statuses: ['accepted'] },
  { key: 'preprints', title: 'group.preprints', statuses: ['preprint', 'under-review'] },
  { key: 'in-preparation', title: 'group.inPreparation', statuses: ['in-preparation'] },
];

// ── Links ────────────────────────────────────────────────────────────────────

const LINK_LABELS = {
  paper: 'link.paper',
  pdf: 'link.pdf',
  repository: 'link.repository',
  source: 'link.source',
  demo: 'link.demo',
  slides: 'link.slides',
  video: 'link.video',
} as const satisfies Record<string, UiKey>;

/** The entry's real links, in a stable order, labelled. Nothing is invented. */
export function entryLinks(entry: Entry, lang: Lang = DEFAULT_LANG): Array<{ label: string; url: string; external: boolean }> {
  const t = useT(lang);
  const links = entry.data.links;
  const out = (Object.keys(LINK_LABELS) as Array<keyof typeof LINK_LABELS>)
    .filter((key) => links[key])
    .map((key): { label: string; url: string } => ({ label: t(LINK_LABELS[key]), url: links[key]! }));
  for (const extra of links.other ?? []) out.push({ label: extra.label, url: extra.url });
  return out.map((l) => ({ ...l, external: /^https?:/.test(l.url) }));
}

/** The best single destination for an entry without its own page. */
export function primaryUrl(entry: Entry, lang: Lang = DEFAULT_LANG): string | undefined {
  if (hasPage(entry)) return entryHref(entry, lang);
  const l = entry.data.links;
  return l.paper ?? l.pdf ?? l.demo ?? l.repository ?? l.source;
}

// ── Dates ────────────────────────────────────────────────────────────────────

const MONTHS: Record<Lang, string[]> = {
  en: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
  es: ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sept', 'oct', 'nov', 'dic'],
};
export const formatDate = (d: { year: number; month?: number } | undefined, withMonth = false, lang: Lang = DEFAULT_LANG) =>
  !d ? '' : withMonth && d.month ? `${MONTHS[lang][d.month - 1]} ${d.year}` : String(d.year);

// ── Media ────────────────────────────────────────────────────────────────────

const media = import.meta.glob<{ default: ImageMetadata }>('/src/content/media/*.{png,jpg,jpeg,webp,avif,gif,svg}', {
  eager: true,
});

/** Resolves a file name in src/content/media; a missing file fails the build. */
export function resolveMedia(name: string): ImageMetadata {
  const found = media[`/src/content/media/${name}`];
  if (!found) throw new Error(`[content] Image "${name}" not found in src/content/media/.`);
  return found.default;
}

// ── Text ─────────────────────────────────────────────────────────────────────

const escapeHtml = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/**
 * Minimal inline Markdown for profile text: [links](url), *emphasis* and
 * **strong**. Input is escaped first; only https, mailto and site-relative
 * links are turned into anchors.
 */
export function inline(text: string): string {
  return escapeHtml(text)
    .replace(/\[([^\]]+)\]\(((?:https:\/\/|mailto:|\/)[^\s)]*)\)/g, (_, label, url) => {
      const external = url.startsWith('https://');
      return `<a href="${url}"${external ? ' rel="noopener"' : ''}>${label}</a>`;
    })
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/\*([^*]+)\*/g, '<em>$1</em>');
}

export const slugify = (s: string) =>
  s
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
