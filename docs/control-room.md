# The missing source · 2.1.0-local.2

**One question to test the desk:** does a conclusion survive the removal of the source behind it?

Open **The research premium → Investigate** and run the suggested question. In **Activity**, expand **Verification** to inspect a row. In **Counterchecks → Skeptic**, try the proposed withdrawal. The original comparison has three complete series, two above the threshold and 14 citations. With the suggested source withheld, Alphabet loses its 2020 baseline: it is marked missing, not set to zero. One of two complete series clears the threshold; 11 citations remain. Switch between **Original** and **Without 1 source**. The switch restores each scope, not just the text. It doesn't start new investigations. **Trace calculation → Layers** follows the calculation back to a reported value. See the [reading room guide](edition.md) for the other views and **historical** experiments.

## What changed under the controls

* The two reviewers look for a change in dates or a withdrawal that alters an investigation. A bounded search may withdraw multiple copies of a fact if no single withdrawal suffices. The coordinator checks a proposed scenario and replays the question before exposing the action. The reviewers do not cover all subsets or generate arbitrary plans. They share an engine, including its limitations.
* A second parser checks supported numeric claims against cited CSV records or unambiguous PDF text rows instead of trusting a calculated graph alone. The audit distinguishes lines located, cells checked, and unsupported layouts. A citation is not an attestation of source authenticity or of the truth of an executive's explanation.
* Articles are separated from navigation and secondary news when the structure supports this. Discarded blocks retain line positions. Ambiguous layouts can be refused. This does not reconstruct the historical contents of a site from a newer snapshot. Reimport old web inputs; saved investigations are not silently rewritten.
* [MCP](../mcp/README.md) uses a paginated tool or a specifically pinned JSON text resource. The test with the resource exercises a separate local fixture process over stdio, not a third-party server.

## Reproduce

With Node 24 and dependencies as in the [reproduction guide](reproduce.md):

```sh
npm run verify
node --test test/guardrails.test.ts test/issuer-proof.test.ts test/transport.test.ts
ATLAS_PREBUILT=1 npm run e2e -- test/countercheck.spec.ts test/desk.spec.ts
```

With **optional** datasets (not dependencies of the browser app):

```sh
node bench/providers.ts                   # local FLAN files from the reproduction guide
node research/prize-packet.ts --with-register
node research/controls.ts                 # pass the previous registered.json to compare prior captures
node research/prize.ts work/prize/30.txt --with-register
```

The last three commands require the [pinned source bytes and questions](edition.md) and OSFI's [letter](https://www.osfi-bsif.gc.ca/en/print/pdf/node/2298) at `work/prize/regulator.pdf`. Do not refresh a digest to force a pass. This repository does not bundle those seven full publications or the organizer's question text. Internet connectivity is not required once these inputs and model files are staged.

| Repeatable observation | What it does **not** show |
| --- | --- |
| [Public packet](measurements/control/registered.json): 4,619 entries. 25 unknown, four leads and one derived result across the 30 public questions. Without the letter, F5 is only a lead. | No sponsor collection, on-site sector transfer or official score. A lead is not an answer. |
| [Controls](measurements/control/controls.json): 5 → 0 misplaced quotations on four known probes, both positive controls retained. On a separate comparison, 24/24 sign or scale faults led to abstention; restoring the 12 cells restored the answer. | Not a blind test or a guarantee on unseen financial formats. |
| [Original locators](measurements/control/regression.json): all 595 numeric entries across 20 reports kept the same combined digest. | Preserving existing numbers does not certify their correctness. |
| [Adapter swap](measurements/control/providers.json): MiniLM (384) and a mean-pooled FLAN encoder (512) used the same ranker on 20 paraphrases drawn from one known public packet; 16 vs 4 top-1 matches. Both respected the reduced, empty and restored scopes. | Two real encoders on one local runtime, not two cloud vendors. FLAN is an optional comparison, not a recommended embedding model. |

[First blind attempt](measurements/edition/blind.md) · [Second blind attempt](measurements/edition/final.md). Do not replace the original outcomes with repair replays. [Film notes](../film/README.md).
