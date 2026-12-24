/**
 * Content layer: everything a visitor reads, edited as plain files.
 *
 *   src/content/profile.yaml        who you are (one file; see the comments in it)
 *   src/content/publications/*.md    papers: published, accepted, preprints, in preparation
 *   src/content/research/*.md        ongoing and past research lines
 *   src/content/projects/*.md        software, code and tools
 *   src/content/writing/*.md         books and stories (full text), read at /writing/<name>
 *   src/content/articles/*.md        your articles: opinion pieces, essays and notes, at /articles/<name>
 *   src/content/media/               portrait, figures and project images (referenced by file name)
 *   public/papers/, public/cv.pdf    PDFs, linked as /papers/name.pdf and /cv.pdf
 *
 * Files whose name starts with "_" are templates and are never published.
 * `draft: true` keeps an entry out of the production build (it still shows,
 * marked "Draft", in `npm run dev`).
 *
 * Every field except `title` is optional and only rendered when present, so
 * no empty heading, fake button or dead link can reach the site.
 */
import { defineCollection } from 'astro:content';
import { file, glob } from 'astro/loaders';
import { z } from 'astro/zod';
import { parse as parseYaml } from 'yaml';

/** https URL, or a site-relative path such as /papers/x.pdf. */
const link = z
  .string()
  .trim()
  .refine((v) => /^https:\/\/\S+$/.test(v) || /^\/[^\s]*$/.test(v) || /^mailto:\S+@\S+$/.test(v), {
    message: 'Use an https:// URL or a site path starting with "/".',
  });

/** A year (2025), a month (2025-06) or a full date (2025-06-14). */
const date = z
  .union([z.number().int(), z.string(), z.date()])
  .transform((v, ctx) => {
    const text = v instanceof Date ? v.toISOString().slice(0, 10) : String(v).trim();
    const m = /^(\d{4})(?:-(\d{2}))?(?:-(\d{2}))?$/.exec(text);
    if (!m) {
      ctx.addIssue({ code: 'custom', message: 'Use YYYY, YYYY-MM or YYYY-MM-DD.' });
      return z.NEVER;
    }
    return { year: Number(m[1]), month: m[2] ? Number(m[2]) : undefined, iso: text };
  });

/** An image from src/content/media, by file name, with its alternative text. */
const image = z.object({
  src: z.string().trim().min(1),
  alt: z.string().trim().min(1, 'Describe the image for screen readers (alt).'),
  caption: z.string().optional(),
});

const graphId = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Graph ids are lowercase kebab-case.');

/** Fields shared by publications, research and projects. */
const entryFields = {
  title: z.string().trim().min(1),
  authors: z.array(z.string().trim().min(1)).optional(),
  date: date.optional(),
  /** Where it appeared or is under review (e.g. "NeurIPS 2025", "arXiv"). */
  venue: z.string().trim().optional(),
  /** One or two sentences for lists. The Markdown body is the detailed description. */
  summary: z.string().trim().optional(),
  image: image.optional(),
  links: z
    .object({
      paper: link.optional(),
      pdf: link.optional(),
      repository: link.optional(),
      source: link.optional(),
      demo: link.optional(),
      slides: link.optional(),
      video: link.optional(),
      /** Any other real link: [{ label: "Dataset", url: "https://…" }]. */
      other: z.array(z.object({ label: z.string().trim().min(1), url: link })).optional(),
    })
    .default({}),
  bibtex: z.string().trim().optional(),
  /** Topics, used as tags and as concept nodes in the knowledge network. */
  topics: z.array(z.string().trim().min(1)).default([]),
  /** This entry's own node id in the knowledge network (defaults to one derived from the file name). */
  graphNode: graphId.optional(),
  /** Ids of related knowledge-network nodes (approved notes, other entries). */
  related: z.array(graphId).default([]),
  /** Show on the homepage. */
  featured: z.boolean().default(false),
  /** Manual ordering within the same date (higher first). */
  order: z.number().default(0),
  /** Unfinished: excluded from the production build. */
  draft: z.boolean().default(false),
};

const markdown = (dir: string) => glob({ pattern: ['**/*.md', '!**/_*.md'], base: `./src/content/${dir}` });

const publications = defineCollection({
  loader: markdown('publications'),
  schema: z.object({
    ...entryFields,
    status: z.enum(['published', 'accepted', 'under-review', 'preprint', 'in-preparation']),
  }),
});

const research = defineCollection({
  loader: markdown('research'),
  schema: z.object({
    ...entryFields,
    status: z.enum(['ongoing', 'planned', 'complete']).default('ongoing'),
  }),
});

const projects = defineCollection({
  loader: markdown('projects'),
  schema: z.object({
    ...entryFields,
    /** prototype: hackathon or exploratory build; coursework: course assignment (shown in a compact archive). */
    status: z.enum(['active', 'maintained', 'prototype', 'complete', 'coursework', 'archived']).optional(),
  }),
});

const dated = z.object({
  /** e.g. "MSc in Computer Science" or "Research intern". */
  title: z.string().trim().min(1),
  organisation: z.string().trim().optional(),
  url: link.optional(),
  location: z.string().trim().optional(),
  /** Free text, e.g. "2021", "Sep 2023", "present". */
  start: z.union([z.string(), z.number()]).transform(String).optional(),
  end: z.union([z.string(), z.number()]).transform(String).optional(),
  details: z.string().trim().optional(),
});

const profile = defineCollection({
  // A single YAML document; wrapped so it becomes the entry "profile".
  loader: file('src/content/profile.yaml', { parser: (text) => ({ profile: parseYaml(text) ?? {} }) }),
  schema: z.object({
    name: z.string().trim().min(1),
    /** Other spellings used in author lists, emphasised in citations. */
    authorNames: z.array(z.string()).default([]),
    pronouns: z.string().trim().optional(),
    /** e.g. "PhD student" or "Research engineer". */
    role: z.string().trim().optional(),
    affiliations: z.array(z.object({ name: z.string().trim().min(1), url: link.optional() })).default([]),
    location: z.string().trim().optional(),
    portrait: image.optional(),
    /** One-line description used in search results and link previews. */
    tagline: z.string().trim().optional(),
    /** One line shown under the name in the homepage hero (Markdown emphasis allowed). */
    statement: z.string().trim().optional(),
    /** Biography paragraphs (Markdown links allowed: [text](https://…)). */
    bio: z.array(z.string().trim().min(1)).default([]),
    interests: z.array(z.string().trim().min(1)).default([]),
    /** What you are working on now; each item may link somewhere. */
    currentWork: z.array(z.object({ text: z.string().trim().min(1), url: link.optional() })).default([]),
    news: z.array(z.object({ date: date, text: z.string().trim().min(1) })).default([]),
    education: z.array(dated).default([]),
    experience: z.array(dated).default([]),
    /** Teaching roles and educational resources. */
    teaching: z
      .array(
        dated.extend({
          links: z.array(z.object({ label: z.string().trim().min(1), url: link })).default([]),
        }),
      )
      .default([]),
    /** Academic service and other activities (reviewing, representation…). */
    service: z.array(dated).default([]),
    /** Main university courses: one group per programme; names and credits only (no grades). */
    coursework: z
      .array(
        z.object({
          programme: z.string().trim().min(1),
          courses: z.array(z.object({ title: z.string().trim().min(1), credits: z.string().trim().optional() })).min(1),
        }),
      )
      .default([]),
    /** Online course certificates (e.g. Coursera): title, issuer in `organisation`, date in `start`. */
    certificates: z.array(dated.extend({ links: z.array(z.object({ label: z.string().trim().min(1), url: link })).optional() })).default([]),
    /** Technical skills, as plain groups of names (never rated or drawn as bars). */
    skills: z.array(z.object({ group: z.string().trim().min(1), items: z.array(z.string().trim().min(1)).min(1) })).default([]),
    personal: z
      .object({
        text: z.array(z.string().trim().min(1)).default([]),
        interests: z.array(z.string().trim().min(1)).default([]),
      })
      .default({ text: [], interests: [] }),
    links: z
      .object({
        email: z.email().optional(),
        cv: link.optional(),
        github: link.optional(),
        huggingface: link.optional(),
        aclAnthology: link.optional(),
        youtube: link.optional(),
        scholar: link.optional(),
        orcid: link.optional(),
        semanticScholar: link.optional(),
        dblp: link.optional(),
        linkedin: link.optional(),
        bluesky: link.optional(),
        mastodon: link.optional(),
        x: link.optional(),
      })
      .default({}),
  }),
});

/** Creative writing (books, stories, poetry): the full text is the Markdown body, read at /writing/<file name>. */
const writing = defineCollection({
  loader: markdown('writing'),
  schema: z.object({
    title: z.string().trim().min(1),
    /** Title in the original language, when the work has two. */
    original: z.string().trim().optional(),
    author: z.string().trim().optional(),
    kind: z.string().trim().optional(),
    language: z.string().trim().optional(),
    /** BCP 47 code of the text's language, when it is not English. */
    lang: z.string().trim().optional(),
    summary: z.string().trim().optional(),
    order: z.number().optional(),
  }),
});

/** Articles: opinion pieces, essays and shorter notes, written by you (template: articles/_template.md). */
const articles = defineCollection({
  loader: markdown('articles'),
  schema: z.object({
    ...entryFields,
    /** Articles are dated: lists and the feed are ordered by it. */
    date,
    /** essay: a longer, finished piece; note: a short idea or observation. */
    status: z.enum(['essay', 'note']).default('essay'),
    /** The language you wrote it in. A translation can be added in src/content/i18n. */
    lang: z.enum(['en', 'es']).default('en'),
  }),
});

/**
 * Spanish translations (served under /es). Each file mirrors an English one:
 *   src/content/i18n/es/profile.yaml             the text fields of profile.yaml to translate
 *   src/content/i18n/es/<collection>/<file>.md   title, summary and the description of one entry
 * Anything not translated falls back to English, so a missing file never breaks a page.
 * Books and stories (src/content/writing) keep their full text in the original language; only the title,
 * kind, language and summary shown in lists are translated.
 */
const translations = defineCollection({
  loader: glob({ pattern: ['*/{publications,research,projects,articles,writing}/*.md', '!**/_*.md'], base: './src/content/i18n' }),
  schema: z.object({
    title: z.string().trim().min(1),
    summary: z.string().trim().optional(),
    venue: z.string().trim().optional(),
    imageAlt: z.string().trim().optional(),
    imageCaption: z.string().trim().optional(),
    /** Books and stories: their kind and language, as shown in lists. */
    kind: z.string().trim().optional(),
    language: z.string().trim().optional(),
  }),
});

/** Free-form: only string fields that also exist in profile.yaml are applied (see lib/content.ts). */
const profileTranslations = defineCollection({
  loader: glob({ pattern: '*/profile.yaml', base: './src/content/i18n' }),
  schema: z.record(z.string(), z.unknown()),
});

export const collections = { profile, publications, research, projects, articles, writing, translations, profileTranslations };
