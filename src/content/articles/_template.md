---
# TEMPLATE: never published (files whose name starts with "_" are ignored).
#
# To write an article: copy this file to e.g. src/content/articles/why-models-forget-who-did-what.md
# The file name becomes the address: /articles/why-models-forget-who-did-what
#
# The Articles section appears in the menu with your first published article.
title: "The title of your article"
date: 2027-01-10        # YYYY-MM-DD; articles are listed newest first
# essay: a longer, finished piece | note: a short idea or observation
status: essay
lang: en                # en or es: the language you wrote it in
summary: "One or two sentences shown in the list, in link previews and in the RSS feed."
topics: ["AI", "Language"]  # tags; they also join the knowledge network
featured: false
draft: true             # visible (marked Draft) in `npm run dev` only; delete this line to publish
# image: { src: my-figure.png, alt: "What the figure shows", caption: "Optional caption" }  # file in src/content/media/
# related: [research-thematic-role-representations]   # link it to a node of the knowledge network
---

Write in Markdown. Headings start at `##` (the title is the page's only `#`).

## A section

Paragraphs, **bold**, *italics*, [links](https://example.org), lists, `code` and quotes:

> A quotation.

The reading time is calculated from the text.

To publish the same article in the other language too, add a translation with the same file name in
src/content/i18n/es/articles/ (for an English article) with a title, a summary and the translated text.
An article without a translation is shown in its original language, with a short note.
