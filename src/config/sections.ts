/**
 * The site's primary sections: one definition drives the navigation, the
 * footer, the section pages and the graph "lenses". A section only appears in
 * navigation when it has published content (see src/lib/navigation.ts).
 */
import type { SectionKey } from '../lib/graph/types';

export type SectionId = 'research' | 'publications' | 'projects' | 'graph' | 'cv';

export interface SectionDef {
  id: SectionId;
  label: string;
  href: string;
  /** Graph lens highlighted when this section is hovered/focused in navigation. */
  lens?: { section: SectionKey } | null;
  /** Page title and introduction. */
  title: string;
  description: string;
}

export const sections: SectionDef[] = [
  {
    id: 'research',
    label: 'Research',
    href: '/research',
    lens: { section: 'research' },
    title: 'Research',
    description: 'Lines of inquiry, ongoing and past, and the questions behind them.',
  },
  {
    id: 'publications',
    label: 'Publications',
    href: '/publications',
    lens: { section: 'publications' },
    title: 'Publications',
    description: 'Papers and manuscripts, grouped by status: published, accepted, preprints and work in preparation.',
  },
  {
    id: 'projects',
    label: 'Projects',
    href: '/projects',
    lens: { section: 'projects' },
    title: 'Projects & code',
    description: 'Software, tools and repositories.',
  },
  {
    id: 'cv',
    label: 'CV',
    href: '/cv',
    lens: { section: 'education' },
    title: 'Curriculum vitae',
    description: 'Education, experience and academic activity.',
  },
  {
    id: 'graph',
    label: 'Network',
    href: '/graph',
    lens: null,
    title: 'Knowledge network',
    description: 'How my papers, research, projects and the ideas behind them connect.',
  },
];

export const sectionById = (id: SectionId) => sections.find((s) => s.id === id)!;

/** Aspects offered as filters on the graph page (any combination). */
export const graphLenses: Array<{ key: SectionKey; label: string }> = [
  { key: 'research', label: 'Research' },
  { key: 'publications', label: 'Publications' },
  { key: 'projects', label: 'Projects' },
  { key: 'knowledge', label: 'Knowledge' },
  { key: 'education', label: 'Education & CV' },
  { key: 'personal', label: 'Personal' },
];
