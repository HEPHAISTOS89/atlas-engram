# Tracefold

**Find the source behind a financial claim. Remove it and see whether the answer still holds.**

[**Open Tracefold**](https://hephaistos89.github.io/atlas-engram/) · [Watch the film · 73 seconds](https://hephaistos89.github.io/atlas-engram/film/) · [Download for local use](https://github.com/HEPHAISTOS89/atlas-engram/releases/tag/v2.3.0) · [Architecture](docs/architecture.md) · [Benchmarks](#results-worth-inspecting)

[![Tracefold showing the five sources behind Tideglass’s parent revenue and the option to remove the brand register](docs/tideglass.png)](https://hephaistos89.github.io/atlas-engram/)

## Try to break the answer

1. Choose **Try demo**. Tracefold loads seven fictional records and investigates which company ultimately owns the Tideglass brand. No sign-in or API key.
2. Open **Explore evidence**. Follow the ownership chain to Skerry Holdings, then inspect the FY2025 revenue row: **418**, in millions of US dollars.
3. Select **Run without Brand register**. The accounts still say $418 million. Without the link between Tideglass and Meridian Freight, that figure can no longer answer the question. Tracefold returns **Unknown**, not zero.

Try a second investigation with [public company filings](https://hephaistos89.github.io/atlas-engram/#/portfolio/investigate) or explore the [evaluation lab](https://hephaistos89.github.io/atlas-engram/#/evaluation).

**Scope.** The film visualizes a hypothetical million-document archive, not a throughput result. The interactive case uses the same parser as a manual import. The browser runs the investigation locally. Use only public or fictional data on the shared demo origin; for sensitive work, isolate the browser profile and run locally.

## What runs

- A React / TypeScript client, a Three.js map and a 2D fallback. All visible points come from the selected records, typed fields, passages and computations. [How to explore](docs/guide.md).
- An evidence engine with separate effective, disclosure and ingestion times, version-pinned runs, dependency traversal, conflicts and reversible interventions. [Architecture and trade-offs](docs/architecture.md).
- CPU inference via ONNX Runtime Web: a MiniLM retriever, an extractive reader and a contradiction classifier. No OpenAI API, hosted LLM or API key. A bounded English planner dispatches typed operations, a rational arithmetic audit and two counter-investigations. It is **not** an unrestricted language agent.
- A local [MCP tool](mcp/README.md) and an optional SQLite WAL queue with recoverable jobs. The public site uses IndexedDB and Web Workers instead of running a server.

## Run locally

Use Node **24.14.1** (see [`.nvmrc`](.nvmrc)). The checkout includes about 140 MB of model assets so inference works without a model service.

```sh
npm ci --ignore-scripts --no-audit --no-fund
npm run verify
npm start
# open http://127.0.0.1:4311/
```

Use `npm run dev` instead of `npm start` for editing. Do not open `index.html` as a file. For [browser tests, data acquisition, optional CPU baselines and load tests](docs/reproduce.md) follow the detailed instructions.

## Results worth inspecting

The [2.2 lab snapshot](docs/measurements/local-22.json) includes the retrieval, passage, diagnostic, archive and table checks. Older failure reports below preserve the results before repair.

| Evaluation | Observed | What it measures |
|---|---|---|
| [Ownership](bench/disclosures.ts) | 70/70 shuffled synthetic cases; 735/735 withdrawals blocked the amount | One seeded run, in a declared grammar. No industry-wide accuracy claim. |
| [Annual tables](bench/statement-tables.ts) | 271/271 cells after fixing a header-scale error | 20 eligible tables in FinQA dev. CSV, not PDF layout. |
| [Shelf](bench/shelf.ts) | 123,200 short synthetic records; up to 8 readers and 2 writers | Selective local archive queries, not full investigations on the entire corpus. |
| [BEIR SciFact](docs/measurements/local-22.json) | 82.4% Recall@10; lexical 77.9%, full hybrid 84.3% | Finding papers for 300 claims. Full hybrid wins here. |
| [FinQA dev](docs/measurements/local-22.json) | 74.2% Recall@3; all required rows on 60.5% of questions | 883 questions given the relevant page. No answer generation. |
| [Chronology](docs/measurements/local-22.json) | 0 future citations in 1,728 cutoff combinations | Controlled six-record scenario; not a universal guarantee. |
| [Extraction](docs/measurements/frozen-first.json) | 25/30 targets on the first Amazon/Nike pass | Five conflicts; 30/30 only [after repair](docs/measurements/frozen.json). |
| [Additional PDFs](docs/measurements/release-first.json) | 0/27 initially, [27/27](docs/measurements/release.json) after repair | Netflix and AT&T. [Reproduce the million-fold unit error](docs/reproduce.md#replay-the-last-failure). |
| [Travel sector](docs/measurements/travel-first.json) | 10/12 on published v2.0.0; two conflicts | [12/12 after repair](docs/measurements/travel.json). [Try a separate two-company import](research/travel.atlas.json). |
| [Contradictions](docs/measurements/evidence.json) | 36/122 labeled contradictions found | The classifier misses most contradictions. Leads require inspection. |
| [Queue recovery](docs/measurements/load.json) | 3 of 3 interrupted jobs recovered; no duplicate accepted stage | Local, single-host fault injection; not cross-region availability. |

The [test ledger](docs/validation.md) maps engineering claims to checks, including failures and unproven properties. [Data and credits](docs/sources.md) · [Film pipeline](film/README.md) · [Portfolio notes](docs/portfolio.md).

An independent adaptation of a public financial research challenge. Not a hackathon submission, affiliation, investment recommendation or enterprise deployment.

## Project notes

ATLAS is the investigation engine and ENGRAM is the temporal store. The repository keeps its original URL to preserve citations and earlier releases. [Case study](docs/case-study.md) · [Earlier editions](docs/local-22.md) · [Original film pipeline](film/launch/README.md)
