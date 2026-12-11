# Release checklist — Version 1.0

Status: **Version 1.0 final. Design and functionality frozen.** Released on the owner's instruction
(11 Dec 2026), with the decisions below taken as recorded.

## 1. Decisions needed from you before release

| # | Decision | Current state |
| - | -------- | ------------- |
| 1 | **Unpublished research (Papers I and II).** Author approval and the venue's anonymity policy could not be confirmed (the order-to-role README says it is drafted for ARR, January 2027). | The site shows only the CV's research-line names, "Relational learning in Transformers" and "Thematic role representations in pretrained language models", each with a broad description, "manuscript in preparation" and a link to the umbrella repository. It shows **no** manuscript titles, results, figures, co-authors or WIKI-ROLES dataset link. Confirm, or tell me what may be shown. |
| 2 | **Ukrainian–English NMT.** Listed as a collaborative research project with the README's four authors and your stated contribution. No date or publication status is shown. | Confirm the co-authors are happy to be listed, or ask for the author list to be removed. |
| 3 | **OuterNet description.** There is no README, so the one-line summary ("interactive web simulation…") was inferred from the demo. | Confirm the wording, or give me one sentence. The demo link is the new URL, and it was tested reachable. |
| 4 | NameWatch Live, ProtoFly (talking-flies) and capability-gap-discovery are in the network. relational-transfer and the Kaggle "Name That LLM" entry stay out (unpublished paper material / ongoing). | Done. |
| 5 | **Original photograph** moved to `originals/` (git-ignored). Only the 660 px crop is published, as about 4–22 KB WebP. | Done. |
| 6 | GitHub repository setting: Settings → Pages → Source: **GitHub Actions**. | Required to deploy. |
| 7 | **Knowledge network: initial decisions.** `src/data/graph/sources/decisions.json` includes 136 candidates: items already on the site or named in your briefs (public repos, the two public HF datasets, three Spaces) and curated concepts, methods, technologies, lessons, events and interests drawn from public READMEs, the CV and the profile. | Review with `npm run network:review` and change anything. |
| 8 | **Pending network candidates (not published):** repository relational-transfer and dataset WIKI-ROLES (unpublished research, see #1). | Include or exclude in the review studio when the papers are public. |
| 9 | **Obsidian notes:** none approved. No approvals manifest exists, so the network contains 0 vault notes. | Approve notes with `npm run obsidian:review`, then `obsidian:export` and `network:layout`. |

## 2. Content now on the site (sources: approved CV, December 2026; your brief; public READMEs)

- **Profile:** role, affiliation, location, the three-paragraph bio from the brief, interests, news, education,
  experience, teaching and resources, service, languages, and links (email, CV PDF, ACL Anthology, GitHub,
  Hugging Face, LinkedIn, YouTube).
- **Publication:** TACER at GroundLM 2026. The official ACL BibTeX was fetched from the Anthology, and the DOI,
  pages and authors match the brief. The 60.4% / 99.4% figures are framed as results of the 500-query stress
  test, not as a general guarantee.
- **Research:** the published TACER paper (also listed under Publications), two ongoing lines (see §1.1), the planned master's thesis (SE.LLMA, Linköping University,
  supervised by Birger Möell), and the NMT collaboration.
- **Projects (16):**
  - Active: AuditGate (in progress; "not production-validated").
  - Prototypes and hackathons: ProofGraph ("not an official PayPal product; synthetic disputes"), Live
    Interview Translator ("proof of concept"), OuterNet, Adaptive Context Comparison, Constrained Agent Chain,
    Snow Harness Agent, AIneas, Identity Mapper.
  - Completed: AI Fingerprinting ("not proof of authorship").
  - Coursework archive: six repositories.
- **Homepage order:** intro (photo, affiliation, links, CV), bio, interests, current research, news,
  publications, projects, teaching and resources, knowledge network, background.
- **Knowledge network:** 138 nodes and 207 connections in 12 communities. It combines site entries, public
  GitHub/Hugging Face items and curated public knowledge (see §1.7–1.9 and `docs/content.md`). Nodes have typed
  links, a stored layout, and a details panel with connections. It contains no Obsidian notes and no pending items.
- **Awards:** none are claimed. **Project images:** none are used, because no cleared images were supplied.
- **CV PDF:** unchanged, offered at `/documents/Joel_Vazquez_Lopez_CV.pdf`. Its metadata holds only the name.

## 3. Completed checks (11 Dec 2026)

| Check | Result |
| ----- | ------ |
| Clean install (`rm -rf node_modules dist .astro && npm ci`) | ✅ |
| `astro check` | ✅ 0 errors, 0 warnings |
| `npm test`: Obsidian pipeline (synthetic vault), network layer (merge, dedupe, pending exclusion, layout stability, leak check) and site test | ✅ 42/42 |
| Production build: 8 pages | ✅ |
| `check:links`: 918 references, including every network node link, anchors and `/graph#id` deep links | ✅ |
| `check:links:external`: 81 external URLs | ✅ 80 reachable; LinkedIn returns HTTP 999 to bots and is listed as "unverified" |
| `check:privacy`: 122 committable files + 35 built files | ✅ nothing found |
| `check:network`: no pending or excluded candidate in `dist/` | ✅ |
| Manual audit: tracked, untracked and `dist/` files | ✅ no vault data, approval manifests, inventories, credentials or local paths |
| Production preview (`astro preview`) on desktop and 390 px, dark and light | ✅ no horizontal overflow, no console errors |
| Graph explorer: deep link `/graph#publication-tacer-groundlm-2026`, details panel, lenses | ✅ |
| Reduced motion, keyboard focus, skip link, AA contrast tokens | ✅ unchanged safeguards; profile links slightly strengthened |

Re-run all gates with `npm run release:build`; the deploy workflow runs the same gates.

## 4. Links that need a manual check

- LinkedIn `https://www.linkedin.com/in/joel-vazquez-b1782b354/`: blocks automated requests, so open it in a browser.
- The old OuterNet URL (`outernet-demo.netlify.app`) is still reachable but is not used, as instructed.
- The ACL Anthology person page is the "unverified" author page given in the brief.

## 5. Dependencies

- `npm audit` and `npm audit --omit=dev` both report 4 moderate advisories: `css-what` < 8.1.0, via `svgo` →
  `css-select`, pulled in by Astro 7.5.
  - The suggested `npm audit fix --force` would **downgrade Astro to 5.15.9**, so it was not applied.
  - Astro imports svgo only when an SVG optimiser is configured. This site configures none, so the affected
    code never runs, and nothing from it ships to visitors (the output is static).
  - The fix will arrive when svgo moves to `css-what` ≥ 8.1.0 (published 2 Dec 2026).
- Only one dependency was added for v1.0: `@astrojs/sitemap` (the official Astro integration).

## 6. Deployment

- `.github/workflows/deploy.yml` uses the official `withastro/action@v6` + `actions/deploy-pages@v5` on Node 24.
  It runs on push to `main` with `build-cmd: npm run release:build`, so every gate runs again in CI.
- `site` is `https://joel-vazquez-lopez.github.io`, with no `base` (a user site). Pages source: GitHub Actions.
- Project sites keep working alongside it: `/ml-for-language-technology/` and its Git playground are served
  from their own repository, and this site has no path with that name.
- Committed: 122 files (source, content, synthetic-data tests, docs). Not committed: `dist/`, `node_modules/`,
  `.astro/`, `originals/`, anything matching the private-artefact patterns in `.gitignore`.
