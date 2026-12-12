# On-device agreement check

[CrossEncoder nli-MiniLM2-L6-H768](https://huggingface.co/cross-encoder/nli-MiniLM2-L6-H768/tree/b95119ce93d3e065de6214e38cd4a97b0f2f2c6d), Sentence Transformers / cross-encoder authors. Unmodified ONNX weights, tokenizer and configuration, Apache-2.0 (see LICENSE). We use the quantized variant with a WASM runtime on demand, not the original training backend. The label vocabulary is specific to this checkpoint. This classifier can miss contradictions and produce false positives. Check the passage and dates, not just the score.

SHA-256 of onnx/model_quint8_avx2.onnx:
44391a5241a62e0083c1a8899a71e69a092b95aea5ba89e14062925468eceac7
