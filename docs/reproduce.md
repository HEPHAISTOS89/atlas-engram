# Reproduction guide

Commands run at repository root. The shipped application and tests do **not** need an OpenAI account, a paid service or a model server. Network access is needed for npm packages, the optional reference data, and browser installation. External publications can move; a failed digest check is a blocked replication, not a pass. Run experiments in a fresh checkout. Keep working data under `work/`, which is not tracked.

## Base build and fast checks

```sh
node --version                     # recorded: v24.14.1
npm ci --ignore-scripts --no-audit --no-fund
mkdir -p work
npm run verify                     # pinned weights, Node tests, diagnostic probes, TS & build
node bench/quick.ts > work/quick.json
node bench/chronology.ts > work/chronology.json
node mcp/stress.ts > work/noise.json
node research/triangulate.ts > work/cross.json
node bench/load.ts > work/load.json
```

The full load study runs processes and worker threads, uses temporary SQLite files, and intentionally terminates three **of its own workers**. Do not run it to measure an otherwise busy laptop. Ordinary local filesystems only, not shared SQLite on network volumes. Results vary by CPU, memory pressure, power settings and browser. The small `npm run bench` script is an earlier microbenchmark; the evaluation tables use `bench/load.ts`.

## Financial investigation

```sh
node mcp/ask.ts research/issuers.atlas.json \
 'Over the last five years, which companies increased their R&D spending significantly faster than their revenue, and what explanations did their executives provide for this divergence?' > work/signal.json
node mcp/ask.ts research/issuers.atlas.json \
 'Which companies grew R&D more than 5 percentage points faster than revenue from 2020 to 2025?'
node mcp/ask.ts research/quarter.atlas.json 'Compare Microsoft revenue growth and R&D growth from Q1 FY2025 to Q1 FY2026'
```

Inspect [the reference response](measurements/signal.json). The [CLI tool](../mcp/README.md) starts a read-only MCP child, pins a collection revision and reads all pages. It is not the sponsor's private server. Run `node --test test/mcp.test.ts` to include a deliberately malformed second page. Replace the input with your own collection, or add a third path argument to save a new browser-importable packet. Existing output files are not overwritten.

**Durable batch:** choose a new private database location. Use the job identifier printed by the first command, not a case name.

```sh
node engram/cli.ts queue work/demo.sqlite research/issuers.atlas.json \
 'What was Microsoft’s R&D intensity in 2025?' \
 'Compare Apple and Microsoft revenue growth from 2020 to 2025'
node engram/cli.ts status work/demo.sqlite
node engram/cli.ts drain work/demo.sqlite 2
node engram/cli.ts status work/demo.sqlite
# Replace JOB_ID before running:
node engram/cli.ts result work/demo.sqlite JOB_ID
```

**Raw inputs:** [fetch script](../research/fetch.ts) reads fixed public disclosure URLs, compares bytes against the studied source digests and refuses to treat a changed document as identical. No downloaded annual report needs to be deployed. The scripted report checks prepare a packet using the shared HTML/PDF extraction path. The following final argument must be an unused path. On subsequent runs omit that argument to avoid overwriting an existing packet.

```sh
node research/fetch.ts
node research/fetch.ts --offline
node research/reports.ts work/field > work/reports.json
node research/filings.ts work/transfer work/field work/transfer/full.atlas.json > work/filings.json
for group in transfer new-sector basis frozen release travel; do
  node research/$group.ts work/blind > work/$group.json
done
```

A failure is not fixed by updating a checksum. Obtain a lawful copy matching the original checksum under the expected filename, or label it as a different study. The historical `*-first.json` files preserve early measurements. The current engine is expected to reproduce the corrected version, **not** those historical errors. Some source dates are deliberately conservative cutoffs. See [case study](case-study.md).

## Retrieval, reader, disagreement and RAG

Python 3 for downloads. `bench/fetch.py` checks archive and weight hashes. The CPU scripts read local files. They may take minutes; do not overlap them for timing. Run direct Node commands to keep stdout parseable as JSON.

```sh
python3 bench/fetch.py
node bench/scifact.ts > work/scifact.json
node bench/evidence.ts > work/evidence.json
node bench/finqa.ts > work/finqa.json
node bench/reading.ts > work/reading.json
node bench/answers.ts 401 work/qa-prompts.json > work/answers.json
```

The last command scores the rankers, FLAN and the typed pipeline. It writes 88 generation requests for the optional second reader. Start with an unused prompt filename. These readouts are **offline comparators**, not browser code.

**Qwen, optional.** Reproduction path used on Apple Silicon: Python 3.13, CMake, a C++ compiler and four CPU threads. Download the pinned [Qwen2.5-1.5B-Instruct Q4_K_M](https://huggingface.co/Qwen/Qwen2.5-1.5B-Instruct-GGUF/resolve/91cad51170dc346986eccefdc2dd33a9da36ead9/qwen2.5-1.5b-instruct-q4_k_m.gguf) as `work/qwen.gguf`. [The runner](../bench/instruct.py) verifies the hash before loading. Never substitute an untrusted binary or checkpoint. Linux users should omit Apple's BLAS flags.

```sh
python3.13 -m venv work/llama
CMAKE_BUILD_PARALLEL_LEVEL=4 \
 CMAKE_ARGS="-DGGML_METAL=OFF -DGGML_NATIVE=OFF -DGGML_BLAS=ON -DGGML_BLAS_VENDOR=Apple" \
 work/llama/bin/python -m pip install --no-cache-dir llama-cpp-python==0.3.38
work/llama/bin/python bench/instruct.py work/qa-prompts.json > work/qwen.json
node bench/instruct.ts work/qwen.json > work/instruct.json
```

The three browser model artifacts are already checked in with hashes. No conversion is needed. [Reader conversion recipe](../bench/reader.py) documents the original checkpoint, packages and quantization. If rebuilding for comparison, use a separate output directory.

## UI, reliability and visual checks

Use the installed Chrome channel for the spatial scripts and current macOS screenshots. For the other engines install Playwright's browser binaries. Leave port 14311 free. The tests use throwaway browser contexts.

```sh
npx --no-install playwright install chromium firefox webkit
npm run build
ATLAS_PREBUILT=1 npm run e2e
ATLAS_ENGINE=firefox ATLAS_PREBUILT=1 npm run test:flows
ATLAS_ENGINE=webkit ATLAS_PREBUILT=1 npm run test:flows
```

Pixel comparisons are intentionally platform-sensitive. Inspect a failure before accepting a new baseline. Linux CI runs the non-pixel flows on Chromium. WebKit in Playwright is not a physical iPhone or native Safari. Start `npm start` on port 4311 in one terminal. In a second terminal:

```sh
npm run test:space
FLAT=1 node test/spatial/readability.mjs
npm run test:frames
node test/field.mjs                # needs work/transfer/full.atlas.json
node test/releases.mjs             # needs the three transfer PDFs in work/blind
BASE=http://127.0.0.1:4311/ node test/public.mjs
```

The field and raw PDF tests only accept a loopback host. The PDF test loads three originals through the file picker, checks quarterly margins and annual net income, opens citations and reloads. The Expedia check opens both page 5 and page 7. It closes and relaunches a browser with the same disposable profile and asks a second question. The anonymous smoke uses a **new, isolated profile**, a synthetic record and a generated value; it never sends your local files. To test the published URL, run `node test/public.mjs` without BASE. See [film reproduction](../film/README.md) for the separate capture pipeline.

## Replay the last failure

For the Netflix and AT&T transfer pair the code delta is preserved, including the subsequent shared-date fix. For the later travel round compare [the initial run on the v2.0.0 tag](measurements/travel-first.json) with `node research/travel.ts work/blind` on the current checkout. From the **unchanged release checkout**, after acquiring the public files, reconstruct the older engine in a new temporary subdirectory under `work/`. Only those temporary files are patched. The module loader finds dependencies in the parent checkout. These commands use a POSIX shell and Git.

```sh
set -e
trial=$(mktemp -d work/before.XXXXXX)
cp -R src mcp research "$trial/"
(
  cd "$trial"
  git init -q
  git apply --reverse --check ../../docs/statement-repair.patch
  git apply --reverse ../../docs/statement-repair.patch
  node research/release.ts ../blind > initial.json
)
node research/release.ts work/blind > "$trial/current.json"
node --input-type=module - "$trial" <<'JS'
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
const load = path => JSON.parse(readFileSync(path))
for (const [file, ref] of [['initial','release-first'], ['current','release']]) {
  const got = load(process.argv[2] + '/' + file + '.json')
  const want = load('docs/measurements/' + ref + '.json')
  assert.equal(got.engine.digest, want.engine.digest)
  assert.deepEqual(got.cases.map(c=>c.rows), want.cases.map(c=>c.rows))
  console.log(file, got.passed, '/', got.total)
}
JS
```

Expected on the recorded inputs: 0/27 then 27/27. The patch is **not** a recommended deployment. It intentionally restores the faulty handling of units and periods in the disposable copy. None of the other original parser versions is needed for the current tests.
