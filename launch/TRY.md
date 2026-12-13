# Tracefold · 2.3.0 · Studio

**Can you prove a figure, and tell when you no longer can?**

This prebuilt edition runs on one computer. Keep the folder together. You need Python 3 and a recent browser. No npm install, API key, server account or document upload.

1. Open **Ouvrir Tracefold.command** on macOS, or run `python3 run.py` from this folder (`py -3 run.py` on Windows). Leave the terminal open. The app listens only at [127.0.0.1:4379](http://127.0.0.1:4379/). Stop it with Ctrl+C.
2. From the home page choose **Try demo**. The example runs immediately. Direct links to Investigate still require **Run investigation**. **Replay steps** lets you inspect the recorded activity at your pace. On small screens, expand **Activity**.
3. Select **Explore evidence**. Read the chain of ownership. On the last card, **Open source** takes you to the original CSV. The first numeric column is 2025. Units: USD millions.
4. Return to the investigation. Select **Run without Brand register** just below the figure. The figure disappears because the trading name cannot be connected to its owner. **Original** restores the previous view.
5. Open **Evidence map** from Tideglass. Drag to turn the layers. Select a point to isolate its inputs, or use **2D**. On desktop, **Focus mode** hides the sidebar. Escape brings it back. If the browser cannot use WebGL2, use the flat map instead.

## Challenge the example

Use **New project → Create & add source**, select one file from **Samples**, then **Add collection**. Open **Investigate** and ask:

> What was the FY2025 revenue of the ultimate parent of Cinderbay?

Start a fresh project for each file. A and B change the revenue row. C keeps B's amount but removes the statement establishing where the ownership chain ends. You can also change the first number after `Revenue,` in a copy of A and repeat the test.

Expected results: A **USD 673 million**, B **USD 926 million**, C **Unknown**. Five references support each numeric answer. Tideglass and Cinderbay are fictional datasets. The mechanism is real; it checks evidence in the corpus, not the truth of a real issuer's disclosures.

## Local scope

Data is stored in this browser profile at this origin. A different port or private window has different storage. Keep independent copies of original files and exports. Use sample or authorized material. This is a bounded investigation workbench, not an unrestricted financial assistant, a multi-user deployment or a sponsored certification.
