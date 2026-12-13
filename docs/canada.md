# Canada · can the reader distinguish annual growth from a headline?

**TD Bank Group** is the only issuer in this three-company sample whose FY2025 net income grew over 100 percentage points faster than revenue. Remove the 100-point hurdle and **Agnico Eagle** also qualifies. This is a comparison of reported growth rates, not a recommendation, an organic-growth measure or a comparison of dollar levels.

**What this proves:** the repaired reader can reproduce this result from three full public PDFs via local MCP, with a source for each of the 12 operands. **What this does not prove:** success on RBC's live test. The [public brief](https://hackthenorth2026.devpost.com/) calls for immediate transfer to a new industry. The two additional sectors below both exposed problems before repair. The questions here are original analogues, not official questions. No sponsor dataset, live judging or official score is involved.

## Try the comparison

Import [canada.atlas.json](../research/canada.atlas.json) into an empty workspace. It contains just three manually normalized CSV extracts with dates, units and links to the original pages. There is no question, formula or answer in this file. It tests the calculation and citation flow, **not PDF extraction**.

> Which companies grew net income more than 100 percentage points faster than revenue from 2024 to 2025?

| Issuer and original PDF | Scale | Revenue, FY24 → FY25 | Net income, FY24 → FY25 | Growth gap |
|---|---|---:|---:|---:|
| [TD Bank Group, p. 22](https://www.td.com/content/dam/tdcom/canada/about-td/pdf/quarterly-results/2025/q4/q4-2025-news-release-en.pdf#page=22) | CAD millions | 57,223 → 67,777 | 8,842 → 20,538 | +113.83 pp |
| [Agnico Eagle, p. 96](https://s205.q4cdn.com/243646470/files/doc_financials/annual/2025/2025-Annual-Report.pdf#page=96) | USD thousands | 8,285,753 → 11,907,851 | 1,895,581 → 4,461,461 | +91.65 pp |
| [Shopify, p. 4](https://s27.q4cdn.com/572064924/files/doc_financials/2025/q4/Shopify_Investor_Press_Release_Q4-25_FINAL.pdf#page=4) | USD millions | 8,880 → 11,556 | 2,019 → 1,231 | −69.16 pp |

For each issuer, compute `100 × (income25 / income24 − revenue25 / revenue24)` before rounding. TD's year closes in October, the others in December. These are issuer fiscal years, not identical windows. TD uses reported consolidated income, not income available to common shareholders. Shopify's printed revenue subtotal is unlabeled; it reconciles to its two component rows in **all four** columns. Agnico's sole consolidated revenue line is mining operations. No exchange rate was assumed.

## What failed, what changed

The [reference sheet](../research/canada-reference.ts) and question set were recorded from the issuer statements before the first reader run. The raw path supplies only an issuer, source title, URL, dates and the full PDF text layer, never the gold labels, page numbers, units or row locations. The deterministic reader runs locally; MCP transports the sources over stdio, not the answers.

| Case | First observation | After repair on those same documents |
|---|---|---|
| TD, then add technology and mining | [Baseline](measurements/canada-first.json): 0/4 at TD. The 150-page report exceeded the old 125-page limit. With two 75-page parts, 0/12 supported. The hand-entered CSV was already 12/12. | [Replay](measurements/canada.json): 4/4 TD, **12/12** on both the identical split packet and the new unsplit path. The unsplit packet has 187 pages and 3,111 entries. TD is a subset, not another four targets. |
| Energy · [Enbridge, PDF p. 6](https://www.enbridge.com/investment-center/reports-and-sec-filings/-/media/Enb/Documents/Investor-Relations/2025/2025_Q4_Financial_Statements_MDA_Final.pdf?hash=3093B35A6A8F697F9D2DC805DD34D916&rev=89702036ee3f4ac1998fe401637ad605#page=6) | [First run](measurements/canada-energy-first.json): 0/4. Alternative schedules conflicted with operating revenue, and the consolidated earnings row was missed. The additional operating-income query worked. | [Replay](measurements/canada-energy.json): 4/4. Revenue 53,473 → 65,194 and earnings 5,631 → 7,789 in CAD millions. All columns reconcile earnings to pretax income less tax, before shareholder allocation. |
| Apparel · [Gildan, PDF p. 27](https://gildancorp.com/media/uploads/events/event/press_release/bgildan_q4_2025_earnings_press_release.pdf#page=27) | [First run](measurements/canada-apparel-first.json): 0/4, **one false report**. A hard wrap detached the exclusion on p. 2; USD 3,403 million was not reported consolidated FY2025 sales. | [Replay](measurements/canada-apparel.json): 4/4. Sales 3,270,590 → 3,619,236 and net earnings 400,865 → 398,879 in USD thousands. The two year ends move by a day. Net earnings include discontinued operations. |

These are **retested examples**, not blind scores. The first three PDFs were measured against `c9203bda`. The energy and apparel inputs were each introduced after freezing the preceding reader; their first-run results record different engine digests. The five PDFs cover 339 pages in three exercises, not a single simultaneous load. The annual counts cover only the specified fields. They are not general precision, recall or citation-accuracy estimates.

**Missed before the dedicated event-date repair:** the acquisition date on [Gildan p. 1](https://gildancorp.com/media/uploads/events/event/press_release/bgildan_q4_2025_earnings_press_release.pdf#page=1) is December 1, 2025. The question “When did Gildan complete its acquisition of HanesBrands?” returned related passages, not the date or the relevant line. The apparel replay reports this separately; the numeric assertions do not turn that miss into a pass.

## Audit and negative controls

- A supported annual cell must be reported with the exact value, currency, issuer, metric and year. Its source URL, PDF page, extracted line and complete numeric token must match. CSV checks use the exact row and year column. The comparison additionally checks all cited labels and locators, unrounded endpoint-based growth rates and both selection thresholds.
- The [control run](measurements/canada.json) adds 8,000 repetitive synthetic passages plus one explicitly false conflicting value. The 12-source packet arrives in four MCP pages. Before the conflict date, the hurdle answer retains all 12 real citations. This is lexical clutter, not 8,000 independent financial documents.
- Asking for FY2025 Agnico income before the report cutoff yields no certified answer. By June 30, 2026 it is reported. Adding the synthetic July 1 contradiction produces a conflict with both values; excluding that source restores the original amount. The availability dates model conservative cutoffs, not verified first-publication timestamps. The mixed-currency dollar ranking and FY2028 Shopify sales are both refused.
- [Regression snapshot](measurements/canada-regression.json): the original 20 report files retained all 595 numeric observations, in order, with identical labels, values, units and locators. The digest also binds original file bytes. This tests compatibility, not whether those observations are true.

## Reproduce

Use Node 24 and the repository's locked dependencies. For a network-free packet and parser test, run `node --test test/canada.test.ts`. To exercise full extraction, save **the five linked PDFs** under `work/canada/` as `td.pdf` (TD), `aem.pdf` (Agnico), `shop.pdf` (Shopify), `enbridge.pdf` and `gildan.pdf`. The scripts check SHA-256 and page counts before measuring; changed files are rejected. No PDFs or complete text layers are bundled.

```sh
node research/canada.ts
node research/canada-transfer.ts
node research/canada-transfer.ts --apparel
# Optional, with the original field/, transfer/ and blind/ corpora:
node research/canada-regression.ts work
```

For a private import of all three main text layers, add `--packet` to the first command. It creates `work/canada/raw.atlas.json` without overwriting an existing file. The ordinary commands print the measurements before checking numeric expectations. Do not confuse a successful numeric replay with proof of an unseen-domain pass. [Reader limits](../src/engine/intake/README.md) still apply, including 200 pages per text-based PDF, 6,000 entries per source, 24,000 per collection and no OCR.

## Final untouched transfer · aerospace manufacturing

**Failed — 2 of 4 annual cells supported, 2 wrong amounts reported.** The industry, issuer, three questions and acceptance criteria were fixed before opening the [Bombardier FY2025 filing](https://financialfilings.com/filings/bombardier-inc/annual-report/2026/47674615/). A separate reader snapshot was kept for the experiment. All 172 PDF pages went through the same local MCP path in one source. The [original result](measurements/canada-holdout.json) retains the engine and checker digests, input hash, queries, cites and failed checks. No parser changes or second attempts were made for this measurement.

- **What worked:** consolidated net income was correctly reported at USD 370 million in FY2024 and USD 928 million in FY2025. The reader declined to supply FY2028 revenue.
- **What failed:** the [consolidated statement on PDF page 103, printed page 101](https://cdn.financialreports.eu/financialreports/media/filings/42603/2026/RNS/42603_rns_2026-02-12_89053b4a-86f3-4e9a-9e44-f3613c55f76d.pdf#page=103) shows revenue of USD 8,665 million and USD 9,551 million. Its separate notes column precedes the revenue figures. The system instead relied on [page 91](https://cdn.financialreports.eu/financialreports/media/filings/42603/2026/RNS/42603_rns_2026-02-12_89053b4a-86f3-4e9a-9e44-f3613c55f76d.pdf#page=91), a summary without a local scale, and certified **USD 8,665 and USD 9,551**. The unit error is a factor of one million.
- **Why the answer alone is misleading:** both revenue operands were off by the same factor, so the reported growth rates (150.81% for income and 10.23% for revenue) and the direction happened to be correct. The comparison still failed the predeclared evidence test. Matching the printed digits is not enough.

To repeat, save the linked full PDF as `work/canada/bombardier.pdf` and run `node research/canada-holdout.ts`. The [checker](../research/canada-holdout.ts) prints measurements and **exits 1** if acceptance fails. Compare the engine digest before treating a replay as equivalent to the initial snapshot. This is one deliberately narrow transfer test, not a population estimate or an official challenge result.


### Local edition replay · after diagnosis, not a holdout

A PDF with a currency-and-magnitude heading and a bare dollar summary no longer silently promotes those digits to full dollars. An explicit Notes column permits a bounded list of indices before a currency glyph if all subsequent columns align. [Bombardier replay](measurements/edition/aerospace-replay.json) passes all four tests on the **same** filing, with p. 103 as evidence. This repair does not change the original failed grade. The [apparel replay](measurements/edition/apparel-replay.json) now also finds the exact Gildan closing date. The [regression check](measurements/edition/regression.json) preserved 595 earlier numeric observations, not 595 independently verified truths. See [method and limitations](edition.md).
