---
title: "Safe Adaptive Context and TACER: Task-Aware Evidence Routing for Token-Efficient Retrieval-Augmented Generation"
authors: ["Joel Vazquez Lopez", "Andreia Alexa", "Kārlis Mārtiņš Auce", "Simon Backhaus Brudzewski", "Sheraz Ahmad"]
date: 2026-10
venue: "GroundLM 2026 (EMNLP 2026 workshop), Budapest, pp. 418–433"
status: published
summary: >-
  Two context controllers for retrieval-augmented generation that decide how much retrieved evidence to send to
  the generator, and in what form, while keeping answer quality close to a fixed top-10 baseline.
links:
  paper: https://aclanthology.org/2026.groundlm-1.33/
  pdf: https://aclanthology.org/2026.groundlm-1.33.pdf
  repository: https://github.com/Joel-Vazquez-Lopez/TACER-Adaptive-RAG
  video: https://www.youtube.com/watch?v=qQWO5Ujnj2g
  other:
    - label: DOI
      url: https://doi.org/10.18653/2026.groundlm-1.33
bibtex: |
  @inproceedings{lopez-etal-2026-safe,
      title = "Safe Adaptive Context and {TACER}: Task-Aware Evidence Routing for Token-Efficient Retrieval-Augmented Generation",
      author = "Lopez, Joel Vazquez  and
        Alexa, Andreia  and
        Auce, K{\={a}}rlis M{\={a}}rti{\c{n}}{\v{s}}  and
        Brudzewski, Simon Backhaus  and
        Ahmad, Sheraz",
      editor = "Wang, Yimu  and
        Choi, Yee Man  and
        Wu, Di  and
        Ouyang, Siqi  and
        Azadani, Mozhgan Nasr  and
        Fung, Yi R. (May)",
      booktitle = "Proceedings of the 1st Workshop on Grounding Language Models: Learning Faithfully and Efficiently ({G}round{LM} 2026)",
      month = oct,
      year = "2026",
      address = "Budapest, Hungary",
      publisher = "Association for Computational Linguistics",
      url = "https://aclanthology.org/2026.groundlm-1.33/",
      doi = "10.18653/2026.groundlm-1.33",
      pages = "418--433",
      ISBN = "979-8-89176-478-1"
  }
topics: ["Retrieval-augmented generation", "Efficient NLP", "Evidence grounding"]
featured: true
---

Given the same initially retrieved top-10 candidate documents, can a RAG system decide how much evidence to
send to the generator, and in what form, while keeping answer quality close to a fixed top-10 baseline?

- **Safe Adaptive Context** starts with limited evidence and expands it when the generated answer appears weak
  or unsupported.
- **TACER** (task-aware evidence routing) extends it by routing between compact evidence and safer, broader
  context using retrieval-side and evidence-coverage signals.

In the 500-query, five-dataset external-baseline stress test, TACER reduced provider-reported token consumption
by 60.4% while retaining 99.4% of Fixed Top-10 answer F1. This is a result for that evaluation setting, not a
general efficiency guarantee: the contribution is practical, quality-preserving efficiency through task-aware
context control rather than universal quality improvement.

The work also includes evaluation tooling and a 120-output human annotation study with agreement and error
analysis. I am the first author.
