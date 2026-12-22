/**
 * Spanish labels for the knowledge network's vocabulary. Node names and
 * summaries are not translated: they are titles and technical terms.
 */
import type { LinkType, NodeKind, RelationKind } from '../lib/graph/types';
import { LINK_LABELS, NODE_KIND_LABELS, RELATION_LABELS } from '../lib/graph/types';
import type { Lang } from '.';

const CATEGORY_ES: Record<string, string> = {
  project: 'Proyecto',
  publication: 'Publicación',
  concept: 'Concepto',
  method: 'Método',
  repository: 'Repositorio',
  direction: 'Línea futura',
  note: 'Nota',
  education: 'Formación',
  creative: 'Interés creativo',
  technology: 'Tecnología',
  dataset: 'Conjunto de datos',
  event: 'Evento y congreso',
  interest: 'Interés personal',
};

const KIND_ES: Record<NodeKind, string> = {
  project: 'Proyecto',
  publication: 'Publicación',
  concept: 'Concepto',
  method: 'Método',
  repository: 'Repositorio',
  direction: 'Línea futura',
  note: 'Nota',
};

const RELATION_ES: Record<RelationKind, string> = {
  'builds-on': 'se basa en',
  'uses-method': 'usa el método',
  explores: 'explora',
  implements: 'implementa',
  'published-as': 'publicado como',
  cites: 'cita',
  'leads-to': 'lleva a',
  'related-to': 'relacionado con',
};

const LINK_ES: Record<LinkType, string> = {
  page: 'Página en este sitio',
  paper: 'Artículo',
  pdf: 'PDF',
  doi: 'DOI',
  github: 'GitHub',
  code: 'Código',
  dataset: 'Conjunto de datos',
  demo: 'Demo',
  notebook: 'Cuaderno',
  youtube: 'YouTube',
  video: 'Vídeo',
  slides: 'Diapositivas',
  documentation: 'Documentación',
  website: 'Sitio web',
};

export const categoryLabel = (key: string, fallback: string, lang: Lang) =>
  (lang === 'es' ? CATEGORY_ES[key] : undefined) ?? fallback;

export const kindLabels = (lang: Lang): Record<NodeKind, string> => (lang === 'es' ? KIND_ES : NODE_KIND_LABELS);
export const relationLabels = (lang: Lang): Record<RelationKind, string> => (lang === 'es' ? RELATION_ES : RELATION_LABELS);
export const linkLabels = (lang: Lang): Record<LinkType, string> => (lang === 'es' ? LINK_ES : LINK_LABELS);
