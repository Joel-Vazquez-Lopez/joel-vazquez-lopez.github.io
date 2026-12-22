/**
 * The site's primary sections: one definition drives the navigation, the
 * footer, the section pages and the graph "lenses". A section only appears in
 * navigation when it has published content (see src/lib/navigation.ts).
 */
import type { SectionKey } from '../lib/graph/types';
import { DEFAULT_LANG, localize, type Lang } from '../i18n';

export type SectionId = 'research' | 'publications' | 'projects' | 'articles' | 'graph' | 'cv';

export interface SectionDef {
  id: SectionId;
  label: string;
  href: string;
  /** Graph lens highlighted when this section is hovered/focused in navigation. */
  lens?: { section: SectionKey } | null;
  /** Page title and introduction. */
  title: string;
  description: string;
  /** The same texts in Spanish (shown under /es). */
  es: { label: string; title: string; description: string };
}

export const sections: SectionDef[] = [
  {
    id: 'research',
    label: 'Research',
    href: '/research',
    lens: { section: 'research' },
    title: 'Research',
    description: 'Lines of inquiry, ongoing and past, and the questions behind them.',
    es: { label: 'Investigación', title: 'Investigación', description: 'Líneas de investigación, en curso y pasadas, y las preguntas que hay detrás.' },
  },
  {
    id: 'publications',
    label: 'Publications',
    href: '/publications',
    lens: { section: 'publications' },
    title: 'Publications',
    description: 'Papers and manuscripts, grouped by status: published, accepted, preprints and work in preparation.',
    es: { label: 'Publicaciones', title: 'Publicaciones', description: 'Artículos y manuscritos, agrupados por estado: publicados, aceptados, preprints y trabajos en preparación.' },
  },
  {
    id: 'projects',
    label: 'Projects',
    href: '/projects',
    lens: { section: 'projects' },
    title: 'Projects & code',
    description: 'Software, tools and repositories.',
    es: { label: 'Proyectos', title: 'Proyectos y código', description: 'Software, herramientas y repositorios.' },
  },
  {
    id: 'articles',
    label: 'Articles',
    href: '/articles',
    lens: { section: 'knowledge' },
    title: 'Articles',
    description: 'My own views on AI, language, research and other things: essays and shorter notes.',
    es: {
      label: 'Artículos',
      title: 'Artículos',
      description: 'Mis opiniones sobre la IA, el lenguaje, la investigación y otras cosas: ensayos y notas más breves.',
    },
  },
  {
    id: 'cv',
    label: 'CV',
    href: '/cv',
    lens: { section: 'education' },
    title: 'Curriculum vitae',
    description: 'Education, experience and academic activity.',
    es: { label: 'CV', title: 'Currículum', description: 'Formación, experiencia y actividad académica.' },
  },
  {
    id: 'graph',
    label: 'Network',
    href: '/graph',
    lens: null,
    title: 'Knowledge network',
    description: 'How my papers, research, projects and the ideas behind them connect.',
    es: { label: 'Red', title: 'Red de conocimiento', description: 'Cómo se conectan mis artículos, mi investigación, mis proyectos y las ideas que hay detrás.' },
  },
];

export const sectionById = (id: SectionId) => sections.find((s) => s.id === id)!;

/** A section with its texts and link in the given language. */
export const localSection = (s: SectionDef, lang: Lang = DEFAULT_LANG): SectionDef =>
  lang === DEFAULT_LANG ? s : { ...s, ...s.es, href: localize(s.href, lang) };

/** Aspects offered as filters on the graph page (any combination). */
export const graphLenses: Array<{ key: SectionKey; label: string; es: string }> = [
  { key: 'research', label: 'Research', es: 'Investigación' },
  { key: 'publications', label: 'Publications', es: 'Publicaciones' },
  { key: 'projects', label: 'Projects', es: 'Proyectos' },
  { key: 'knowledge', label: 'Knowledge', es: 'Conocimiento' },
  { key: 'education', label: 'Education & CV', es: 'Formación y CV' },
  { key: 'personal', label: 'Personal', es: 'Personal' },
];
