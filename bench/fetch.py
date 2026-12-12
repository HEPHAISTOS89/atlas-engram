"""Fetch public benchmark inputs (not needed by the browser demo). No remote code."""
from pathlib import Path
from urllib.request import urlopen
import hashlib,zipfile
base=Path('work')
root='https://huggingface.co/Xenova/flan-t5-small/resolve/311454e83bc784267fd7eef5940ee854144abbec/'
def obtain(name,url,digest):
    path=base/name
    path.parent.mkdir(parents=True,exist_ok=True)
    if path.exists():
        data=path.read_bytes()
    else:
        with urlopen(url,timeout=180) as f: data=f.read(100*1024*1024)
    if hashlib.sha256(data).hexdigest()!=digest:
        raise ValueError('Wrong SHA-256, check file: '+name)
    if not path.exists(): path.write_bytes(data)
    print('Verified:',name)
    return path
z=obtain('scifact.zip','https://public.ukp.informatik.tu-darmstadt.de/thakur/BEIR/datasets/scifact.zip','536e14446a0ba56ed1398ab1055f39fe852686ecad24a6306c80c490fa8e0165')
with zipfile.ZipFile(z) as f:
    for record in ('corpus.jsonl','queries.jsonl','qrels/test.tsv'):
        f.extract('scifact/'+record,base)
for k,v in {
    'tokenizer_config.json':'8463612fde6595bf924e405f08192e1c58887e71332db2b9b287052dd3e180e1',
    'tokenizer.json':'d7af4599a1914d04aaf44839418757f40ccca4c78033edeba369484978378335',
    'onnx/encoder_model_quantized.onnx':'968ce399b8dcdfd4c36833db51e9f78f327f7272ee9e2777fc2b3c8693208e90',
    'onnx/decoder_model_quantized.onnx':'7f090cbd1281a9c896a070b424ceb18df45da6e78d16895a14c72387708db216'
}.items():obtain('flan/'+k,root+k,v)
import tarfile
z=obtain('data.tar.gz','https://scifact.s3-us-west-2.amazonaws.com/release/latest/data.tar.gz','11c621288d41ac144d29b13b0f8503b3820b7d6e8b1f6ff24dff335c196d76be')
with tarfile.open(z,'r:gz') as f:
    (base/'data').mkdir(exist_ok=True)
    for file in ('claims_dev.jsonl','corpus.jsonl'):
        with f.extractfile('data/'+file) as src:
            (base/'data'/file).write_bytes(src.read())

obtain('dev-v2.0.json','https://rajpurkar.github.io/SQuAD-explorer/dataset/dev-v2.0.json','80a5225e94905956a6446d296ca1093975c4d3b3260f1d6c8f68bc2ab77182d8')

obtain('fin-dev.json','https://raw.githubusercontent.com/czyssrs/FinQA/0f16e2867befa6840783e58be38c9efb9229d742/dataset/dev.json','a847fb7e0d61a3125a1e2909852df6b89f1ee64d2c5ff1bf689e332214deee51')
