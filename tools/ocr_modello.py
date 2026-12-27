#!/usr/bin/env python3
"""Il modello della seconda lettura dell'OCR (dati/ocr-seconda): PP-OCRv6 small di PaddleOCR (Apache-2.0), nella versione
ONNX di RapidOCR, ridotto per il browser. La lettura delle lettere latine resta identica:
  - dell'ultimo strato restano solo le lettere latine, le cifre e i segni (177 classi su 18.710: via il cinese e gli altri);
  - i pesi sono salvati a 16 bit con accanto la conversione a 32, che il motore fa una volta all'avvio.
Da 21 MB a 6. Si rilancia solo per cambiare modello:  pip install onnx numpy && python3 tools/ocr_modello.py"""
import hashlib, json, pathlib, urllib.request
import numpy as np, onnx
from onnx import TensorProto, helper, numpy_helper as nh

URL = 'https://www.modelscope.cn/models/RapidAI/RapidOCR/resolve/v3.10.0/onnx/PP-OCRv6/rec/PP-OCRv6_rec_small.onnx'
SHA = '6f327246b50388f3c176ae304bd95767ea6dc0c9ae92153ef8cbe210b3c14884'
OUT = pathlib.Path(__file__).resolve().parent.parent / 'dati' / 'ocr-seconda'
TENUTE = set('0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz'
             'àèéìíòóùúÀÈÉÌÒÙáâäãåæçêëîïñôöõøœûüÿßÁÂÄÃÅÆÇÊËÍÎÏÑÓÔÖÕØŒÚÛÜ'
             ' .,;:!?\'"’‘“”«»()[]{}/\\|-–—_+=*&%€$£@#§°ª²³×±<>•·…©®½¼~^')
PESI, SCARTI = 'linear_8.w_0', 'linear_8.b_0'  # l'ultimo strato: 120 × 18.710


def main():
    b = urllib.request.urlopen(URL, timeout=120).read()
    if hashlib.sha256(b).hexdigest() != SHA: raise SystemExit('ERRORE: il modello scaricato non è quello atteso')
    m = onnx.load_from_string(b); g = m.graph
    classi = [''] + next(p.value for p in m.metadata_props if p.key == 'character').split('\n')  # la 0 è «nessuna lettera»
    n = next(t for t in g.initializer if t.name == SCARTI).dims[0]
    classi += [' '] * (n - len(classi))
    tenute = [0] + [i for i, c in enumerate(classi) if i and c in TENUTE]
    for t in g.initializer:
        if t.name in (PESI, SCARTI): t.CopyFrom(nh.from_array(nh.to_array(t)[..., tenute].copy(), t.name))
    del m.metadata_props[:]; del g.value_info[:]
    g.output[0].type.tensor_type.shape.dim[2].dim_value = len(tenute)
    conv = []
    for t in list(g.initializer):
        a = nh.to_array(t)
        if t.data_type == TensorProto.FLOAT and a.size > 64 and np.abs(a).max() < 65000:
            g.initializer.remove(t); g.initializer.append(nh.from_array(a.astype(np.float16), t.name + '__m'))
            conv.append(helper.make_node('Cast', [t.name + '__m'], [t.name], to=TensorProto.FLOAT, name=t.name + '__m_c'))
    nodi = list(g.node); del g.node[:]; g.node.extend(conv + nodi)
    onnx.checker.check_model(m); OUT.mkdir(parents=True, exist_ok=True)
    onnx.save(m, OUT / 'modello.onnx')
    (OUT / 'lettere.json').write_text(json.dumps([classi[i] for i in tenute], ensure_ascii=False), encoding='utf-8')
    print(f"{len(tenute)} classi, {(OUT / 'modello.onnx').stat().st_size / 1e6:.1f} MB")


if __name__ == '__main__': main()
