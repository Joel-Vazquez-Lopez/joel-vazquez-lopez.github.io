/**
 * Which sections exist. A section with nothing published has no page, no
 * navigation item and no sitemap entry: the production site never shows an
 * empty section or a placeholder.
 */
import { localSection, sections, type SectionDef, type SectionId } from '../config/sections';
import { DEFAULT_LANG, type Lang } from '../i18n';
import { graphAvailable, networkNodes } from '../data/graph';
import { getEntries, getProfile } from './content';

const profile = await getProfile();
const [publications, research, projects, articles] = await Promise.all([
  getEntries('publications'),
  getEntries('research'),
  getEntries('projects'),
  getEntries('articles'),
]);

const available: Record<SectionId, boolean> = {
  research: research.length > 0 || networkNodes('research').length > 0,
  publications: publications.length > 0,
  projects: projects.length > 0 || networkNodes('projects').length > 0,
  // Only once the first article is published: never an empty section.
  articles: articles.length > 0,
  cv:
    profile.education.length > 0 ||
    profile.experience.length > 0 ||
    profile.teaching.length > 0 ||
    Boolean(profile.links.cv) ||
    networkNodes('education').length > 0,
  graph: graphAvailable,
};

export const isAvailable = (id: SectionId) => available[id];

export const navigation: SectionDef[] = sections.filter((s) => available[s.id]);

/** The navigation in the given language. */
export const navigationIn = (lang: Lang = DEFAULT_LANG): SectionDef[] => navigation.map((s) => localSection(s, lang));
