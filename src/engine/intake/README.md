# Reading a source without inventing a fact

The browser and the MCP adapter call the same TypeScript intake. No model call, network request, code execution, or file path is derived from the text of a source. Intake creates **reported observations**, not certified facts or investment advice. It is a bounded English grammar with an explicit fallback to searchable passages.

## Reproduce

With Node 24+ and the repository dependencies installed, run `node --test test/intake.test.ts test/import.test.ts test/mcp.test.ts test/canada.test.ts`. The tests include fresh issuer names and figures generated at runtime, quarter versus annual classification, strict unit conversion, polarity conflicts, ambiguous statements, validation and exact excerpt checks.

For example, import this **fictional** collection as a UTF-8 file ending in `.atlas.json`:

```json
{
  "sources": [
    {
      "title": "Ember financial statements",
      "known": "2025-02-01",
      "valid": "2024-12-31",
      "entity": "Ember",
      "format": "CSV",
      "unit": "USD millions",
      "text": "Metric,2024,2023\nTotal revenue,125,100\nResearch and development,23,15"
    },
    {
      "title": "Ember earnings call",
      "known": "2025-02-02",
      "valid": "2024-12-31",
      "entity": "Ember",
      "period": "FY2024",
      "text": "CFO: Research spending increased because of two new engineering teams."
    }
  ]
}
```

In that example, `Ember · R&D FY2024` is 23,000,000 USD. The supporting record is `Research and development,23,15`, column `2024`, line 3. The caller can inspect the raw header, the original row and the source's supplied unit. The earnings-call sentence is a passage, **not** an independently established cause.

## Rules and limits

- **Shape.** CSV, TSV, semicolon and pipe-delimited records can use `metric,value,unit`, annual columns, or issuer/year/metric columns. A quarter must be explicit, e.g. `Q3 FY2024`, or in a separate quarter column. Text and Markdown support named fields, selected numeric statements, and regular multi-year tables. The PDF reader supplies extracted text by page, not images, bounding boxes or OCR. Tables split across pages, missing column alignment, or merged cells require manual review.
- **Provenance.** Quotes come from the source after UTF-8 BOM removal and newline normalization. CSV quotes show the original record (cell for rows over 1,024 characters); their locator includes the header and physical line. Copied statements cite the data row, year and header line. The original text remains available. Unsupported prose is indexed in bounded fragments, never interpreted as instructions.
- **Dimensions.** The collection can supply `entity`, `period`, and `unit` as strings. Verify supplied hints and actual row/column headings. A fiscal period describes the number, not the date the record was disclosed. Intake does not infer periods from disclosure dates. Whole-currency units are used for explicit thousands, millions, billions and trillions. A bare $ defaults to USD. In an explicitly CAD-denominated statement it is CAD. In PDF prose with recognized non-US dollar declarations it is left untyped; a glyph alone does not establish the currency. There is no FX conversion. Quoted commas in numbers use US thousands grouping; ambiguous decimal/comma notations are not converted by guesswork.
- **Identity.** Simple issuer designators such as Inc., Ltd or LLC are stripped for matching. This can collapse distinct legal entities; use distinct issuer names and qualified labels for subsidiaries. There is no registry lookup. Exact duplicate collection records are collapsed **after** metadata and URL validation. Different source titles, owners, scope, URLs, formats and hints remain distinct records. Repeated observations are not votes.
- **Company versus segment.** Use a segment, division or business unit column in CSV. In copied tables, repeated measures under distinct headings can create a segment-specific metric, e.g. “Retail Revenue” rather than “Revenue”. A total must appear in the source; no sum is inferred. Check the heading and units in the row locator. Captions such as “pro forma” or “non-GAAP” prevent a table from being read as actual results. Unsupported structures and ambiguous segment commentary stay searchable where recognized. These are heuristics, not universal consolidation or restatement handling.
- **Claims.** Supported active/inactive and approval/rejection predications map to scoped yes/no fields. A project described as *not cancelled* is not assumed to be active. Unsupported statements can be retrieved, but are not resolved by this grammar. Values in the same normalized field with incompatible units or contents are left in conflict for the evidence engine. Missing and unsupported cells are not silently treated as zero.
- **Scope.** This is not a general financial statement parser. Confirm that issuer, unit, period and treatment of revisions fit the source. Qualifiers, local accounting terminology, unusual units, coreference and complex prose can lead to omissions or misclassification. Prefer explicit dimensions to relying on sentence-level extraction. A collection accepts 1–200 records, up to 12 MiB and 24,000 extracted entries. The limit per source is 1.2 million characters or 6,000 entries; PDFs have a 200-page limit. On documents longer than 125 pages, adjacent verbatim prose may share a single passage of up to 560 characters, with the page and line range preserved. Structured rows retain their exact line. The character and entry limits still apply. A malformed collection is rejected as a whole.

Source: [entry point](../ingest.ts) · [collection validation](../collection.ts) · [units and periods](measure.ts) · [language](language.ts) · [tables](tables.ts) · [tests](../../../test/intake.test.ts)
