/**
 * Static paths for the routes that exist in both languages. The English pages
 * (src/pages/…) and the Spanish ones (src/pages/es/…) export the same function,
 * so the two sites always have exactly the same pages.
 */
import type { GetStaticPaths } from 'astro';
import { getCollection } from 'astro:content';
import { graphAvailable } from '../data/graph';
import { getEntries, hasPage, type Entry } from './content';
import { isAvailable } from './navigation';

export const collectionPaths = (() =>
  (['publications', 'research', 'projects', 'articles'] as const)
    .filter((collection) => isAvailable(collection))
    .map((collection) => ({ params: { collection } }))) satisfies GetStaticPaths;

export const entryPaths = (async () => {
  const all: Entry[] = [
    ...(await getEntries('publications')),
    ...(await getEntries('research')),
    ...(await getEntries('projects')),
    ...(await getEntries('articles')),
  ];
  return all.filter(hasPage).map((entry) => ({ params: { collection: entry.collection, slug: entry.id }, props: { entry } }));
}) satisfies GetStaticPaths;

export const cvPaths = (() => (isAvailable('cv') ? [{ params: { index: undefined } }] : [])) satisfies GetStaticPaths;

export const graphPaths = (() => (graphAvailable ? [{ params: { index: undefined } }] : [])) satisfies GetStaticPaths;

export const bookPaths = (async () =>
  (await getCollection('writing')).map((entry) => ({ params: { slug: entry.id }, props: { entry } }))) satisfies GetStaticPaths;
