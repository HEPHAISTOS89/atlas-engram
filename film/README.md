# When does a finding fail?

[MP4](https://github.com/HEPHAISTOS89/atlas-engram/releases/download/v2.0.0/Atlas.mp4) · [Media probe and action log](../docs/measurements/capture.json) · [Evidence behind the numbers](../docs/evaluation.md)

100 seconds · 1920 × 1080 · H.264, 30 fps · AAC stereo, 48 kHz. English titles over product captures, original instrumental score, no narration.

| Approx. time | Sequence |
|---|---|
| 00:00–00:05 | Opening title and interactive library |
| 00:05–00:15 | Ten real reports and transcript material, 21,752 graph points → 319 with passages hidden |
| 00:15–00:38 | Separate three-issuer case, research question, tools, comparison, exact source and computational chain |
| 00:38–00:45 | Conflict check on opposing synthetic statements |
| 00:45–01:02 | Apple filing, withdrawal, affected paths and restoration |
| 01:02–01:15 | Replay at different disclosure dates |
| 01:15–01:25 | Synthetic staff loss and restoration |
| 01:25–01:35 | Measured retrieval and worker-interruption results |
| 01:35–01:40 | Public demo address |

The cut changes workspaces and compresses time. Inputs are set up off camera; the three-issuer answer does **not** come from the earlier ten-file graph. Performance figures refer to separate experiments, not playback speed. [Sequence](sequence.mjs) invokes app controls and asserts results. [Camera](camera.mjs) captures the local production build; [renderer](render.mjs) applies editorial moves, titles and transitions. [Score](score.py) synthesizes the soundtrack. The recording precedes the Netflix / AT&T and Expedia parser fixes; none of those PDFs is in the film. The ten-source run was repeated after that fix with the same report fingerprint and graph counts. A new draft run on the 2.0.1 build reproduced all 27 recorded events and the same 2,925-frame plan.

## Recreate

From the repository root, complete [base build and full reports preparation](../docs/reproduce.md) first. The file `work/transfer/full.atlas.json` is required. Use a fresh working folder with disk space for thousands of JPEGs. Requires installed desktop Chrome, FFmpeg with libx264 and Python 3.13. The browser setup targets local development, not a remote account.

```sh
npm --prefix film ci --ignore-scripts --no-audit --no-fund
python3.13 -m venv work/filmenv
work/filmenv/bin/python -m pip install numpy==2.5.5 scipy==1.18.1 fonttools==4.69.1 brotli==1.2.1
work/filmenv/bin/python film/score.py
work/filmenv/bin/python film/type.py
npm start
```

In another terminal at repository root:

```sh
DRAFT=1 node film/sequence.mjs
DRAFT=1 node film/render.mjs
# Inspect work/screen/atlas/rough-review/ before recording.
node film/sequence.mjs
STILLS=1 node film/render.mjs
node film/render.mjs
ffprobe -v error -show_streams -show_format work/screen/atlas/Atlas.mp4
ffmpeg -hide_banner -xerror -i work/screen/atlas/Atlas.mp4 -f null -
```

Default port 4311. For another loopback build set PORT for the sequence command. The full render replaces its previous output; use a separate checkout for comparisons. Browser, font, animation, machine load and encoder variation can change bytes. Inspect the decoded playback as well as the frame plan. The distributed MP4 has SHA-256 `ccf951f47294dce9e383def1a47ec555eb35e95de2add341c5c32a2f912f9632`.
