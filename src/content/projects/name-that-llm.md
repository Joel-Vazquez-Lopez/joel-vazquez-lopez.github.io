---
title: "Name That LLM"
date: 2026-12
venue: "Kaggle competition 2026 · independent entry"
status: prototype
summary: >-
  My entry to a Kaggle competition on telling apart 18 frontier language models from a passage of only 40 to
  250 words. My best system combines lexical, stylistic and neural features with three LoRA adapters post-trained
  on Qwen3-4B. It reached 56.5% balanced accuracy on the public leaderboard, up from 35.2% for my first version.
links:
  other:
    - label: Kaggle competition
      url: https://www.kaggle.com/competitions/name-that-llm
topics: ["Authorship attribution", "LLM post-training", "Text classification"]
related: ["software-ai-fingerprint"]
order: 5
---

Can you tell which of 18 frontier language models wrote a passage of 40 to 250 words? I worked on this
Kaggle competition from November to December 2026. Scores are balanced accuracy unless noted. The competition
runs until 14 January 2027, so the code stays private until then.

## How the system improved

| Version | Main change | Public leaderboard |
| --- | --- | ---: |
| V1 | Sparse word and character fingerprints | 35.2% |
| V2 | A larger external corpus of model-written text | 40.5% |
| V3.6 | A general classifier plus refiners for each model family | 44.7% |
| V3.7-Q | Several views of features from Qwen, with learned heads | 52.1% |
| **V3.8** | **Hybrid with three post-trained Qwen3-4B adapters** | **56.5%** |

## The final system

V3.8 blends two parts. The first, V3.7-Q, combines lexical, stylistic, neural and causal-token features. The
second is a Qwen3-4B model with three LoRA adapters, one for each prompt-grouped fold, whose probabilities are
averaged. The final prediction weights the two 70/30.

Development used 204,253 external passages, checked by hash, and 2,159 official examples in three
prompt-grouped folds. On pooled out-of-fold predictions, the hybrid reached 59.8%, against 55.3% for the adapters
alone. That blend was tuned on the same development data, so the figure is not an independent test.

## What else I tried

- **Matched-prompt hard negatives:** a small gain, 56.8% against 56.0% on one fold.
- **A Gemini specialist:** better within its model family, 65.6% against 62.5%, but only a small gain overall.
- **Full fine-tuning of ModernBERT:** 50.3% on one fold, and little added to the hybrid.
- **A byte-level language model for each author:** 27.5% on one fold, so I left it out.
- **A larger Qwen3-8B reader:** 55.9% on a holdout, with no measured gain when blended with the public
  community pipeline.

The public community pipeline scores 75.6% on the leaderboard. It is the work of other Kaggle contributors,
not mine, and I studied it separately without beating it.

## Methods

Word and character TF-IDF, stylometry, causal token statistics, LoRA and QLoRA post-training, ModernBERT
fine-tuning, PyTorch/XLA training on TPU v5e-8, prompt-grouped cross-validation, out-of-fold probability blending
and paired bootstrap tests.
