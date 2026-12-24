---
title: "AIneas"
date: 2026
status: active
summary: >-
  A browser-based recommender for music, books and films. Try a mood or a favourite title,
  then use likes and passes to steer the next set of suggestions. The public beta works without an account.
links:
  repository: https://github.com/Joel-Vazquez-Lopez/aineas
  demo: /aineas/
  video: /video/aineas-dj.mp4
  other:
    - label: "Release notes"
      url: https://github.com/Joel-Vazquez-Lopez/aineas/releases/tag/v1.0.0-beta.2
    - label: "Literature notebook"
      url: https://github.com/Joel-Vazquez-Lopez/aineas/blob/main/aineas_prototype.ipynb
topics: ["Recommender systems", "Semantic search"]
related: ["software-identity-mapper"]
featured: true
order: 5
---

<h2 id="demo-video">Three requests, one DJ session</h2>

Start with mellow jazz. Keep the jazz, but pick up the pace. Then switch to piano without drums. Watch Michael narrow the choices as each request comes in.

<video controls playsinline preload="none" width="100%" poster="/video/aineas-dj.jpg" aria-labelledby="demo-video">
  <source src="/video/aineas-dj.mp4" type="video/mp4">
  <track kind="captions" src="/video/aineas-dj.vtt" srclang="en" label="English">
  <a href="/video/aineas-dj.mp4">AIneas DJ (MP4)</a>
</video>

This replay preserves the response times of a local prototype tested with a synthetic listener and original music. The public beta uses a different catalog and interface.

## What should change when your mood changes?

A listener who likes rock might ask for something quiet on the drive home. I built AIneas to explore how a recommendation system can respect that immediate request while still learning from past choices.

[Try the public beta](/aineas/) with “rock for the drive home”. Like a suggestion, pass on another and refresh. Each result shows a reason, and you can inspect or remove feedback in **My taste**.

## How I built it

The music ranker filters a hand-tagged catalog by style, era, mood and activity. It gives more weight to feedback from the same activity, then reduces repeated artists and styles within each set. An optional local build adds on-device neural narration for user-selected audio files.

For books and films, a small logistic model learns weights for descriptive tags from explicit feedback. A separate similarity score handles requests such as “like Piranesi”. The original [multilingual literature notebook](https://github.com/Joel-Vazquez-Lopez/aineas/blob/main/aineas_prototype.ipynb) remains available alongside the beta.

## What the beta tests

The collection has 100 song references, 80 books and 80 films. This makes individual ranking decisions easy to inspect. The [evaluation suite](https://github.com/Joel-Vazquez-Lopez/aineas/tree/main/tests) checks constraints, feedback and variety. Whether listeners prefer these choices over a baseline is still an open question.
