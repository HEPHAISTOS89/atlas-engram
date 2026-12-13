# Tracefold — Answers you can trace

A 56-second product film, 1920×1080, 60 fps. The score **Paper Current** and the sound effects are synthesized here. No voice-over, stock footage, sampled recordings, model API or cloud renderer. The film is an edited demonstration, not a continuous recording or a speed benchmark.

**Rehearse the investigation.** From the home screen choose **Try demo → Run investigation**. Tideglass is fictional. Seven documents are included, six in scope. Read **Activity → Replay steps**; the clock there belongs to the actual run. In **Explore evidence**, move through five references, then open the original CSV. Record 3 shows `Revenue,418,355`, with 2025 in the first numeric column and USD millions as the unit. Under **Skeptic**, test without the brand register: the name no longer connects to the company. Check that the result is **Unknown**, not zero. Select **Original**. The rotating layers at 46 s are a separate R&D investigation; graph proximity is not evidence. To see that view, open **The research premium → Evidence map → Layers**.

## Reproduce on a clean checkout

Use Node 24.14.1, Chrome, FFmpeg/ffprobe (libx264, AAC, ebur128, framemd5), Python 3 with a virtual environment, and enough free disk for the 2× captures. Dependency installation may require network. The app itself serves its files, models and fonts locally.

```sh
npm ci --ignore-scripts --no-audit --no-fund
(cd film && npm ci --ignore-scripts --no-audit --no-fund)
npm run verify
mkdir -p work/screen/atlas work/launch
python3 -m venv work/film-env
source work/film-env/bin/activate
python -m pip install numpy scipy fonttools brotli
python film/type.py
python film/launch/score.py
cp -R dist launch/app  # first run; use an empty destination
python3 launch/run.py --no-browser
```

Leave the last command running. In a second terminal, from the repository root:

```sh
source work/film-env/bin/activate
export BASE=http://127.0.0.1:4379/
node film/launch/control.mjs
TAKE=final node film/launch/capture.mjs
node film/launch/motion.mjs
node film/launch/render.mjs --preview
node --expose-gc film/launch/render.mjs
python film/launch/audit.py
```

Outputs live in `work/launch`: `Tracefold.mp4`, `score.wav`, `render.json`, `take/receipt.json`, `moves/motion.json`, `audit.json`, `frames.csv` and `sheets/`. Browser captures run in fresh contexts. Time, available acceleration, fonts, machine latency, replay metadata and compression can affect the pixels; this is not a bitwise reproducibility claim. The procedure is for the bundled data, not private documents.

## Check that the amount is data-driven

The control script changes the names, reverses the input order and imports three synthetic collections through the file picker. A and B must produce different numbers and real excerpts. C must abstain when the root declaration is absent, even though the accounts are unchanged. It then opens the original Tideglass project to verify that the other projects have not changed it. See `work/launch/control/` for the files, screenshots and JSON record. Copy the three generated collections into a `Samples` directory next to `run.py` to follow the [independent walkthrough](../../launch/TRY.md).

## What is edited?

- **0–8 s**: title design over a plate derived from the product's source view; motion is captured by dragging the WebGL surface.
- **8–21 s**: cropped captures. Search, Connect and Verify are editorial descriptions of selected recorded events, not fabricated progress or three autonomous language models. The renderer asserts the ownership result, trace, countercheck and source row against the browser receipt.
- **21–33 s**: the real evidence stack. The CSS transitions are sampled in the browser; the cursor, highlights, zooms, captions and page turns are composited.
- **33–46 s**: withdrawing the register changes the admissible evidence. Switching back shows the original result again. No real-world issuer or sponsor validation is implied.
- **46–56 s**: a separate R&D dependency graph, the home screen, then the sign-off.

The audit checks the muxed streams, every decoded frame's timestamp and full-resolution YUV checksum, luma changes on a 640×360 map, title bounds, audio peaks and loudness, with 800 stereo sample pairs per frame. Each sheet contains two seconds, ten columns by twelve rows, left to right and top to bottom. The numerical checks can catch blank frames, consecutive duplicates, title escapes, audio dropouts and large changes away from edits. They cannot certify taste or meaning; inspect the transitions, product text and source semantics separately. See the [project review skill](../../design/tracefold-review/SKILL.md).
