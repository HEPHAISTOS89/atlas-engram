# Case study · An answer that can lose its support

**Question.** Which of three issuers increased R&D more rapidly than revenue over five fiscal years? What did their executives actually say? Could an analyst have reached that conclusion at an earlier date?

**Motivation.** A model can retrieve the correct sentence and still use the wrong time period, reporting scale or company. A more useful system lets the analyst see and remove a premise. ATLAS is an independent interpretation of the public “Signal in the Noise” research problem, not an official RBC evaluation or competition submission.

## What the engine found

[Run the MCP example](reproduce.md) · [Question, steps, numbers and 14 references](measurements/signal.json) · [Source records](../research/issuers.atlas.json)

The 17-source packet includes comparative annual tables and brief context extracts. There are no supplied answer rules in the packet. It was read over six MCP tool pages. We use the five-year interval **FY2020 → FY2025** common to these three series, not trailing calendar years, and cumulative growth, not CAGR. For each variable use (end − start) / start × 100. The growth gap is R&D growth less revenue growth, in **percentage points**.

| Company | R&D, USD millions | Revenue, USD millions | Growth gap |
|---|---:|---:|---:|
| Alphabet | 27,573 → 61,087 | 182,527 → 402,836 | 0.8470 pp |
| Apple | 18,752 → 34,550 | 274,515 → 416,161 | 32.6484 pp |
| Microsoft | 19,269 → 32,488 | 143,015 → 281,724 | -28.3867 pp |

Two issuers clear zero. Only **Apple** clears a strict five-percentage-point threshold. The engine calls out the ambiguity of “significantly”: neither threshold is a significance test. Fiscal years end on different dates; comparable labels do not guarantee identical business cycles.

**Attribution matters.** Alphabet's CFO discussed compensation and depreciation for a quarter. That is not a five-year causal explanation. Apple's filing provides context but not a direct executive statement in this packet. The output preserves the gap. Substituting the filing for an executive interview would be a failure even with perfect arithmetic.

## Two different source checks

1. **Different publishers, same underlying accounts.** A [cross-check](measurements/cross.json) compares Apple's published accounts with a separately published S&P Global series via Stock Analysis. Both give R&D / revenue of 8.3021% for FY2025. The ratio has four references. Either publisher can be removed; removing both makes it unknown. A separately injected disagreement is synthetic. This is corroboration across publications, not two independent audits or measurements of the company.
2. **Different original files.** [Six Microsoft annual reports and one transcript](measurements/reports.json) yielded 18/18 checked annual metrics against a structured reference drawn from the same reports. [Ten full sources](measurements/filings.json) include these files, an Intuit annual filing, a Starbucks report and Adobe's quarterly filing. The 29/29 targets apply to the three additional documents only. No claim of perfect extraction over all 21,749 entries. The browser [reopened that collection](measurements/browser.json), preserved the previous answer and processed a different Adobe question.

## What broke before it worked

The first evaluations used issuer material outside the built-in cases. We compiled reference values separately; the parser received document text and bibliographic metadata, not target cells. Once used for diagnosis, each set became a regression test. These are sequential engineering observations, not independent blind trials. The receipts record source digests; where an earlier engine is not shipped, the historic pass cannot be recreated simply by running the current checkout.

| New files | Initial hits | After repair | Failure exposed |
|---|---:|---:|---|
| Stryker and Visa | [0/24](measurements/transfer-first.json) | [24/24](measurements/transfer.json) | PDF statement boundaries, unit scale, adjacent quarters |
| UPS and Home Depot | [4/25](measurements/new-sector-first.json) | [25/25](measurements/new-sector.json) | HTML statement structure, quarterly and fiscal columns, year ending in the next calendar year |
| Coca-Cola | [9/15](measurements/basis-first.json) | [15/15](measurements/basis.json) | Scope of revenue labels and investee schedules |
| Amazon and Nike | [25/30](measurements/frozen-first.json) | [30/30](measurements/frozen.json) | Five conflicts: allocations and channel-level figures incorrectly competed with consolidated totals |
| Netflix and AT&T | [0/27](measurements/release-first.json) | [27/27](measurements/release.json) | Split quarterly and annual dates, intervening percent-change columns, a scale hidden by an unaudited subheading |

**What zero means.** In this pair, the initial engine missed 25 targets and reported two net income amounts a factor of a million too small. The [reference sheet](../research/release.ts) was specified from the [Netflix letter, p. 12](https://s22.q4cdn.com/959853165/files/doc_financials/2025/q4/FINAL-Q4-25-Shareholder-Letter.pdf#page=12) and [AT&T schedules, PDF p. 2](https://investors.att.com/~/media/Files/A/ATT-IR-V2/financial-reports/quarterly-earnings/2025/4Q-2025/4Q25_ATT_Financial_and_Operational_Schedules_and_Non_GAAP_Reconciliations.pdf#page=2) before their first import. No target labels or amounts went to the extractor. The repair requires matching year ends, an aligned previous quarter, change columns in place, and explicit denominations. It separates consolidated income from attribution when both are shown. [Three new tests](../test/financial.test.ts) failed before this repair. The [browser run](measurements/release-ui.json) then imported both original PDF files, without an intermediate packet, opened the correct pages for quarterly margins and retained the answers after reload. All earlier groups were rerun. None of this is a blind test of the repaired version.

The Netflix / AT&T failure is reproducible: [reverse the isolated change in a disposable copy](reproduce.md#replay-the-last-failure) and compare all 27 rows. This recovered the original engine fingerprint and all original outcomes.

### New travel-sector test on a published revision

A separate check used the public [v2.0.0 code](https://github.com/HEPHAISTOS89/atlas-engram/tree/v2.0.0) without changing it. The [full Expedia Group earnings report](https://s202.q4cdn.com/757635260/files/doc_financials/2025/q4/Earnings-Release-Q4-2025_FINAL.pdf#page=5) gave [10/12 correct fields at first use](measurements/travel-first.json) and two conflicts. The statement on page 5 and cash flows on page 7 actually agree. A December 31 heading on its own line separated the year columns from the scale on page 7. ATLAS withheld both contested net income figures rather than accepting either. It still computed growth, a Q4 margin and withheld a 2028 figure. Recognizing the shared calendar qualifier before interpreting the unit and duration fixed the conflict. [12/12 on replay](measurements/travel.json) is a regression result. That change has its own failing-then-passing test for annual, interim and ambiguous headers.

**A different experiment:** in a blank case import [these two CSV extracts as one file](../research/travel.atlas.json) and ask: **Which companies grew operating income more than 10 percentage points faster than revenue from 2024 to 2025?** Only Expedia Group clears this threshold, with eight cited inputs across both companies. The [Booking Holdings exhibit](https://www.sec.gov/Archives/edgar/data/1075531/000107553126000008/q4-25bkngearningsrelease.htm) was readable via the research browser but the binary download and direct archive fetch returned 403. For this comparison both annual tables are **hand-transcribed**, not two automated file extractions. [Run both checks](../research/travel.ts).

A T-Mobile file could not be downloaded because of a redirect loop. A planned Waste Management source returned HTTP 403 during acquisition. It is **not counted**. The optional second case cannot be credited without input. Do not market 94/94 after repair as prospective accuracy. We did not evaluate OCR or every accounting taxonomy. A future protocol should freeze the entire pipeline before receipt of independent, analyst-labeled documents.

## Why keep a graph?

Open [Apple’s R&D bet](https://hephaistos89.github.io/atlas-engram/#/finance). The FY2026 test is a separate measurement from the three-company comparison. Remove one 10-K. A single source supports two annual observations, each feeds a rate, and the rates feed the conclusion. With the source withheld, both rates and the comparison have missing inputs. Restore it and the answer returns. Replace an input instead and the answer can flip to **No**. The experiment never rewrites the source.

Now compare November 2 and 3, 2026. On November 2 the filing was not yet known in this case. A user who has also withheld it can see **Unknown** for two different reasons. The comparison now explains the difference and provides a restore action. This emerged during [the UI review](validation.md).

## What the portfolio demonstrates

The difficult part was keeping evidence identity consistent across ingestion, indexing, alternate histories, review, storage and presentation. A local deterministic path makes supported calculations inspectable and replayable; it deliberately sacrifices broad language coverage. The [evaluation](evaluation.md) describes where a simpler system already wins. A convincing next trial would get a blinded set of filings, human relevance and answer labels, and equally capable calculator tools for each reader.
