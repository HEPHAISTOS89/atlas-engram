# ATLAS × ENGRAM · local 2.2

This edition runs on one host. It does not send documents to a model API. It does not implement or certify a sponsor's remote system. Earlier public links, scores and films describe earlier builds.

## Try the new path

1. Open the local build, choose **New project**, give it a name, then **Create & add source → Trace ownership → Add collection**. This is an explicitly **synthetic** case.
2. Go to **Investigate** and run the suggested question about Tideglass. Open the five references. A trading name, two ownership disclosures and an explicit group boundary lead to an annual amount. A proposal to acquire the company is not a transfer. A former owner has expired.
3. Try **Who is the direct parent of Tideglass?** and **Who ultimately owns Tideglass as of 2024-12-31?** These are not equivalent. The direct answer stops at Dunlin Ports. The older view cannot establish an ultimate parent. In the original investigation, use the countercheck to withhold a source. Return to **Original** without silently changing your other questions.
4. In a fresh project, import an English image-only PDF. Use **Compare** on a scanned page, magnify the original, correct the text, then confirm the review. Changes to a transcription invalidate confirmation. Citations point into reviewed text. Images are transient; keep the original PDF yourself.
5. **Evaluation → Answers** explains the arithmetic checks. **Scale** separates the working set from the on-disk archive. Under **Reproduce**, change the seed and download your own 44-probe run. It is not a rerun of the large model studies.

## Reproduce

Use Node 24.14.1, npm and a modern browser. In the source checkout:

```sh
npm ci --ignore-scripts --no-audit --no-fund
npm run verify
node bench/disclosures.ts north-711
node bench/disclosures.ts southeast-4385
node bench/shelf.ts 120000
npm start
```

For the browser tests, stop the preview if it uses 14311. Playwright needs its browser binaries. Run `ATLAS_PREBUILT=1 npm run test:flows -- --workers=1`. Set `ATLAS_ENGINE=firefox` or `ATLAS_ENGINE=webkit` to change engines. For screenshot regression in the reference environment use Chrome on macOS. Two optional local flags (`ATLAS_PRIZE=1`, `ATLAS_SECTOR=1`) require the unbundled archival public-document packets described in the earlier [control room](control-room.md) and [study](reproduce.md). The flags do not access a sponsor.

- **Public tables**: use the pinned FinQA dev file `work/fin-dev.json` with SHA-256 `a847fb7e0d61a3125a1e2909852df6b89f1ee64d2c5ff1bf689e332214deee51`. See [reproduction notes](reproduce.md) for data prerequisites. `node bench/statement-tables.ts` scores the distinct pages with at least two unique plain year columns and an explicit magnitude in the left header cell. Only cell formatting is removed from `table_ori` for CSV, not units, signs or content. The independent oracle directly parses visible values and header exponents. This tests sign, magnitude, period, original row and second reading; not layout extraction or universal currency inference. A 0/271 baseline exposed a missed scale. The repaired run is regression evidence. `BASE=http://127.0.0.1:4311/ node test/statement-page.mjs` checks a real page at two widths, its source citation and growth.
- **PDF and HTML**: `test/releases.mjs` uses checksum-pinned inputs, including a reviewed logo on page 19 of the mixed AT&T document. `test/field.mjs` accepts `ATLAS_FILINGS` for the 10-report packet. Browsers do not fetch publisher pages.
- **Retrieval**: the sparse and semantic stages are not the same. Body postings can nominate witnesses outside the first embedding window, with lexical weighting limited to the first 32 distinct query terms. MiniLM still scores at most 128 eligible candidates; passages may be shortened for embedding. Avoid double-counting lexical matches for small sets already ranked by hybrid retrieval. Ranking only yields leads; it never proves an assertion.
- **Verification**: `bench/disclosures.ts` generates shuffled dated dossiers independent of the example names and verifies expected answers, exact source identities, variable-depth plans, each single withdrawal, conflicts, six submission mutations per dossier, and tail witnesses. It is deterministic stress testing within a grammar, not a random sample of natural user questions. `test/disclosures.test.ts` adds cycles, counterevidence, malformed labels, date cutoffs, unit mismatches and display corruption.
- **Frozen dashboard**: [local-22.json](measurements/local-22.json) is a compact projection used by the in-app lab. `node bench/study.mjs /path/to/preuves` reconstructs it from the supplied public evidence. The independently executed local FLAN baseline is included. Qwen responses come from a prior run whose prompt file matched byte for byte and whose raw responses were rescored locally. Larger public datasets, executable environments, keys and third-party raw reports are not bundled.

## Working-set contract

The desk accepts collections of up to 200 sources, 24,000 entries and 12 MiB. Scans are OCR'd only for pages with no usable embedded text, up to 12 image pages per import, one local English worker per import and 45 seconds per optical page. PDF.js text layers, local Tesseract assets and user-reviewed corrections are distinct. A low-confidence read is not ground truth. The browser stores project records in its profile, not in the encrypted shelf.

The ownership tool uses explicit, one-line English disclosures: *A is a trading name of B*, *B trades as A*, *A is a subsidiary of B*, *B owns 100% of A*, *A is wholly owned by B*, *A has no parent company* and related supported forms. It handles declared aliases, opposing statements and competing parents conservatively. It does not infer beneficial control from a minority stake, loose name similarity, silence or a proposed sale. Conflicting ownership records stop certification. The direct case stops after a parent. The ultimate case requires explicit termination; the fiscal case additionally requires a unique supported annual revenue, operating income or net income cell (USD, CAD, EUR or GBP). At most 16 lookups, 128 linked alias identities per check and 40 citations. The second implementation reconstructs the submitted path from physical lines and the printed cell, checking direction, endpoints and delivered answer. This is a separate verifier, not an external human auditor. Arbitrary prose, a forged filing or a shared misreading can still defeat the system.

## Engram Shelf

The browser should not load a large archive into memory. Shelf is a local, streaming archive for selecting a dated working set. Use separate paths and capabilities per collection, on an owner-only local filesystem. Example with generated public-demo data:

```sh
mkdir -p work
case_dir=$(mktemp -d work/case.XXXXXX)
db="$case_dir/corpus.db"
key="$case_dir/collection.atlas-key"
node engram/shelf-cli.ts init "$db" "$key"
node -e 'const a=require("./research/chain.atlas.json");a.sources.forEach((s,i)=>console.log(JSON.stringify({id:String(i),source:{...s,title:s.title+" · Wharf"}})))' > "$case_dir/events.ndjson"
node engram/shelf-cli.ts append "$db" "$key" "$case_dir/events.ndjson"
node engram/shelf-cli.ts ask "$db" "$key" Wharf 2026-04-01 'What was the FY2025 revenue of the ultimate parent of Tideglass?'
node engram/shelf-cli.ts export "$db" "$key" Wharf 2026-04-01 "$case_dir/subset.atlas.json"
```

Import the exported file in **New project**. The export is **plaintext**, not a backup. Use non-sensitive records in a demo. The seven input sources yield six current documents on two MCP pages. Adding a shared term to titles here gives every piece of evidence the same routing key. In a real corpus choose a case identifier that covers related and dissenting records. Claims are only about the selected subset. No cross-archive join or archive-wide absence inference.

- Each input line contains a stable `id` and a `source` accepted by the collection parser. Commit up to 500 records or 16 MiB at a time. Keep original IDs and payloads for retry. Identical replay is idempotent; changing a record on the same publication date rejects the whole batch. Earlier commits stand. For a revision, use the same ID with a later `known` date.
- Exact AND search over 1–12 normalized words in title, entity and text. Publication and validity apply before retrieval, with an exclusive expiry. Check newer visible versions even when they no longer contain the term. Broad results are rejected, not truncated. The stdio MCP server receives the database and key paths only from the host, opens read-only, freezes one selection and pages through it. The client checks count, digest, dates and continuity. Never use a key or an executable provided by a document.
- The key is a random 32-byte capability; keep it separate from archives, copies, logs and version control. Losing it loses access. Encrypted authenticated records, keyed exact-term postings and separate workspaces are tested on one host. IDs, words and text are not stored as cleartext columns. Dates, term frequency, sizes and access patterns remain observable. The index is not an authenticated completeness proof. This is not server-side identity management, a guarantee against another process with your permissions, multi-host replication, or a bank-grade isolation claim. Node's built-in SQLite runtime may display an experimental warning.
- The scale test uses short, synthetic documents with one selective term and a common token, not 120,000 long financial reports. Independent processes read during commits, validate the final IDs, simulate an exit mid-transaction, reopen the archive and query the last record via MCP. The latency of a selective lookup is not the cost of a complete investigation.
