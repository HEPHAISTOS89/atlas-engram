# ATLAS × ENGRAM

**What would have to change for this conclusion to fail?** ATLAS is an investigation workbench. It follows evidence through calculations, disclosures and corrections. ENGRAM records when each input was knowable and can replay the investigation with different assumptions.

[**Open ATLAS**](https://hephaistos89.github.io/atlas-engram/) · [100-second film](https://github.com/HEPHAISTOS89/atlas-engram/releases/download/v2.0.0/Atlas.mp4) · [Two-page brief](docs/brief.pdf) · [Case study](docs/case-study.md) · [Evidence & limits](docs/evaluation.md) · [Reproduce](docs/reproduce.md)

[![An actual Apple filing withdrawal: one missing record breaks both growth rates and the comparison.](test/visual/withdrawal-1440.png)](https://hephaistos89.github.io/atlas-engram/#/finance/stress)

## Take it apart

1. Open [The research premium](https://hephaistos89.github.io/atlas-engram/#/portfolio/investigate). Run the question or replace it: **Which companies grew R&D more than 5 percentage points faster than revenue from 2020 to 2025?** Check the endpoints before accepting the result. If a threshold is important, say so.
2. Open a numbered citation. The FY2020 figure can appear in a FY2022 comparative table. Check both the observation and the publication date. Select **Trace calculation** to inspect the inputs.
3. In [Apple’s R&D bet](https://hephaistos89.github.io/atlas-engram/#/finance/stress) withhold the FY2026 10-K. A previously supported **Yes** becomes **Unknown**, not **No**. Restore it, then [compare disclosure dates](https://hephaistos89.github.io/atlas-engram/#/finance/time) before and after November 3, 2026.
4. In [The handover](https://hephaistos89.github.io/atlas-engram/#/network/stress), select **Staff loss → Data systems**. Test a transfer of custody. The organization is synthetic; the graph traversal and recalculation are real.
5. See [Evaluation](https://hephaistos89.github.io/atlas-engram/#/evaluation) for measured results, weaker baselines, stronger baselines, and 44 diagnostic probes you can rerun in your browser.

No account, installation or API key is needed for the live demo. **Use public or fictional inputs there.** Documents and questions are processed in your browser profile; hosting still serves code and models. Other scripts on the same web origin can share browser storage. For private testing, use an isolated local origin and profile, not a shared machine. This is not a hosted data vault.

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

| Evaluation | Observed | What it measures |
|---|---|---|
| [BEIR SciFact](docs/measurements/scifact.json) | 82.0% Recall@10; lexical 77.9%, full hybrid 84.3% | Finding papers for 300 claims. Full hybrid wins here. |
| [FinQA dev](docs/measurements/finqa.json) | 74.2% Recall@3; all required rows on 60.5% of questions | 883 questions given the relevant page. No answer generation. |
| [Chronology](docs/measurements/chronology.json) | 0 future citations in 1,728 cutoff combinations | Controlled six-record scenario; not a universal guarantee. |
| [Extraction](docs/measurements/frozen-first.json) | 25/30 targets on the first Amazon/Nike pass | Five conflicts; 30/30 only [after repair](docs/measurements/frozen.json). |
| [Additional PDFs](docs/measurements/release-first.json) | 0/27 initially, [27/27](docs/measurements/release.json) after repair | Netflix and AT&T. [Reproduce the million-fold unit error](docs/reproduce.md#replay-the-last-failure). |
| [Travel sector](docs/measurements/travel-first.json) | 10/12 on published v2.0.0; two conflicts | [12/12 after repair](docs/measurements/travel.json). [Try a separate two-company import](research/travel.atlas.json). |
| [Contradictions](docs/measurements/evidence.json) | 36/122 labeled contradictions found | The classifier misses most contradictions. Leads require inspection. |
| [Queue recovery](docs/measurements/load.json) | 3 of 3 interrupted jobs recovered; no duplicate accepted stage | Local, single-host fault injection; not cross-region availability. |

The [test ledger](docs/validation.md) maps engineering claims to checks, including failures and unproven properties. [Data and credits](docs/sources.md) · [Film pipeline](film/README.md) · [Portfolio notes](docs/portfolio.md).

An independent adaptation of a public financial research challenge. Not a hackathon submission, affiliation, investment recommendation or enterprise deployment.
