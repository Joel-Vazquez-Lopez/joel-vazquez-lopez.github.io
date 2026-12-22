/**
 * Languages of the site. English is served from the root (/research), Spanish
 * under /es (/es/research). One dictionary holds every interface string; the
 * content itself is translated in src/content/i18n/es (see content.config.ts).
 *
 * The language of a page is read from its URL, so components need no prop:
 *   const lang = getLang(Astro.url); const t = useT(lang);
 */
export const LANGS = ['en', 'es'] as const;
export type Lang = (typeof LANGS)[number];
export const DEFAULT_LANG: Lang = 'en';

export const LANG_META: Record<Lang, { name: string; htmlLang: string; ogLocale: string; hreflang: string }> = {
  en: { name: 'English', htmlLang: 'en', ogLocale: 'en_GB', hreflang: 'en' },
  es: { name: 'Español', htmlLang: 'es', ogLocale: 'es_ES', hreflang: 'es' },
};

export const getLang = (url: URL): Lang => (/^\/es(\/|$)/.test(url.pathname) ? 'es' : 'en');

/** The page path without its language prefix: /es/cv → /cv, /es → /. */
export const stripLang = (pathname: string): string => pathname.replace(/^\/es(?=\/|$)/, '') || '/';

/** Site pages that exist in both languages (files, feeds and assets do not). */
const PAGE = /^\/(?:$|research|publications|projects|articles|writing|cv|graph)(?:[/?#]|$)/;

/** A site-relative page path in the given language; anything else is returned unchanged. */
export function localize(path: string, lang: Lang): string {
  if (lang === DEFAULT_LANG || !PAGE.test(path)) return path;
  return path === '/' ? '/es' : `/es${path}`;
}

/** The same page in the other language. */
export const pathIn = (url: URL, lang: Lang): string => localize(stripLang(url.pathname.replace(/\/$/, '') || '/'), lang);

/** Localises site-relative links inside rendered text (profile paragraphs). */
export const localizeLinks = (html: string, lang: Lang): string =>
  lang === DEFAULT_LANG ? html : html.replace(/href="(\/[^"]*)"/g, (_, p) => `href="${localize(p, lang)}"`);

const en = {
  'nav.primary': 'Primary',
  'nav.footer': 'Footer',
  'nav.home': 'Home',
  'nav.homeSuffix': ', home',
  'nav.onThisPage': 'On this page',
  'nav.breadcrumb': 'Breadcrumb',
  'skip': 'Skip to content',
  'lang.switch': 'Leer en español',
  'lang.switchShort': 'ES',
  'theme.toLight': 'Switch to light theme',
  'theme.toDark': 'Switch to dark theme',
  'links': 'Links',
  'links.for': 'Links for',
  'link.email': 'Email',
  'link.cv': 'CV (PDF)',
  'link.paper': 'Paper',
  'link.pdf': 'PDF',
  'link.repository': 'Code',
  'link.source': 'Source',
  'link.demo': 'Demo',
  'link.slides': 'Slides',
  'link.video': 'Video',
  'and': 'and',
  'topics': 'Topics',
  'topics.prefix': 'Topics: ',
  'bibtex.for': ' for',
  'bibtex.copy': 'Copy',
  'bibtex.copied': 'Copied',
  'bibtex.select': 'Select and copy',
  'draft': 'Draft · not published',
  'writing.crumb': 'Writing',
  'writing.contents': 'Contents',
  'writing.originalLanguage': '',
  'home.now': 'Now',
  'home.heroGraph':
    'An animated map of the research, projects and ideas on this site. Open the network explorer for an accessible, searchable version.',
  'home.skills': 'Skills, courses and certificates',
  'home.skillsMore': 'Details in the CV',
  'home.articles': 'Latest articles',
  'home.allArticles': 'All articles',
  'minRead': 'min read',
  'rss': 'RSS feed',
  'onlyIn.en': '',
  'onlyIn.es': 'This article is only available in Spanish.',
  'home.interests': 'Research interests',
  'home.current': 'Current research',
  'home.allResearch': 'All research',
  'home.news': 'News',
  'home.publications': 'Selected publications',
  'home.allPublications': 'All publications',
  'home.projects': 'Selected projects',
  'home.allProjects': 'All projects',
  'home.teaching': 'Teaching and educational resources',
  'home.network': 'Knowledge network',
  'home.background': 'Academic background',
  'home.fullCv': 'Full CV',
  'home.personal': 'Beyond research',
  'cv.title': 'CV',
  'cv.description': 'Curriculum vitae of',
  'cv.download': 'Download the full CV (PDF)',
  'cv.education': 'Education',
  'cv.experience': 'Experience',
  'cv.teaching': 'Teaching and educational resources',
  'cv.service': 'Service',
  'cv.courses': 'Main courses',
  'cv.skills': 'Skills',
  'cv.certificates': 'Certificates',
  'group.papers': 'Publications',
  'group.published': 'Published',
  'group.accepted': 'Accepted',
  'group.preprints': 'Preprints and under review',
  'group.inPreparation': 'In preparation',
  'group.active': 'Active',
  'group.prototypes': 'Prototypes and hackathons',
  'group.complete': 'Completed',
  'group.coursework': 'Coursework archive',
  'network.fromNetwork': 'From the knowledge network',
  'network.inNetwork': 'In the network',
  'network.seeSection': 'See this section in the network',
  'network.previewLabel':
    'A small animated preview of the knowledge network. Open the explorer for an accessible, searchable version.',
  'network.previewExport':
    'The publications, research and projects on this site, together with selected notes approved for publication, form one connected network. Each link is a real relationship between ideas.',
  'network.previewTopics':
    'The publications, research and projects on this site form one connected network, linked through the topics they share.',
  'network.explore': 'Explore the network',
  'network.node': 'node',
  'network.nodes': 'nodes',
  'network.connection': 'connection',
  'network.connections': 'connections',
  'network.community': 'community',
  'network.communities': 'communities',
  'notFound.title': 'Page not found',
  'notFound.description': 'This page does not exist.',
  'notFound.eyebrow': '404 · Disconnected node',
  'notFound.heading': 'Nothing here.',
  'notFound.text': 'This address has no page behind it. It may have moved, or the link may be mistyped.',
  'notFound.elsewhere': 'Where to go instead',
} as const;

export type UiKey = keyof typeof en;

const es: Record<UiKey, string> = {
  'nav.primary': 'Principal',
  'nav.footer': 'Pie de página',
  'nav.home': 'Inicio',
  'nav.homeSuffix': ', inicio',
  'nav.onThisPage': 'En esta página',
  'nav.breadcrumb': 'Ruta de navegación',
  'skip': 'Saltar al contenido',
  'lang.switch': 'Read in English',
  'lang.switchShort': 'EN',
  'theme.toLight': 'Cambiar al tema claro',
  'theme.toDark': 'Cambiar al tema oscuro',
  'links': 'Enlaces',
  'links.for': 'Enlaces de',
  'link.email': 'Correo',
  'link.cv': 'CV (PDF)',
  'link.paper': 'Artículo',
  'link.pdf': 'PDF',
  'link.repository': 'Código',
  'link.source': 'Fuente',
  'link.demo': 'Demo',
  'link.slides': 'Diapositivas',
  'link.video': 'Vídeo',
  'and': 'y',
  'topics': 'Temas',
  'topics.prefix': 'Temas: ',
  'bibtex.for': ' de',
  'bibtex.copy': 'Copiar',
  'bibtex.copied': 'Copiado',
  'bibtex.select': 'Selecciona y copia',
  'draft': 'Borrador · no publicado',
  'writing.crumb': 'Textos',
  'writing.contents': 'Índice',
  'writing.originalLanguage': 'Este texto se publica en su idioma original, el inglés.',
  'home.now': 'Ahora',
  'home.heroGraph':
    'Un mapa animado de la investigación, los proyectos y las ideas de este sitio. Abre el explorador de la red para una versión accesible y con búsqueda.',
  'home.skills': 'Competencias, asignaturas y certificados',
  'home.skillsMore': 'Más detalles en el CV',
  'home.articles': 'Últimos artículos',
  'home.allArticles': 'Todos los artículos',
  'minRead': 'min de lectura',
  'rss': 'Canal RSS',
  'onlyIn.en': 'Este texto solo está disponible en inglés.',
  'onlyIn.es': '',
  'home.interests': 'Intereses de investigación',
  'home.current': 'Investigación actual',
  'home.allResearch': 'Toda la investigación',
  'home.news': 'Novedades',
  'home.publications': 'Publicaciones destacadas',
  'home.allPublications': 'Todas las publicaciones',
  'home.projects': 'Proyectos destacados',
  'home.allProjects': 'Todos los proyectos',
  'home.teaching': 'Docencia y recursos educativos',
  'home.network': 'Red de conocimiento',
  'home.background': 'Formación académica',
  'home.fullCv': 'CV completo',
  'home.personal': 'Más allá de la investigación',
  'cv.title': 'CV',
  'cv.description': 'Currículum de',
  'cv.download': 'Descargar el CV completo (PDF, en inglés)',
  'cv.education': 'Formación',
  'cv.experience': 'Experiencia',
  'cv.teaching': 'Docencia y recursos educativos',
  'cv.service': 'Servicio académico',
  'cv.courses': 'Asignaturas principales',
  'cv.skills': 'Competencias',
  'cv.certificates': 'Certificados',
  'group.papers': 'Publicaciones',
  'group.published': 'Publicadas',
  'group.accepted': 'Aceptadas',
  'group.preprints': 'Preprints y en revisión',
  'group.inPreparation': 'En preparación',
  'group.active': 'Activos',
  'group.prototypes': 'Prototipos y hackatones',
  'group.complete': 'Terminados',
  'group.coursework': 'Archivo de trabajos de curso',
  'network.fromNetwork': 'Desde la red de conocimiento',
  'network.inNetwork': 'En la red',
  'network.seeSection': 'Ver esta sección en la red',
  'network.previewLabel':
    'Una pequeña vista animada de la red de conocimiento. Abre el explorador para una versión accesible y con búsqueda.',
  'network.previewExport':
    'Las publicaciones, la investigación y los proyectos de este sitio, junto con notas seleccionadas y aprobadas para su publicación, forman una única red conectada. Cada enlace es una relación real entre ideas.',
  'network.previewTopics':
    'Las publicaciones, la investigación y los proyectos de este sitio forman una única red conectada, unida por los temas que comparten.',
  'network.explore': 'Explorar la red',
  'network.node': 'nodo',
  'network.nodes': 'nodos',
  'network.connection': 'conexión',
  'network.connections': 'conexiones',
  'network.community': 'comunidad',
  'network.communities': 'comunidades',
  'notFound.title': 'Página no encontrada',
  'notFound.description': 'Esta página no existe.',
  'notFound.eyebrow': '404 · Nodo desconectado',
  'notFound.heading': 'Aquí no hay nada.',
  'notFound.text': 'No hay ninguna página en esta dirección. Puede que se haya movido o que el enlace esté mal escrito.',
  'notFound.elsewhere': 'Adónde ir',
};

const ui: Record<Lang, Record<UiKey, string>> = { en, es };

export const useT = (lang: Lang) => (key: UiKey) => ui[lang][key] ?? ui.en[key];

/** "3 nodes" / "3 nodos": count with the singular or plural word. */
export const count = (lang: Lang, n: number, one: UiKey, many: UiKey) => `${n} ${useT(lang)(n === 1 ? one : many)}`;
