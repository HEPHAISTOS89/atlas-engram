"""Build the optional on-device extractive QA reader. Only safetensors, no hub code.

CPU: Python 3.13, torch==2.11.0 transformers==4.57.6 onnx==1.23.2
onnxruntime==1.32.0 onnxscript. Source: deepset/minilm-uncased-squad2 CC BY 4.0.
"""
from pathlib import Path
import hashlib
import os
import shutil
import sys
import urllib.request

os.environ['HF_HUB_OFFLINE']='1'
os.environ['HF_HUB_DISABLE_TELEMETRY']='1'

pinned = "https://huggingface.co/deepset/minilm-uncased-squad2/resolve/934656cdda79824eabf503ed56e15c01ddbdbe3f/"
base = Path(sys.argv[1] if len(sys.argv)>1 else 'work/reader')
raw = base / 'input'
out = Path(sys.argv[2] if len(sys.argv)>2 else 'public/reader')
def sha(p):
    return hashlib.sha256(p.read_bytes()).hexdigest()

def fetch():
    raw.mkdir(exist_ok=True,parents=True)
    out.mkdir(exist_ok=True,parents=True)
    for name,digest in {
        'model.safetensors':'240478c7251d5e55be35feb47177054b960259b9328af662ea3cee87ce9755a6',
        'vocab.txt':'07eced375cec144d27c900241f3e339478dec958f92fddbc551f295c992038a3',
        'config.json':'688d980e03e028843d378fb3bf9919dc4b677b24e2a6ef37c97815d5c056151b'
      }.items():
        dst=raw/name
        if not dst.exists():
            with urllib.request.urlopen(pinned+name,timeout=180) as r:
                dst.write_bytes(r.read(140_000_000))
        if sha(dst)!=digest:raise ValueError('Wrong checksum: '+name)
    shutil.copyfile(raw/'vocab.txt',out/'vocab.txt')

def convert():
    import torch
    from transformers import BertForQuestionAnswering,BertTokenizerFast
    from onnxruntime.quantization import QuantType,quantize_dynamic
    import onnxruntime as runtime
    torch.set_num_threads(2)
    model=BertForQuestionAnswering.from_pretrained(str(raw),local_files_only=True,use_safetensors=True,attn_implementation='eager').eval()
    tok=BertTokenizerFast(vocab_file=str(raw/'vocab.txt'),do_lower_case=True)
    class Export(torch.nn.Module):
        def __init__(self,net):
            super().__init__()
            self.model=net
        def forward(self,input_ids,token_type_ids):
            # Batch size 1; no padding, so every token is attended.
            return self.model(input_ids=input_ids,token_type_ids=token_type_ids,attention_mask=torch.ones_like(input_ids),return_dict=False)
    reader=Export(model).eval()
    batch=tok("Where did they gather?", "The company gathered in Denver for its first conference.",return_tensors="pt")
    inputs=(batch.input_ids,batch.token_type_ids)
    full=base/'reader.onnx'
    names=['input_ids','token_type_ids','start_logits','end_logits']
    with torch.no_grad():
        torch.onnx.export(reader,inputs,full,input_names=names[:2],output_names=names[2:],
            dynamic_axes={k:{1:"tokens"} for k in names},opset_version=17,dynamo=False)
    compressed=out/'reader-int8.onnx'
    quantize_dynamic(str(full),str(compressed),weight_type=QuantType.QUInt8,
                     op_types_to_quantize=['MatMul','Gather'],per_channel=False)
    options=runtime.SessionOptions()
    options.intra_op_num_threads=2
    pair=runtime.InferenceSession(str(compressed),options,providers=['CPUExecutionProvider'])
    for question,context in [
        ('Which city hosted the convention?', 'The twentieth convention took place in Lisbon.'),
        ('Who gave the signal?', 'Anika turned toward the audience and gave the signal to start the recital.'),
        ('Which city hosted the convention?', 'Participants gathered to make a schedule.')]:
        t=tok(question,context,return_tensors='pt')
        with torch.no_grad(): ref=reader(t.input_ids,t.token_type_ids)
        candidate=pair.run(None,{k:t[k].numpy() for k in names[:2]})
        assert all(x.shape==y.shape for x,y in zip(ref,candidate))
        print('Top boundary indices (fp32 vs quantized)',[int(r.argmax()) for r in ref],[int(r.argmax()) for r in candidate])
    print(sha(compressed),compressed.stat().st_size)

if __name__=='__main__':
    fetch()
    convert()
