# How ATLAS decides what it can say

A claim has to survive a change of evidence. The system keeps the source record, the value read from it and the calculation using it separate. A model score cannot become a financial input simply because it is high.

```text
Browser file / text / sample                Local immutable MCP collection
          |                                              |
  parse and validate <----- common TypeScript intake ----+
          |                                              |
  IndexedDB + version checks                     SQLite WAL + leases
          |                                              |
  pinned working view  -> availability -> observation graph -> retrieval
                                      |                  |
                               typed operations <--- question plan
                                      |
                        provenance + numeric cross-check
                                  /       \
                         withdrawal        chronology
                                  \       /
                          replay verification -> result
```

The browser and CLI share the engine. They do not synchronize storage. The site is static and does not expose a remote document API.

## 1. Define the view first

[Sources and entries](../src/engine/model.ts) carry the text, URL if supplied, normalized label, amount or statement, units, locator and any extracted entity and period. Importers retain the relevant original line, row or passage of the **extracted text**, not an immutable copy of every original binary. PDFs and HTML can lose layout. Issuer, accounting basis, date and scale matter more than lexical similarity.

[Visibility](../src/engine/evidence.ts) evaluates a validity interval (end exclusive), disclosure date and, when present, an arrival cutoff. A correction links to an earlier record. The affected set is recalculated using eligible revisions, exclusions, absent owners and backup assignments. Removing the correcting document is not evidence that the original must be reinstated. Time travel and simulation are distinct. A saved frame also pins source and rule horizons so a later backdated import cannot change the old run.

Observations coalesce under normalized field identities. Matching support is retained; irreconcilable readings remain conflicts. The numeric intake tracks scaling, annual vs quarter context and explicit precision where recognized. Incomplete statements, segment context and unknown units remain risks. Do not assume a label is an identifier across accounting definitions.

A graph evaluation establishes dependencies and reverse edges. Arithmetic uses validated inputs and compatible units. Changing evidence rebuilds the affected view rather than editing a previously approved answer. This favors legible semantics over incremental update complexity. It is **not** an unbounded graph database. The [relations index](../src/engine/relations.ts) supplies separate navigable entity, disclosure, measure, period, decision, team, custodian and reference links. A shared topic is not a proof edge.

## 2. Plan, retrieve, challenge

- [Investigation](../src/engine/investigate.ts) and [routing](../src/engine/analysis/route.ts) try scoped facts, typed queries and period-aware comparisons. They can switch strategy when an exact match fails, look up attribution and call a second retrieval on a named source. The planner is deterministic and bounded, not a swarm of general-purpose LLMs. It can return passages or abstain rather than invent a formula.
- [Sparse search](../src/engine/search.ts) combines lexical scoring, a curated concept vocabulary and link evidence. [Neural candidates](../src/neural/candidates.ts) cap the browser budget at 128, taking up to 96 ranked hits and sampling the remainder when over budget. This can lose a relevant result before semantic reranking. Explicit references such as `[[Decision log]]` can trigger [bounded follow-up](../src/engine/analysis/links.ts). Ambiguous, cyclic and out-of-view references do not license unrestricted crawling.
- [Worker orchestration](../src/ui/runtime.ts) uses a local ONNX encoder, a query worker and, when indicated, a reader for text spans. Model retrieval and span suggestions are optional; the numeric path does not take an approximate model response as truth. The host [vector provider](../src/neural/provider.ts) receives only scoped candidate text and must return finite, normalized vectors of consistent dimension. A replacement is a developer integration, not a bundled hosted-provider menu. Credentials do not belong in files or client code.
- [Audit](../src/engine/analysis/audit.ts) reconstructs calculations independently of the planner and main arithmetic code, using rational operations where applicable. [Two reviewers](../src/engine/review.ts) test withdrawal and earlier disclosure on the pinned case. The browser can run them in parallel nested workers with a direct fallback. Proposals must replay. These checks share parsed evidence; they cannot discover every incorrect extraction.
- [Evidence experiments](../src/engine/experiments.ts) search bounded, replayed witness sets rather than claiming every minimum cut. Coverage and handover rankings use declared dependencies. [Semantic contradiction checks](../src/ui/ConflictLab.tsx) compare up to 16 passages, show uncertainty and never silently overwrite the graph.

## 3. Failure boundaries

| Concern | Browser | Optional batch runner |
|---|---|---|
| Persistence | [IndexedDB](../src/ui/storage.ts), project epochs, version check and pending investigations; run snapshots | [SQLite](../engram/journal.ts), immutable revision plus event journal; local private database |
| Scheduling | Web Workers; 10 pending items per project; 120 s investigation deadline, 90 s embedding request limit, 25 s reader budget | [Worker pool](../engram/pool.ts), transactional claims, finite leases, 3 attempts, 512 active jobs |
| Recovery | User can resume a pinned question; recomputes, not a suspended stack | [Inquiry → two challenges → verification](../engram/process.ts); expired work may be retried; stale lease results are fenced |
| Isolation | Separate projects, project-scoped worker cache, isolation by browser origin/profile. No tenant authentication | Separate private database paths under the OS account. Not cross-user service isolation |
| Observation | Local stage timings, selected evidence, model progress and failure states | Local events, job state, stage times, queue latency, CPU and process memory in the load study |

The encoder batches up to eight uncached strings and clears its memory map past 600 keys. Changing project clears its namespace. An idle worker is released; this is not secure erasure. Index and graph construction remain local. The stress study reports **retrieval with a reused index** separately from a **new investigation**.

A journal result is published only after replay and review checks. A worker can execute twice; a lease does not imply exactly-once computation. The SQLite journal is for one host and should not be placed on a network filesystem. It does not provide cluster replication, encrypted backups or failover to another machine.

## 4. Interaction and privacy boundaries

[Spatial layout](../src/space/arrangement.ts) computes positions and edges from the selected graph. Withholding keeps a stable pre-experiment layout for comparison; rewinding recalculates the historical view. Three.js is an optional display layer, not the inference engine. A flat projection remains usable if WebGL fails.

The public build uses a restrictive [content policy](../vite.config.ts). Local processing still requires trust in the delivered JavaScript, browser and device. Opening a source link is an explicit navigation to an external publisher. Downloaded models, application files and ordinary web-server request metadata are distinct from uploaded documents. An exported archive contains data; store it accordingly. Never use real customer records for the hosted portfolio demonstration.
