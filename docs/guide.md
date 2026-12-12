# Explore the workbench

[Library](https://hephaistos89.github.io/atlas-engram/) · [Install locally](reproduce.md) · [How conclusions are made](architecture.md)

## Start with a falsifiable question

The research premium contains public annual financial observations plus short context excerpts. The case opens in Investigate; the other cases can start from a dependency map. Try these **as different requests**, not as a chat that remembers implicit pronouns.

- `Compare Alphabet revenue and net income growth from FY2021 to FY2024`
- `What was Microsoft’s R&D intensity in 2025?`
- `How much did Apple spend on R&D in FY2035?` — no such observation should be issued as a known amount.

The planner exposes the stages it actually ran. An investigator can inspect any numerical field, the arithmetic, the exact reference and where possible an original link. **Reported** means a source states it. **Derived** means ATLAS calculated it. A suggested passage, a proposed answer and a hypothesis do not establish truth. **In dispute** means competing readings remain. **Unknown** is not zero.

**Trace calculation** follows an individual operand tree, not every company at once. For the overall investigation, use its challenges to rerun without a source or before a disclosure. Inspect the changed answer and reference list. A historical run is tied to a snapshot. Return to current evidence before editing. Export a report when a human-readable record matters.

## Add data you chose

Open **New project → Create & add source**. Use fictitious data on the public site. With a plain note, try:

```text
North branch: 126 units
South branch: 41 units
The launch review is detailed in [[March decision]].
```

Give the record a title and dates, save, then ask `Sum of North branch and South branch`. Check the 167-unit sum and inspect the two operands. Add a separate record titled `March decision` to make the local reference navigable. References must resolve to exactly one in-scope title. Imported links do not trigger a fetch.

For tables, use CSV or TSV, one non-empty header per column, and unambiguous period and unit labels. See [English intake conventions](../src/engine/intake/README.md), [a real comparative table](../research/transfer.atlas.json) and [a sample collection](../public/research/held-out.atlas.json). A collection may supply entity, currency scale, owners, URL and dates. For a PDF use a selectable text layer. There is no scan OCR. When layout, scope, currency or column meaning is unclear, inspect the passages instead of trusting a missing or disputed figure.

**New formula** is for an explicit operator and named inputs. A successful investigation can also discover a calculation not stored beforehand. Formulas cannot run arbitrary code.

## Change one thing at a time

- **Map:** select a point to inspect predecessors, downstream findings and evidence. Open the whole graph, drag to rotate, switch to 2D, search by name, or use the focused controls and keyboard. Large graphs can hide standalone passages without deleting the sources. A dense orbit shows structure; switch to focus to read a chain.
- **Sources → Conflicts:** inspect conflicting values; in The handover, try `The Harbor release was approved for deployment.` Text agreement checks use an on-device model. Both supporting and opposing passages can survive. Save as a hypothesis, not a verified approval.
- **Stress tests → Evidence:** withdraw documents, ask for critical evidence, substitute a hypothetical amount or dispute one. In the Apple case, replacing FY2026 R&D with 34550000000 produces a different comparison. A substitution does not edit the filing. Restore before continuing.
- **Time machine:** set when a record applies and when it was known. An arrival cutoff additionally filters later imports. Compare two disclosure cutoffs while holding other assumptions fixed. Withheld sources stay withheld until restored. Save a named snapshot before adding a correction.
- **Staff loss:** only recorded custody counts. A source with another available custodian survives. Simulate a departure, inspect affected programs, assign backup custody and undo it. Start the larger directory from the scale-up control. This models documented access, not an employee’s private expertise.

## Retain or recover a case

Use a persistent browser profile. Saved work belongs to that profile and origin. Keep an exported archive outside the browser if the work matters. On restore the app validates a separate copy and makes prior calculations replayable rather than trusting imported verdicts. A report is not a backup. Clearing site data, browser quota eviction or closing a private session can remove local work. Two tabs editing the same version must reload after a conflict. A stopped investigation offers resume with the original scope; it may repeat computation.

**Troubleshooting.** A missing model can leave lexical investigation available but not the corresponding neural features. Check that workers, WASM and model assets are served on the same origin. No WebGL? Use the 2D projection. For a missing historical value, inspect reporting period, publication date, arrival, replacement, staff loss and exclusions before changing inputs.
