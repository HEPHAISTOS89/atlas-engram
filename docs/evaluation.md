# Where ATLAS works and where it fails

[Reproduce](reproduce.md) · [Raw outputs](measurements/) · [Engineering and QA ledger](validation.md)

**Main finding:** the evidence engine is useful for changing an assumption and recomputing a scoped answer. It is not always the best search engine. Full hybrid ranking beats the bounded browser ranker on SciFact. The local classifier misses most real contradictions.

## Protocol

Compare methods within a table, not across corpora. The [grader](../bench/metrics.ts) deduplicates IDs preserving rank. Precision divides by K even when fewer results are returned. Recall divides by relevant items. MRR uses reciprocal rank of the first hit within K, zero on a miss. Binary nDCG discounts later hits by log base 2 of rank plus one and divides by ideal gain at K. These are macro means. Citation quality separately uses micro counts. Latencies use nearest ranks. Repeated observations are correlated; no significance or general superiority is inferred.

### 1. Find a paper — K = 10

[BEIR SciFact](measurements/scifact.json): 300 test queries, 5,183 abstracts, 339 positive query–document pairs. No revision graph here. Full dense and hybrid score every document. The bounded ranker embeds at most 128 candidates per query.

| Method | Recall | Precision | MRR | nDCG |
|---|---:|---:|---:|---:|
| Lexical | 0.7788 | 0.0857 | 0.6341 | 0.6638 |
| Vectors only | 0.7670 | 0.0863 | 0.5821 | 0.6219 |
| Lexical + concepts | 0.7613 | 0.0840 | 0.6162 | 0.6454 |
| Full hybrid | 0.8432 | 0.0943 | 0.6829 | 0.7177 |
| ATLAS bounded reranker | 0.8199 | 0.0920 | 0.6793 | 0.7097 |

Against lexical search, bounded nDCG improved on 62 queries, fell on **21** and tied on 217. Full hybrid scored higher on average. This is not an answer-quality evaluation.

### 2. Find a supporting sentence — K = 3

[SciFact development rationales](measurements/evidence.json): 188 claims, 2,155 candidates and 366 labeled sentences. **The cited papers are supplied.** This conditional experiment is not end-to-end evidence discovery.

| Method | Recall | Precision | MRR | nDCG |
|---|---:|---:|---:|---:|
| Lexical | 0.6400 | 0.3475 | 0.6498 | 0.5992 |
| Vectors only | 0.6182 | 0.3457 | 0.6569 | 0.5946 |
| Hybrid | 0.6606 | 0.3582 | 0.7030 | 0.6347 |

### 3. Find financial evidence — K = 3

[FinQA development split](measurements/finqa.json): 883 questions, 26,834 candidates and 1,513 relevant items. All methods receive the same known page and header-enriched row strings. Scoring uses the annotated paragraph or table-row identifiers, including header evidence. No target numbers, answer programs or gold selections generate candidates. The experiment does not execute FinQA programs.

| Method | Recall | Precision | MRR | nDCG |
|---|---:|---:|---:|---:|
| Lexical | 0.7086 | 0.3605 | 0.7212 | 0.6631 |
| Vectors only | 0.7208 | 0.3707 | 0.7524 | 0.6873 |
| Lexical + concepts | 0.7172 | 0.3662 | 0.7367 | 0.6784 |
| Full hybrid | 0.7419 | 0.3816 | 0.7627 | 0.7067 |
| ATLAS bounded reranker | 0.7419 | 0.3816 | 0.7627 | 0.7067 |

Bounded vs lexical recall: **86 gains, 37 losses, 760 ties**. The cap reduced the candidate pool in only five cases. Full hybrid tied the bounded method. All required rows appeared in the first three on 60.5% of questions, falling to **35.5%** for the 467 multi-row questions. Do not trust an apparently relevant passage as a complete calculation.

### 4. Retrieval, two RAG readers, and verified investigation

[Item-level results](measurements/answers.json) · [Qwen results](measurements/instruct.json) · [Probe generator and scoring](../src/evaluation/battery.ts).

Seed 401 produces 44 English questions in 22 pairs: 18 on public extracts, 26 synthetic. These are **development-visible diagnostics of supported operations**, not a blind accuracy estimate. The ranking table uses K = 5 and 32 probes with reference targets. The other 12 require abstention.

| Method | Recall | Precision | MRR | nDCG |
|---|---:|---:|---:|---:|
| Lexical, raw passages | 0.8125 | 0.2375 | 0.8438 | 0.7909 |
| Vectors only, raw passages | 0.7891 | 0.2625 | 0.7161 | 0.7075 |
| Hybrid, raw passages | 0.7969 | 0.2313 | 0.7656 | 0.7608 |
| Hybrid, visible passages | 0.7969 | 0.2313 | 0.8125 | 0.8004 |
| Scoped graph and time | 0.9219 | 0.3312 | 0.9375 | 0.9254 |
| ATLAS final cited references | 1.0000 | 0.3625 | 1.0000 | 1.0000 |

The raw baselines flatten records into passages without the graph's revision logic. The scoped ablation applies visibility before ranking. The graph path consolidates observations. The final row scores selected citations **after reasoning**, not a drop-in replacement for a search result. Raw vector contexts included 37 out-of-scope reference occurrences; that is not a count of false claims generated.

| Generation / reasoning pipeline | Correct target | Output |
|---|---:|---|
| Classic vector RAG → FLAN-T5-small | 0/44 | Short answer |
| Graph + time → FLAN-T5-small | 2/44 | Short answer |
| Classic vector RAG → Qwen2.5-1.5B-Instruct Q4_K_M | 11/44 | Short answer |
| Graph + time → same Qwen model | 22/44 | Short answer |
| ATLAS typed investigation and verification | 44/44 | Value or status, evidence scored separately |

Lexical, vector and hybrid rank. RAG adds generation. Graph + time restricts and structures context. ATLAS can use the workspace, calculate and verify, not just read five passages. This is a **tool, scope and compute advantage**, not a controlled claim about the best model. Both Qwen arms got 0/10 growth questions right. The 88 Qwen outputs came from frozen prompts; subsequent retrieval produced identical prompts. Two responses in each arm reached the generation cap. A 120.77 s maximum vector-RAG latency on this shared host is retained; its cause was not isolated.

The [scalar grader](../src/evaluation/battery.ts) checks one numeric token after normalization (absolute tolerance < 0.000051) or a restricted status vocabulary. Explanations with extra numbers can fail. It is not a judge of prose. The **typed pipeline** has additional tests:

- Numerical targets: 30/30, including 6/6 public growth questions. Calculated by typed operators, not generated by an LLM.
- Citation precision 58/58; coverage 58/58. A valid citation resolves to an available source and nonempty quote. Reference-ID agreement is not human entailment review.
- Unsupported assertions 0/32 by target and exact evidence-set checks; abstentions 12/12; both phrasings right on 22/22 pairs. A new seed is not a new language test.
- Complete investigations (answer, evidence, verified reviews) 44/44. 88/88 reviews accepted and 88/88 deliberately altered changed-ID lists rejected. This does not test every possible corruption.
- Tool counts P50 / P95 / P99: 11.00 / 15.00 / 15.00. One instrumented stage, review or verification is one call, including any replay inside it. Wall time including checks: 1.55 / 14.45 / 38.96 ms. Process CPU: 1.58 / 8.19 / 53.20 ms. Excludes precomputed semantic ranking, generation baselines and deliberate tampering. Zero remote model calls and API fees; local compute and downloads still cost resources.
- [Noise sweep](measurements/quick.json): 72 trials at each of 0, 12, 48 and 150 distractor documents. All 288 passed; six patterns over twelve seeds, not 288 independent tasks. [MCP stress](measurements/noise.json) separately mixed 20 real Alaska Air observations with 10,000 synthetic distractors in 105 sources and checked the result and the exact quotations.

### 5. Reader accuracy and disagreement

[Extractive QA](measurements/reading.json): a balanced, SHA-ordered SQuAD 2.0 development sample, 160 answerable + 160 unanswerable. Search is sparse within the given article, not all Wikipedia. A question unanswerable in one paragraph can have an answer elsewhere in the article.

| Input | Exact incl. abstentions | Mean token F1 | Answerable exact | Correct abstentions | False suggestions |
|---|---:|---:|---:|---:|---:|
| Given paragraph | 252/320 | 0.824 | 122/160 | 130/160 | 30/160 |
| Top four within article | 218/320 | 0.715 | 98/160 | 120/160 | 40/160 |

[Contradiction test](measurements/evidence.json): 74 confident calls among 338 labeled claim–rationale pairs at threshold 0.80; 67 correct. Of 43 flagged contradictions, 36 were correct: **83.7% precision, only 29.5% recall** against 122 actual contradictions. The extra 107 unlabeled contexts are not gold neutral examples. The classifier provides leads, not verdicts. Comparable numeric conflicts follow a separate deterministic path.

### 6. Historical accuracy

[Chronology oracle](measurements/chronology.json): six synthetic records, all 12 × 12 × 12 combinations of validity, disclosure and arrival cutoffs. Independent expected states are computed by the study.

- Availability, answer, derived result and citation sets matched on 1,728/1,728 frames. Zero future citations or future values observed. All 862 expected stale states detected, no false stale flags. All 50 expected conflicts identified.
- 10,368 withdrawal transitions including 2,711 required invalidations, with no missed or unnecessary invalidations. All 1,728 retained historical reconstructions matched. Exhaustive on this **finite fixture**, not every revision history.

### 7. Scaling, latency and recovery

[Load measurements](measurements/load.json), Node v24.14.1, Apple M2 Pro arm64. A new process per size, synthetic text already in memory. Warmups: 2 parse / 2 graph / 2 index / 5 rank / 3 investigate. Each cell: **P50 / P95 / P99 in ms**. Ingestion and indexing each have 25 timed samples; P99 then equals the maximum. The JSON includes cold times, CPU, distributions and sample counts.

| Entries | Parse | Build index | Rank, warm index | New investigation | Peak RSS MiB |
|---:|---:|---:|---:|---:|---:|
| 100 | 0.31 / 0.44 / 0.71 | 0.42 / 0.56 / 0.62 | 0.07 / 0.12 / 0.15 | 1.16 / 1.35 / 1.43 | 119.69 |
| 1,000 | 2.45 / 3.45 / 3.49 | 3.97 / 4.63 / 4.72 | 0.53 / 0.70 / 0.82 | 11.63 / 15.97 / 35.43 | 287.28 |
| 10,000 | 24.74 / 26.81 / 34.01 | 43.49 / 46.79 / 54.38 | 5.37 / 6.28 / 7.81 | 121.57 / 133.78 / 134.61 | 477.97 |
| 24,000 | 59.77 / 61.94 / 62.38 | 121.31 / 156.38 / 165.36 | 15.66 / 18.30 / 21.78 | 325.48 / 378.81 / 508.13 | 773.77 |

At 24,000 entries / 200 sources the median-based parse rate was 401,544 entries/s; repeated ranking 63.03 calls/s. The new investigation here is a two-field query **without reviews or neural ranking**. This is not full user-visible latency.

The [real browser test](measurements/browser.json) is one observed run with 10 reports and 21,749 entries. Prepared 2,629,179-byte collection to whole graph: 970.31 ms. Click to report: 5922.76 ms. Relaunch, then a different question: 4948.6 ms. This includes work absent from the microbenchmark. It is not a percentile or PDF ingest rate.

| Workers | Jobs correct | Jobs/s | Enqueue to commit P50 / P95 / P99 ms | Duplicate accepted stages |
|---:|---:|---:|---:|---:|
| 1 | 120/120 | 25.60 | 2410.00 / 4453.00 / 4645.00 | 0 |
| 2 | 120/120 | 45.78 | 1396.00 / 2465.00 / 2564.00 | 0 |
| 4 | 120/120 | 85.88 | 737.00 / 1289.00 / 1340.00 | 0 |
| 4 (kill 3) | 120/120 | 45.11 | 806.00 / 1377.00 / 2604.00 | 0 |

This 600-record-per-project workload includes SQLite WAL, serialized inputs, cold workers, both reviews and a commit, no neural model. Three workers were terminated after claiming tasks. Three retries completed; 480 accepted stages across 120 jobs. Service P99 rose to 2549 ms. Retry is not exactly-once execution.

[Rendering](measurements/frames.json), Chrome 158.0.8127.108. Animation frame gaps (ms):

| Interaction | Draws | Observed Hz | P50 gap | P95 | P99 |
|---|---:|---:|---:|---:|---:|
| cover | 101 | 60.00 | 16.70 | 17.50 | 17.60 |
| trace | 100 | 60.02 | 16.70 | 17.50 | 17.70 |
| 128-point universe | 100 | 59.98 | 16.70 | 17.40 | 17.60 |
| 12,120-point universe | 100 | 59.99 | 16.70 | 17.50 | 17.90 |
| 12,120-point keyboard picking | 99 | 60.01 | 16.70 | 17.70 | 17.80 |

Withdrawal recorded 39 renders over 705.70 ms. Frame callback times are not GPU completion or input-to-photon latency. These are local measurements; other work on the host can affect them. [UI and accessibility limits](validation.md).

[Five sequential transfer rounds](case-study.md) on nine other companies exposed layout and scope errors. Do not count repaired examples as a generalization score. [The two-PDF regression](measurements/release-ui.json) also exercises browser intake from the original files, not from an extracted collection.

## What could reverse the apparent advantage?

A blind set of different filings and independent analyst judgments might reverse the typed pipeline's apparent advantage. Increasing the retrieval budget already changes the search winner. Stronger models, new prompts or a calculator could change the generator comparison. The defensible claim is a traceable local engine with measured trade-offs and failure tests, not a universal gain over RAG.
