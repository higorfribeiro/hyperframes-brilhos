# Compara duas sequências PNG quadro a quadro (pixels decodificados, sem compressão no meio).
import sys, os, hashlib
import numpy as np
from PIL import Image
a, b = sys.argv[1], sys.argv[2]
fa = sorted(f for f in os.listdir(a) if f.endswith('.png'))
fb = sorted(f for f in os.listdir(b) if f.endswith('.png'))
print('quadros:', len(fa), len(fb))
dif = 0; pior = 0; pior_q = None; total_px_dif = 0; piores = []
for x, y in zip(fa, fb):
    ia = np.asarray(Image.open(os.path.join(a, x)).convert('RGB')).astype(np.int16)
    ib = np.asarray(Image.open(os.path.join(b, y)).convert('RGB')).astype(np.int16)
    if ia.shape != ib.shape:
        print('tamanho diferente em', x, ia.shape, ib.shape); dif += 1; continue
    d = np.abs(ia - ib)
    m = int(d.max())
    if m > 0:
        dif += 1
        n = int((d.max(axis=2) > 0).sum())
        total_px_dif += n
        piores.append((m, n, x))
        if m > pior: pior, pior_q = m, x
print('quadros com alguma diferenca:', dif, 'de', min(len(fa), len(fb)))
print('maior diferenca de canal (0-255):', pior, 'em', pior_q)
print('pixels diferentes somados:', total_px_dif)
for m, n, x in sorted(piores, reverse=True)[:8]:
    print('  ', x, 'max', m, 'pixels', n)
