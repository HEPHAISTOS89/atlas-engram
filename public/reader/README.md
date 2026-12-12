# Passage reader

[MiniLM uncased SQuAD 2](https://huggingface.co/deepset/minilm-uncased-squad2/tree/934656cdda79824eabf503ed56e15c01ddbdbe3f) by deepset, based on MiniLM and trained for extractive QA. [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). No endorsement implied.

Changes: exported the pinned safetensors checkpoint to ONNX and applied dynamic 8-bit quantization with ONNX Runtime. Unmodified WordPiece vocabulary. See bench/reader.py in the source repository for the conversion and source hashes. SHA-256 of the redistributed conversion:
ebdad152fcb36af5fa7c999ac64ba11b9250048dfabb822899698c90bffe1cb1

English text only. Predictions are offsets into a cited passage, not free-form responses or a verification of the claim. ATLAS uses a bounded context and checks the predicted offsets. See the SQuAD evaluation and abstention errors in docs/evaluation.md.
