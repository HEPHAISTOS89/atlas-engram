# Reading room · local edition

**Goal:** open an investigation and follow one value all the way to the cited row. Find the smallest change that breaks the conclusion. The site linked in the original README is the earlier public edition. These changes are local only.

## Inspect the product

Run `npm ci` (Node 24), `npm run verify` and `npm start`. Open the local URL. No inference API or credential is needed.

- The cover uses the available documents in disclosure order, capped at 120 pins. Local density, weighted by log entry count, shapes the relief; it is **not** a stock chart or an embedding. Hover, rotate or step with the previous/next controls.
- **Investigate → Run investigation.** The trace shows actual execution groups. Expand Verification to reach a cited row. Under Counterchecks, inspect a proposed withdrawal and a date replay. The two reviewers run in dedicated workers when possible; nested worker failure falls back to the coordinator. The coordinator checks their output before showing replay actions.
- **Rates / Gap** puts signed percentages on a common scale, and shows the gap in percentage points. These differ from monetary changes. A claim with no complete dated series does not get a made-up chart.
- **Trace calculation → Layers.** The same graph can be projected by dependency, chronology or evidence type. Hold a point to inspect it, then return to focus. The graph records dependencies, not economic causality. Large graphs bound highlighter work. With no WebGL, use 2D.
- **Apple’s R&D bet → Break the conclusion**. Withhold the latest filing and restore it. Status is recomputed, not played from a recorded script. Pointer-driven transitions are short; reduced motion and keyboard commands do not wait for them.

![Sources, reported values and calculations](../test/visual/layers-1440.png)

## Signal in the Noise

[Organizer brief](https://hackthenorth2026.devpost.com/) · [Prize prompt and public questions](https://hackthenorth.notion.site/Prizes-3c0b70e03de780ffa66af292e8ded6cf). **Not an official test, submission or win.** The sponsor MCP did not return an initialization response within a 12-second attempt. Neither its collection nor its live surprise test is available here. ATLAS uses a real local read-only MCP client/server over stdio with an explicit tool schema. It is not a drop-in client for an unknown remote tool.

### Question replay

[Audit receipts](measurements/prize.json): 30 question hashes in published order, 10 each for financials, mining and technology. Six *independently selected* issuer publications, four issuers, 4,760 parsed entries and two MCP pages. The baseline and replay used the same collection revision and prompts. The original selected no named issuer. The new conjunctive search proposed two:

| Prompt | Candidate, not a verified answer | Evidence and gap |
|---|---|---|
| F5 | TD Bank Group | [TD Q2 release](https://www.td.com/content/dam/tdcom/canada/about-td/pdf/quarterly-results/2025/q2/2025-q2-earnings-newsrelease-en.pdf), pp. 1 and 5. Sale, capital direction and adjusted earnings. Trend period, magnitude and peer membership are not independently proved by term matches. |
| M6 | Teck Resources | [Q3 release](https://www.teck.com/news/news-releases/2025/teck-reports-unaudited-third-quarter-results-for-2025), extracted lines 113, 143 and 153. Merger language and constraint at QB. A business forecast is not a realized rank. |

25 other questions returned Unknown; 3 returned related passages without an issuer decision. **Zero certified answers** on this packet. Coverage is not accuracy: the packet does not contain every possible relevant filing, and no sponsor answer key was available. This is development data. The matcher requires an entity anchor in the input, a single filing with support for all parsed event groups, and a unique issuer; it can still miss or conflate qualifiers. It never promotes such a match to Reported. Restricting dates, removing sources, tying candidates and changing direction are tested. No issuer names or sponsor prompt text in the new search rule.

### A supported answer, not an official pass

The original six documents remain a negative control. In a **separate development run**, add the Canadian regulator's [June 2024 domestic stability letter](https://www.osfi-bsif.gc.ca/en/print/pdf/node/2298). For the original 30 questions the [seven-source receipts](measurements/edition/registered.json) record **one Derived answer, four Matches and 25 Unknown**. Only M6 among the four Matches names a candidate. These are dispositions, not precision or recall. Documents and grammar were chosen after reading the public questions.

**F5: TD Bank Group, second quarter of 2025.** The [quarterly release](https://www.td.com/content/dam/tdcom/canada/about-td/pdf/quarterly-results/2025/q2/2025-q2-earnings-newsrelease-en.pdf) reports:

- Sale of its remaining stake in Charles Schwab (p. 5), an after-tax gain of CA$8,568 million (p. 1) and a transaction impact of roughly +238 basis points on CET1 (p. 5). This is **not** the net quarter-over-quarter movement.
- Adjusted net income of CA$3,626 million vs. CA$3,789 million a year earlier (p. 1).
- The Toronto-Dominion Bank name maps to TD Bank Group (p. 19). The regulator's list and description of six large Canadian banks ground the cohort. Imported metadata alone does not authenticate a letter. The packet preparer verifies source bytes against pinned digests.

Twelve anchored lines, five linked predicates. The program checks scoped predicates, direction, period, entity and units. It does not quantify subjective adjectives or establish global uniqueness outside the collection. This is a small, deliberately bounded English grammar implemented after seeing the question, not free-form question answering. Scope withdrawal of the letter changes the conclusion back to **Matches**; a capital gain or company alias by itself is insufficient.

### What happened under a freeze

A separate AI reviewer ([first report](measurements/edition/blind.md), [second report](measurements/edition/final.md)), not a human or a sponsor, selected the unannounced reports and locked reference values before testing. First exposures remain the transfer scores. Official surprise data have never been evaluated.

| Supplied input | First exposure | Controlled replay, same bytes |
|---|---|---|
| [WSP](https://www.wsp.com/-/media/investors/reports/quarterly/en/2025/q4/wsp-gl-fs-q42025-en.pdf) · 58 pages | 0/4 cells; 0/3 questions. Missing footer scale and note column; closing not recognized. | [4/4 cells; 3/3 questions](measurements/edition/consulting.json). Two scope controls. |
| [Bunge](https://investors.bunge.com/~/media/Files/B/Bunge-IR/documents/shareholder-meeting-materials/bunge-2025-annual-report.pdf) and [SCI](https://sciannualmeeting.com/media/chjnaibt/SCIAnnualReport2025.pdf) · 279 pages | 7/8 cells; 4/6 questions including two abstentions; 3/3 controls. An affiliate's income conflicted with group income. An acquisition date was missed. | [8/8 cells; 6/6 questions; 3/3 controls](measurements/edition/combined.json). No claim of out-of-sample improvement. |

The evidence directory provided alongside this source archive preserves the plans, original observations, reference hashes and patch sets. The actual filings remain outside the repository. To rerun use the original reference JSONs as `work/judge/reference.json` and `work/judge2/reference.json` and the authorized reports as `work/judge/source.pdf`, `work/judge2/A.pdf` and `work/judge2/B.pdf`. The references are an answer key **for the checker**, not part of the model input. The editorial choice to parse only fully supported patterns still leaves many unsupported questions unresolved.

```sh
# With the extra regulator file at work/prize/regulator.pdf:
node research/prize-packet.ts --with-register
node research/prize.ts work/prize/30.txt --with-register
node research/consulting.ts
node research/combined.ts
ATLAS_SECTOR=1 ATLAS_PRIZE=1 ATLAS_PREBUILT=1 npm run e2e
```

### A portable trial for a new reviewer

```sh
node research/receipt.ts incoming.atlas.json questions.txt new-receipt.jsonl
node research/receipt.ts --verify new-receipt.jsonl FINAL_SHA256
```

The first command creates a **new**, local, mode-0600 file and refuses to overwrite it. It hashes the input packet and prompt file, records the engine digest and syncs each question's disposition and cited row hashes to a chained receipt. Preserve the printed final hash separately before any tuning. This verifies integrity **against that saved hash**, not truth, third-party identity, time or absence of prior runs. The receipt contains answers: keep sensitive data out of the demo. For optional, noncertified span suggestions over cited matches, use `node mcp/ask.ts packet.json "question" --read`. No automatic upload, API key, external model or sponsor access is needed.

### Test with other evidence

The [Canadian study](canada.md) explains the raw PDFs, the small normalized import and the failed transfers. The latest replay adds a bounded acquisition closing-date reader. It accepts explicit statements with both transaction parties bound to the record, including certain wrapped aliases, rejects forecast and future dates, and flags some rebuttals. Different valid closing dates produce Conflict rather than a guessed winner. The [Gildan filing](https://gildancorp.com/media/uploads/events/event/press_release/bgildan_q4_2025_earnings_press_release.pdf#page=1) now returns the completion date with page 1 line 17, not the announcement date. On Bombardier the initial 2/4 **remains a failed holdout**. After inspection the repair uses a labeled notes column and refuses unscaled summaries when currency-magnitude headings conflict with a bare reading. [Rechecking the same filing](measurements/edition/aerospace-replay.json) gives 4/4. This does not establish generalization.

To reproduce the public-question experiment with authorized local copies, first prepare `work/canada` as described in the Canadian study. Save the TD and Teck resources above under `work/prize/td.pdf` and `work/prize/teck.html`, and the [Shopify release](https://www.shopify.com/news/shopify-q4-2025-financial-results) as `work/prize/shop.html`. The preparation script pins the bytes. These source documents and the organizer's questions are not redistributed. Each article uses its publication date; the older three filings use the conservative date bounds specified by the study, not evidence of the actual day each first became public.

```sh
node research/prize-packet.ts
node research/prize.ts                 # three original examples
node research/prize.ts work/prize/30.txt # exact prompts, one per line, if available
node research/canada-holdout.ts         # compare digest before calling it a new holdout
node --test test/identification.test.ts test/event-date.test.ts test/magnitude.test.ts
```

The public challenge also needs immediate adaptation to new industries. The unchanged readers failed on energy, apparel and aerospace at first. The repairs and the measured failures are part of the result. Do not describe this as autonomous financial analysis, an RBC integration or an official score.

## Verification

- `npm run verify`: model hashes, Node tests, known-answer probes, TypeScript, production bundle.
- `ATLAS_PREBUILT=1 npm run e2e`: starts a separate Chrome preview. With the raw inputs above, `ATLAS_PRIZE=1` adds the six-document browser experiment. Firefox and WebKit: `ATLAS_ENGINE=firefox ATLAS_PREBUILT=1 npm run test:flows`, then replace the engine with `webkit`.
- With `npm start` already running: `npm run test:space`, `FLAT=1 node test/spatial/readability.mjs`, `node test/spatial/reading.mjs`, `npm run test:frames`. The reading session exercises a missing nested worker over a loopback server and independently verifies the fallback label. It never changes the actual app's document content or inserts fake model output. The graphics test checks the 270 ms cascade against lower and upper bounds, ensures reduced motion stops, then exercises 12,120 points.
- [Bench commands](reproduce.md) · [Earlier public measurement definitions](validation.md) · [Fresh outputs](measurements/edition/). The in-product benchmark tables identify the earlier baseline; running the interactive probe actually evaluates the chosen seed. A 44-question development probe is not a score on open-ended requests. The optional Qwen run is historical and not a browser feature.
