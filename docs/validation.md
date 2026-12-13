# Validation ledger · ATLAS × ENGRAM 2.0.1

> Historical validation matrix. See [the local 2.2 contract](local-22.md) and [measured study](measurements/local-22.json) for the current OCR, archive, search and verification work.


> Historical release evidence. Consult the [local edition](edition.md) for changes and replays.

The unit of delivery is a **local-first investigation product with a public browser demo**. The numbers below are observations, not guarantees. In particular, unfamiliar layouts caused substantial errors. Repaired examples stay in the regression suite but stop being unseen tests.

[Setup & test commands](reproduce.md) · [Run records](measurements/) · [Method & full tables](evaluation.md) · [Architecture](architecture.md) · [User guide](guide.md)

## What can be exercised

| Capability | Reproduction and evidence | Boundary |
|---|---|---|
| Living graph | Open a case, import a source, ask about two fields, trace the computation. [Field run](measurements/browser.json), [geometry](measurements/graph.json). | Computed from available evidence. A topic link is not a proof. |
| Persistent memory | Save a frame, introduce a later correction, revisit the old frame. [Tests](../test/evidence.test.ts), [relaunch](measurements/browser.json). | Browser profile and local SQLite are separate; no cloud sync. |
| Investigation | [First-time question tests](../test/analysis.test.ts), [counter-investigations](../test/review.test.ts), [audit](../test/audit.test.ts). | Bounded specialists share an evidence model. They are not independent human analysts. |
| Contradictions | Compare two issuers or years before comparing values, inspect conflicts, attempt a revision. [Numeric](measurements/cross.json), [language](measurements/evidence.json). | Text flags are leads. Classifier recall is low. Disagreement is not automatically settled by majority. |
| Time machine | Move disclosure, validity and arrival cutoffs; compare dates. [Chronology](measurements/chronology.json), [UI](../test/research.spec.ts). | What the supplied records say was knowable, not a complete historical archive. |
| Break the conclusion | Withhold, dispute, change a premise, find witness sets, restore. [Tests](../test/experiments.test.ts), [visible withdrawal](../test/visual/withdrawal-1440.png). | Search is bounded; not an exhaustive enumeration of all cuts. |
| Trace a source | Click a citation, verify the exact row, selected period, normalized operand and link. [Original PDFs in browser](measurements/release-ui.json), [14-reference investigation](measurements/signal.json). | Some records are curated extracts; their line numbers refer to that extract. Dates may be conservative. |
| Organizational loss | In The handover, remove a custodian, team or source; change custody. [Scale-up](../test/enterprise.test.ts), [dependency cases](../test/experiments.test.ts). | 5,000 **synthetic** custodians, 50 teams, 3,200 records. Not inferred tacit knowledge. |

## 42 engineering checks

Unless prefixed, code paths below are relative to [src](../src/). In the check column, **T(name)** runs `node --test test/name.test.ts`, **B(name)** runs `node bench/name.ts`, **UI(name)** runs `npx --no-install playwright test test/name.spec.ts`. Combine T or UI files on a single command. Some experiments need the [data preparation and CPU instructions](reproduce.md). [Tests and environment](measurements/checks.json) contain the actual test names and versions.

### A · Document intelligence

| ID | Property | Implementation · check | What it establishes / limit |
|---|---|---|---|
| A1 | Ingestion | ui/files.ts, engine/collection.ts · T(import), UI(desk), UI(private) | Validates text, delimited input, PDF, HTML and collections. Rejects malformed inputs; not a general office suite. |
| A2 | Text & tables | engine/pdf.ts, html.ts, intake/tables.ts · T(intake), T(financial), `node test/releases.mjs` | Aligned cells and excerpts; no OCR or universal reconstruction of page geometry. |
| A3 | Finance | engine/intake/statements.ts · `node research/release.ts work/blind` | Annual vs quarter, scale, fiscal basis and change columns. [0/27 before repair](measurements/release-first.json), [27/27 after](measurements/release.json). [Additional full filing](measurements/travel.json): 10/12 on v2.0.0, 12/12 after a date-header fix. |
| A4 | Metadata | engine/ingest.ts · T(import), T(intake) | Owners, origin, units, period and temporal bounds; user-supplied metadata is not authenticated. |
| A5 | Deduplication | engine/collection.ts, evidence.ts · T(intake), T(review) | Exact collection duplicates collapse. Distinct provenance and duplicate support survive. No fuzzy global deduplication. |
| A6 | Entity resolution | engine/intake/measure.ts, analysis/catalog.ts · T(intake), T(analysis) | Issuer, label aliases, period and segment context. No global identity registry. |
| A7 | Relations | engine/relations.ts, proofs.ts · T(paths), T(evidence) | References, custody, temporal, topical and typed arithmetic edges. Only recorded or extracted links. |
| A8 | Source preservation | engine/ingest.ts, ui/Forms.tsx · UI(research), `node test/releases.mjs` | Reopens quoted rows and identifies cells. Retains extracted text, not every byte or source URL. |
| A9 | Versions | engine/evidence.ts, archive.ts · T(archive), T(evidence) | Corrections, backdated arrivals, preserved historical frames; depends on explicit revision metadata. |

### B · Information retrieval

| ID | Property | Implementation · check | What it establishes / limit |
|---|---|---|---|
| B1 | Lexical | engine/search.ts · B(scifact), B(finqa) | Sparse baseline ranked against public labels. |
| B2 | Semantic | neural/inference.ts, worker.ts · UI(desk), B(evidence) | CPU embedding similarity; English model, approximate evidence only. |
| B3 | Embeddings | neural/embed.ts, provider.ts · T(provider), `npm run test:models` | Tokenization, pooling and vector validation; limited context. |
| B4 | Hybrid | engine/search.ts, neural/candidates.ts · B(scifact) | Compares sparse, vector and combined rankings, including weaker results. |
| B5 | Reranking | neural/candidates.ts · T(provider), B(finqa) | Up to 128 browser candidates; excluded evidence cannot be promoted. |
| B6 | Graph | engine/investigate.ts, relations.ts · T(paths), `node bench/answers.ts 401` | Scoped observations, dependencies and reference paths vs flat contexts. |
| B7 | Temporal | engine/evidence.ts · T(paths), B(chronology) | Applies cutoffs before retrieval; finite test space. |
| B8 | Multi-hop | engine/analysis/links.ts · T(analysis), T(paths) | Follows explicit multi-record chains and refuses ambiguous, cyclic and hidden links; no unrestricted crawling. |

### C · Agent engineering

| ID | Property | Implementation · check | What it establishes / limit |
|---|---|---|---|
| C1 | Dynamic planning | engine/investigate.ts, analysis/route.ts · T(analysis) | Plans by fields and question, adapts to missing inputs; deterministic English grammar. |
| C2 | Tools | engine/analysis/, [MCP](../mcp/client.ts) · T(mcp), T(analysis) | Retrieval, calculation, attribution and read-only local MCP. Browser does not run an MCP service. |
| C3 | Coordination | ui/runtime.ts, [process](../engram/process.ts) · T(review), T(journal) | Pinned scope, inquiry, two proposals and verification. |
| C4 | Parallel work | ui/investigation.worker.ts, audit.worker.ts, [pool](../engram/pool.ts) · UI(research), B(load) | Counter-investigations can run concurrently; local fallback. No remote fleet. |
| C5 | Failure handling | ui/runtime.ts, [journal](../engram/journal.ts) · T(journal), T(mcp) | Lease expiry, malformed pages, attempt ceilings, failed jobs; does not promise every job succeeds. |
| C6 | Independent verification | engine/analysis/audit.ts, review.ts · T(audit), T(analysis) | Separate arithmetic, references and replay. Shared extraction can still be wrong. |
| C7 | Resume | ui/Restore.tsx, storage.ts · UI(research), T(journal) | Reload a pending question or reclaim expired work. Recomputes rather than resuming CPU state. |
| C8 | Resource controls | ui/runtime.ts, neural/candidates.ts, [journal](../engram/journal.ts) · T(provider), T(journal), B(load) | Time, candidate, queue and retry budgets. No OS resource sandbox. |

### D · AI infrastructure

| ID | Property | Implementation · check | What it establishes / limit |
|---|---|---|---|
| D1 | Local models | neural/ · `npm run test:models`, UI(desk), UI(research) | Encoder, NLI and reader actually execute with locally served weights. Loading bytes still costs time. |
| D2 | Provider boundary | neural/provider.ts · T(provider) | An alternate scoped vector provider can be wired by a developer. Not a user-facing multi-provider chat product. |
| D3 | Indexing | engine/search.ts · B(load), B(scifact) | Separate graph, term and offline vector indexing costs. Local, bounded working set. |
| D4 | Cache | neural/worker.ts, ui/runtime.ts · UI(desk) | Worker cache, project scoping and expiry. Not a shared persistent semantic index. |
| D5 | Asynchrony | ui/investigation.worker.ts, neural/reader.worker.ts · UI(desk), UI(research) | Work off the main UI thread, progress and stale-result guards. |
| D6 | Queue | [journal](../engram/journal.ts) · T(journal), B(load) | Durable leases and staged commits, plus browser pending runs. At-least-once computation. |
| D7 | Observability | ui/Investigate.tsx, [CLI](../engram/cli.ts) · UI(research), `node engram/cli.ts status work/demo.sqlite` | Local timings, retries and tool outputs; no remote analytics required. |
| D8 | Latency & resources | [bench](../bench/) · B(load), B(scifact), `node bench/answers.ts 401` | Wall time, process CPU, peak memory, distributions. Not energy or hardware cost. |

### E · Software and systems

| ID | Property | Implementation · check | What it establishes / limit |
|---|---|---|---|
| E1 | Persistence | ui/storage.ts, [journal](../engram/journal.ts) · `node test/field.mjs`, T(journal) | Process relaunch and reopen. Browser storage may be evicted. |
| E2 | Concurrency | ui/storage.ts, [pool](../engram/pool.ts) · UI(desk), T(journal) | Conflicting tabs, concurrent coordinators and stale lease fencing. |
| E3 | Consistency | engine/evidence.ts, archive.ts · T(evidence), T(archive) | Missing, disputed and superseded are different states. Archives are validated rather than trusted. |
| E4 | Invalidation | engine/experiments.ts · T(experiments), B(chronology) | Distinguishes changed support from changed conclusion; rebuilds affected views. |
| E5 | Interruption | ui/Restore.tsx, [pool](../engram/pool.ts) · UI(research), B(load) | Browser refresh and three terminated workers. No multi-host failover. |
| E6 | Versioning | engine/archive.ts, [journal](../engram/journal.ts) · T(archive), T(journal) | Pinned revisions, optimistic updates, replay of saved evidence. |
| E7 | Isolation | ui/storage.ts, [CSP](../vite.config.ts) · UI(private), UI(desk) | Project, profile, origin and separate private DB files; not a tenant security boundary. |
| E8 | Volume | [Filings](../research/filings.ts), engine/ingest.ts · `node test/field.mjs` | 21,749 entries from ten real files. Collection limits: 12 MiB, 200 sources, 24,000 entries, 6,000 per source. |
| E9 | Scale test | [Load harness](../bench/load.ts) · B(load) | 100–24,000 simulated entries; 1/2/4 workers and interruptions. No claim of scaling to millions or a distributed cluster. |


## Evaluation coverage

Use [the full protocol](evaluation.md) for denominators, precision and timing definitions. The short names below link to primary JSON outputs. These tests ask different questions. **There is deliberately no composite grade.**

| Requested measurement | Observation | Reproduction |
|---|---|---|
| Recall@K | 0.8199 at 10 on [SciFact papers](measurements/scifact.json); 0.7419 at 3 on [FinQA pages](measurements/finqa.json) | B(scifact), B(finqa) |
| Precision@K | 0.0920 and 0.3816 in those same two bounded rankings | Same runs; denominator includes empty ranks |
| MRR | 0.6793 and 0.7627 | Same runs |
| nDCG | 0.7097 and 0.7067 | Same runs, binary labels |
| Passage relevance | 0.6606 hybrid Recall@3 on [188 claims with gold papers supplied](measurements/evidence.json) | B(evidence); not end-to-end |
| Answer accuracy | [44/44 supported probes](measurements/answers.json); [218/320 exact including abstentions](measurements/reading.json) with retrieval within an article | `node bench/answers.ts 401`, B(reading) |
| Financial calculations | 6/6 growth probes, 30/30 numerical targets overall; [raw filing extraction](measurements/filings.json) is a different test | Answers; T(analysis), T(audit) |
| Citation precision | 58 matched / 58 cited | Answers; exact ID, availability and excerpt, not human entailment |
| Evidence coverage | 58 matched / 58 required | Answers; micro count |
| Contradiction detection | 36/43 correct alerts but just 36/122 found on [natural-language pairs](measurements/evidence.json); 50/50 [controlled conflicts](measurements/chronology.json) | B(evidence), B(chronology) |
| Unsupported claims | 0/32 targeted responses violated expected value and evidence checks | Answers; not a claim about arbitrary prose |
| Abstention | 12/12 diagnostics; 120/160 in the reader retrieval condition | Answers, B(reading) |
| Rephrasing | Both forms correct for 22/22 pairs | Answers; paired, not independent |
| Completed investigations | 44/44 with required answer, evidence and verification | Answers; development-visible |
| Tool calls | P50/P95/P99 11/15/15 | Answers; includes reviews and verification, not nested replay |
| Recovery after errors | [3/3 worker losses recovered](measurements/load.json); reload offered a pending run | B(load), T(journal), UI(research) |
| Verification quality | 88/88 accepted reviews and 88/88 rejected altered ID sets | Answers, T(audit); not all possible tampering |
| Cost & duration | P50 1.55 ms wall and 1.58 ms CPU for the symbolic path with checks, no model API fee. [Whole browser run](measurements/browser.json) took seconds | Answers and `node test/field.mjs`; no energy estimate |
| Irrelevant documents | [288 correlated trials](measurements/quick.json); [10,000 MCP distractors](measurements/noise.json) | B(quick), `node mcp/stress.ts` |
| Historical reconstruction | [1,728/1,728 cutoff combinations](measurements/chronology.json) | B(chronology); synthetic six-record fixture |
| Stale knowledge | 862/862, no extra flags | Same fixture |
| Invalidation | 2,711/2,711 support/status/value changes over 10,368 withdrawals | Same fixture |
| Retention | 1,728 retention checks and [one real browser relaunch](measurements/browser.json) | B(chronology), field test; no years-long uptime claim |
| Future information | 0 future citations or future entries in results | B(chronology); finite, not a proof for all inputs |
| Ingestion time | [Parsing by input size](measurements/load.json) vs [browser import](measurements/browser.json) | B(load), field test; import from prepared text is not PDF conversion |
| Indexing time | Term, graph and [dense corpus indexing](measurements/scifact.json) reported separately | B(load), B(scifact) |
| Latency | P50/P95/P99 by stage, service and queue, [tables](evaluation.md) | B(load); nearest rank, P99 may equal max |
| Memory | Process peak RSS by size and worker count | B(load); not browser heap or GPU memory |
| Throughput | 25.60 → 85.88 jobs/s in 1 → 4 worker trials | B(load); no neural inference in this loop |
| Growing corpora | 100, 1,000, 10,000 and 24,000 synthetic records | B(load); 200 sources at the largest size |
| Concurrent load | 120 jobs in each worker setting; fourth run with interruptions | B(load), T(journal) |
| Rendering | [Frame gaps, withdrawal and picks through 12,120 points](measurements/frames.json) | `npm run test:frames`; frame callbacks, not physical display measurements |

### Six comparisons, not six interchangeable scores

| System | Matched experiment |
|---|---|
| 1 · Lexical | Same abstracts, sentences, financial rows and raw probe passages as the corresponding dense ranker. |
| 2 · Vector only | Same candidates. No graph, revisions or generation. |
| 3 · Classic RAG | Vector contexts and [FLAN](measurements/answers.json) or [Qwen](measurements/instruct.json), 44 scalar targets for each model. |
| 4 · Hybrid | Same ranking labels. Full hybrid wins the abstract study. The capped version ties it for financial rows. |
| 5 · Graph + time | Rank visible consolidated evidence; also give this context to the same two generators. Qwen 22/44 vs vector RAG 11/44. |
| 6 · Investigation + verification | Typed operations with workspace access, replay and challenges. Score final references separately. This arm has additional tools and is not a model-only ablation. |

## Product checks and review

- **Unit, integration and regressions.** [104 Node checks](measurements/checks.json), including workers, byte-level imports, MCP, conflict cases, scope and independent arithmetic. The [case study](case-study.md) preserves issuer failures, including those that later passed.
- **Full flow and compatibility.** 23 Playwright checks in Chrome 158 including [six visual references](../test/visual/), 20 non-pixel checks each in Firefox 162 and WebKit 27.2. macOS, no physical phone. The three-engine suite used the shared-date repair. The immediate follow-up to retain a second Visa reference for an explicitly titled twelve-month period was checked on the raw reports, in Node and in the final Chromium build. Browser engine coverage does not establish universal compatibility.
- **Interaction.** [Spatial tests](../test/spatial/) cover keyboard, touch emulation, motion settings, context loss and fallback; [six cases at nine sizes](measurements/readability.json), [flat view](measurements/readability-flat.json). The ten-document test opens a citation, quits Chrome, then starts a new process, checks the same report fingerprint and asks a different question.
- **Accessibility.** [15 views at two widths](measurements/access.json): no automated violations or clipping detected. Four views still merited manual contrast review; 110 computed foreground/background pairs were at least 5.79:1 against their nearest opaque backgrounds. Images inspected. This is not certification, screen-reader user research or analysis of every animated pixel.
- **Privacy.** [Canary test](../test/private.spec.ts) checks requests, headers and bodies, new windows, scripts, sockets, reload and a clean context. Sample data stays separate from personal projects. No claim of encryption, formally audited security, safe shared origins or protection from malicious browser extensions.
- **Independent design critique.** A second AI reviewer who did not implement the UI inspected the local experience and 33 images. It also worked on the investigation engine; this was not a blind user study. The review found a mismatched financial entrance, a three-value citation with unclear column, ambiguous time exclusions and noisy long-source previews. Both financial entrances now lead to the same question. The FY2020 cell is explicit, the time view separates a publication delay from a withdrawal, and the preview prioritizes measured fields. We checked the repairs in browser flows and narrow and wide screenshots. Lost sources and unknown calculations are labeled differently. Reading the trace is more reliable than relying on color.
- **Honest presentation.** Activity comes from completed or in-flight work. A result on a sample graph is not itself a fresh investigation. The [film](../film/README.md) explicitly compresses time. Its organizational scenario is synthetic. The evidence above supports tested flows, not a claim that every conceivable interaction is defect-free.

A public demonstration is not authorization to process confidential bank records. This project is an independent interpretation of a research problem, not a benchmark supplied or approved by a bank.
