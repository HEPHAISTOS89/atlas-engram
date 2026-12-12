## Local sentence retrieval

Original [sentence-transformers/all-MiniLM-L6-v2](https://huggingface.co/sentence-transformers/all-MiniLM-L6-v2) by the Sentence Transformers authors. The unmodified WordPiece tokenizer and dynamic 8-bit ONNX conversion are from [Xenova/all-MiniLM-L6-v2 at 751bff3](https://huggingface.co/Xenova/all-MiniLM-L6-v2/tree/751bff37182d3f1213fa05d7196b954e230abad9), Apache 2.0 (see LICENSE). SHA-256:

    afdb6f1a0e45b715d0bb9b11772f032c399babd23bfc31fed1c170afc848bdb1  onnx/model_quantized.onnx
    da0e79933b9ed51798a3ae27893d3c5fa4a201126cef75586296df9b4d2c62a0  tokenizer.json

ATLAS runs the encoder when requested in a local Web Worker via ONNX Runtime Web, with single-threaded WASM, a bounded 128-token uncased WordPiece input, mask-aware mean pooling and L2 normalization. This is English semantic retrieval, not generation or entailment. A high cosine score is not a probability of truth. Only in-scope observations are embedded. For large investigations the candidate set consists of the highest lexical/graph matches plus evenly spread in-scope observations (at most 128 records). Search does not write text or vectors to a server. The worker and its in-memory cache expire after idle time.
