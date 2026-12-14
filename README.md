# Tracefold

**Did the company that owns Tideglass really earn $418 million in revenue?**

Tracefold helps you check financial claims across documents. It shows the exact source of a number, how the records connect and what happens if a key document is missing.

**Who it’s for:** Financial analysts, auditors and researchers who need to show where a number came from.

[**Try Tracefold**](https://hephaistos89.github.io/atlas-engram/) · [Watch the 73-second demo](https://hephaistos89.github.io/atlas-engram/film/) · [Download the local app](https://github.com/HEPHAISTOS89/atlas-engram/releases/tag/v2.3.0)

No account, installation or API key needed for the online demo.

[![Tracefold shows the five records behind the $418 million answer and a button to remove the brand register](docs/tideglass.png)](https://hephaistos89.github.io/atlas-engram/)

## Try it yourself

1. Select **Try demo**. Tracefold checks seven records to find the 2025 revenue of Tideglass’s parent company.
2. Select **Explore evidence**. Follow five records from the Tideglass brand to Skerry Holdings. Its accounts show **418** in a table measured in millions of US dollars.
3. Return to the answer and select **Run without Brand register**. The result changes to **Unknown**. Select **Original** to bring the evidence back.

**Why did the answer change?** The number is still in the accounts. The missing register was the link between Tideglass and its owner. Without it, the documents no longer prove that the number answers your question.

[Try public company filings](https://hephaistos89.github.io/atlas-engram/#/portfolio/investigate) · [Explore the test results](https://hephaistos89.github.io/atlas-engram/#/evaluation)

## Where this can be used

The demo checks company reports. The examples below are potential uses, not customer deployments. Other fields would need their own document rules and tests.

| Field | Question a team could investigate |
| --- | --- |
| Banking | Which filing confirms who owns a company applying for a loan? |
| Investment research | Which row in the annual report supports a revenue estimate? |
| Audit and compliance | Does a corrected filing change a figure used in an audit? |
| Legal services | Which contract amendment changed a payment deadline? |
| Scientific research | Which studies support a finding, and which disagree? |
| Enterprise knowledge | Which policy was in effect when a team made a decision? |
| Insurance | Which parts of a claim still have evidence if a receipt is missing? |

## Engineering skills and technologies

| Area | Skills and technologies |
| --- | --- |
| Document processing | PDF.js, optical character recognition (Tesseract.js), table extraction |
| Information retrieval | Hybrid search, text embeddings, reranking, MiniLM, ONNX Runtime Web |
| Agent engineering | Investigation planning, source verification, dependency graphs, temporal reasoning |
| Web and data systems | TypeScript, React, Three.js, Web Workers, IndexedDB, SQLite |

### How it works

- [Search](src/engine/search.ts) finds relevant text and table entries. Small AI models run in your browser.
- [The investigation engine](src/engine/investigate.ts) checks the sources and calculations. You can inspect the steps and open the original records.
- [The evidence engine](src/engine/evidence.ts) tracks which conclusions depend on each source. It can also show what was known on an earlier date.

**Limits:** The demo uses seven fictional records. The film imagines a million documents; it does not measure performance at that scale. Tracefold supports a limited set of English questions. If it cannot understand your wording or verify an answer, it may return **Unknown**.

Use public or fictional documents on the demo site. For private testing, run the app locally in a separate browser profile.

[Architecture](docs/architecture.md) · [Browser tests](test/studio.spec.ts) · [Benchmarks and limits](#benchmarks-and-limits) · [Case study](docs/case-study.md)

<details>
<summary>Run locally</summary>

Use Node **24.14.1** (see [`.nvmrc`](.nvmrc)). The checkout includes about 140 MB of model assets so inference works without a model service.

```sh
npm ci --ignore-scripts --no-audit --no-fund
npm run verify
npm start
# open http://127.0.0.1:4311/
```

Use `npm run dev` instead of `npm start` for editing. Do not open `index.html` as a file. For [browser tests, data acquisition, optional CPU baselines and load tests](docs/reproduce.md) follow the detailed instructions.

</details>

## Benchmarks and limits

In one [ownership test](bench/disclosures.ts), Tracefold answered 70 of 70 synthetic cases correctly. It also missed most contradictions in a [separate test](docs/measurements/evidence.json): it found 36 of 122. Review the cited records before relying on an answer.

<details>
<summary>Full results, failures and test methods</summary>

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

</details>

An independent adaptation of a public financial research challenge. Not a hackathon submission, affiliation, investment recommendation or enterprise deployment.

## Project notes

ATLAS is the investigation engine and ENGRAM is the temporal store. The repository keeps its original URL to preserve citations and earlier releases. [Case study](docs/case-study.md) · [Earlier editions](docs/local-22.md) · [Original film pipeline](film/launch/README.md)
