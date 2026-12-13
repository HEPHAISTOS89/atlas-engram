# Signal in the Noise · reproducible local trial

An independent portfolio adaptation of [the public RBC brief](https://hackthenorth2026.devpost.com/), **not a submission, endorsement, official score or run on the sponsor's private data**. It addresses ingestion via an MCP tool, precise, defensible answers with citations, contradictory sources and transfer to new material. It is not a substitute for full financial due diligence.

**Local 2.2** also supports a host-selected, read-only [indexed archive](../docs/local-22.md#engram-shelf). The shelf uses one dated selection per session, then reuses the same page protocol. No key or path can be selected by a document.

## Run with Node 24+ after npm ci, from the repository root

```sh
node mcp/ask.ts public/research/held-out.atlas.json 'Net income growth from 2023 to 2024' handoff.atlas.json
node --test test/mcp.test.ts
node mcp/stress.ts
```

The first command starts a separate read-only local server, ingests both pages over stdio, investigates in the same engine as the desk and prints an audit trace with source titles, links, dates, lines and quotes. The optional last argument creates a **new** file, never overwriting. In a fresh ATLAS case import that collection and run the same question. Raw corpus, not calculated answers, crosses the boundary. The web app never spawns a process. Opening the packaged case alone is not an MCP call.

**Test design.** First: Apple annual disclosures, dollar difference across two filings (7,750,000,000). Second: an independently sourced airline, Alaska Air Group, same engine. The FY2023 and FY2024 amounts are USD 235m and 395m. Growth = (395 − 235) / 235 × 100 = 68.0851%, citing both source lines. Rewind what was known to 2025-02-13 or remove the FY2024 source: no derived answer should survive. These are disclosed regression examples, not a blind generalization score. A third test invents labels and operands at runtime and introduces a conflicting second value. Another checks atomic failure on a malformed second page. The stress case adds 10,000 synthetic passages with overlapping vocabulary to 20 real facts and checks the answer **and** the two exact quotations. Timings include MCP child startup for ingestion, and fresh indexing for the question.

## Use other documents

The JSON collection contains one case per file and can include multiple companies. Supply distinct entity names and unambiguous periods. See the [multi-issuer example](../research/issuers.atlas.json). Each record needs a title, valid and known dates (ISO), and text. Owners, HTTPS link, end date (until, exclusive) and format (Text, Markdown, CSV or an already extracted PDF text layer) are optional. For example:

```json
{"sources":[{"title":"Stock count","known":"2025-02-10","valid":"2025-02-07","text":"Remaining north: 252 units\nRemaining south: 128 units"}]}
```

Ask “Sum of Remaining north and Remaining south”. The deterministic calculator requires unambiguous labels and compatible units. Free-form transcript sentences are searched as excerpts, not automatically converted into verified claims. Duplicate labels with different values are disputed; different reporting periods must be qualified (e.g. Net income 2024). A line number refers to the **imported extract**, not a page in the original report.

The bundled adapter implements a small [MCP tools](https://modelcontextprotocol.io/specification/2025-06-18/server/tools) profile using [stdio](https://modelcontextprotocol.io/specification/2025-06-18/basic/transports). Configure a trusted MCP client with command `node` and absolute arguments `[path/to/mcp/source.mjs, path/to/case.atlas.json]`. It exposes only read_research, a tool with an optional integer cursor. A call returns a JSON text object with revision (SHA-256), sources and next (next offset or null). The TypeScript consumer readResearch accepts a trusted Node server file as a second parameter for this same protocol. It checks capability, version, tool, revision continuity, offsets, bounds and source schema before exposing any data. No general-purpose third-party MCP server compatibility, network credentials or sponsor endpoint assumed. Only use trusted local programs. Limits: 12 MiB, 200 sources, 24,000 entries, 6,000 per source; the entire corpus must fit in memory.

## Provenance

See [Apple series](../research/SOURCES.md). The airline extract comes from [SEC Companyfacts for CIK 766421](https://data.sec.gov/api/xbrl/companyfacts/CIK0000766421.json), 2021–2025 annual USD observations reported in each year's own Form 10-K. Each entry links to the filing index by accession. Rebuild from a downloaded SEC JSON with `python3 research/air.py path/to/CIK0000766421.json`. Four US-GAAP concepts are mapped explicitly in that script; neither the engine nor the MCP protocol knows those names. The test does not adjust reported results for acquisitions or other comparability changes.

## Explicit transport choice

The trusted Node caller can use `readResearch(path, trustedProgram, { uri, sha256 })` instead of the default `read_research` tool. The caller supplies a trusted local server program and an exact URI and digest from outside the document. The optional route requires a unique listing, a single matching text resource, the expected JSON data format and the SHA-256 of the **exact UTF-8 text**. It does not follow links or silently fall through to another tool. Discovery cursors are distinct from data cursors. Both routes have bounded discovery and refuse partial collections.

See the [tool and pinned-resource integration tests](../test/transport.test.ts). The fixture peer is a local protocol double. Neither the tool nor resource contract has been verified against the sponsor. Protocol references: [resources](https://modelcontextprotocol.io/specification/2025-06-18/server/resources), [tools](https://modelcontextprotocol.io/specification/2025-06-18/server/tools).
