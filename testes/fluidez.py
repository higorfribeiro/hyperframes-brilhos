# Fluidez medida nos quadros renderizados (sequência PNG do projeto de teste).
#   1) diferença média entre quadros consecutivos, agrupada pelo worker que fez o quadro
#      (no HyperFrames 0.10 os 6 workers se alternam: quadro n é do worker n mod 6);
#   2) estrela da ponta do rastro: posição medida na imagem contra a posição calculada;
#   3) chuvas: descida do conjunto de brilhos, quadro a quadro (opcional; precisa de uma
#      segunda sequência só com as chuvas, renderizada de t = 2,0 s em diante).
#
# Uso:  python testes/fluidez.py PASTA_DA_SEQUENCIA [PASTA_SO_COM_CHUVAS]
import json
import os
import subprocess
import sys

import numpy as np
from PIL import Image

pasta = sys.argv[1]
aqui = os.path.dirname(os.path.abspath(__file__))
arquivos = sorted(f for f in os.listdir(pasta) if f.endswith('.png'))


def carregar(i):
    return np.asarray(Image.open(os.path.join(pasta, arquivos[i])).convert('RGB')).astype(np.int16)


# ---------------------------------------------------------------- 1) quadros consecutivos
quadros = [carregar(i) for i in range(len(arquivos))]
difs = np.array([float(np.abs(quadros[i] - quadros[i - 1]).mean()) for i in range(1, len(quadros))])
print('1) diferenca media entre quadros consecutivos (0-255): min %.4f  mediana %.4f  max %.4f'
      % (difs.min(), np.median(difs), difs.max()))
ini, fim = 105, 219  # t = 3,5 a 7,3 s: os dois rastros acesos, sem entrada de letras
vizinhos = (difs[ini - 1:fim - 1] + difs[ini + 1:fim + 1]) / 2
rel = np.abs(difs[ini:fim] - vizinhos) / vizinhos
print('   de t=3,5 a 7,3 s, desvio de cada quadro contra a media dos dois vizinhos: mediana %.1f%%, maximo %.1f%%'
      % (np.median(rel) * 100, rel.max() * 100))
print('   media por worker (quadro mod 6):', '  '.join(
    '%d: %.4f' % (r, difs[[i for i in range(ini, fim) if (i + 1) % 6 == r]].mean()) for r in range(6)))

# ---------------------------------------------------------------- 2) ponta do rastro
dados = json.loads(subprocess.run(['node', os.path.join(aqui, 'cabeca.cjs')], capture_output=True, text=True, check=True).stdout)


def medir_estrela(img, cx, cy, raio=9):
    """Centro do nucleo quase branco da estrela da ponta, perto da posicao calculada.

    So contam pixels com os tres canais acima de 235: o texto creme (azul = 178) e o
    dourado (pouco azul) ficam de fora; sobra o miolo da estrela.
    """
    h, w = img.shape[:2]
    x0, x1 = int(round(cx)) - raio, int(round(cx)) + raio + 1
    y0, y1 = int(round(cy)) - raio, int(round(cy)) + raio + 1
    if x0 < 0 or y0 < 0 or x1 > w or y1 > h:
        return None
    branco = np.clip(img[y0:y1, x0:x1].min(axis=2).astype(np.float64) - 235, 0, None) ** 2
    # Menos de 12 pixels quase brancos: a estrela esta apagando (perto do "fim" do emissor)
    # e o que sobrou na janela nao e o miolo dela. Nao da para medir esse quadro.
    if int((branco > 0).sum()) < 12:
        return None
    yy, xx = np.mgrid[y0:y1, x0:x1]
    # +0,5: o centro do pixel de indice i fica em i + 0,5
    return float((xx * branco).sum() / branco.sum()) + 0.5, float((yy * branco).sum() / branco.sum()) + 0.5


print('2) estrela da ponta: posicao medida na imagem x posicao calculada pelo motor')
for nome in ('alto', 'baixo'):
    erros = []
    medidos = {}
    for q, c in enumerate(dados[nome]):
        if c is None:
            continue
        x, y, progresso, passada = c
        # so com a estrela inteira dentro do quadro e ja com tamanho cheio
        if not (0.1 < progresso < 0.85) or not (70 < x < 1850 and 70 < y < 1010):
            continue
        m = medir_estrela(quadros[q], x, y)
        if m is None:
            continue
        erros.append(float(np.hypot(m[0] - x, m[1] - y)))
        medidos[(passada, q)] = m
    erros = np.array(erros)
    # regularidade do passo medido, dentro de cada passada
    irregular = []
    for (passada, q), m in medidos.items():
        a, b = medidos.get((passada, q - 1)), medidos.get((passada, q + 1))
        if a and b:
            v1 = np.hypot(m[0] - a[0], m[1] - a[1])
            v2 = np.hypot(b[0] - m[0], b[1] - m[1])
            irregular.append(abs(v2 - v1))
    irregular = np.array(irregular)
    print('   %-5s: %d quadros medidos; erro de posicao mediana %.2f px, maximo %.2f px; '
          'variacao do passo entre quadros seguidos: mediana %.2f px, maximo %.2f px'
          % (nome, len(erros), np.median(erros), erros.max(), np.median(irregular), irregular.max()))

# ---------------------------------------------------------------- 3) chuvas
# Precisa de uma segunda sequencia so com as chuvas (sem rastros nem letras), de t = 2,0 s
# em diante: ai toda a luz do quadro e das chuvas e da para seguir a descida do conjunto.
if len(sys.argv) > 2:
    pasta2 = sys.argv[2]
    arquivos2 = sorted(f for f in os.listdir(pasta2) if f.endswith('.png'))
    print('3) chuvas (sequencia so com as chuvas, a partir de t = 2,0 s): %d quadros' % len(arquivos2))
    fundo = np.array([8, 74, 119], dtype=np.int16)
    alturas, luzes = [], []
    for nome_arquivo in arquivos2:
        img = np.asarray(Image.open(os.path.join(pasta2, nome_arquivo)).convert('RGB')).astype(np.int16)
        luz = np.clip(img - fundo, 0, None).sum(axis=2).astype(np.float64)
        luz[luz < 12] = 0
        total = luz.sum()
        luzes.append(total)
        alturas.append(float((np.arange(luz.shape[0])[:, None] * luz).sum() / total) if total > 0 else np.nan)
    alturas, luzes = np.array(alturas), np.array(luzes)
    # janela em que ja nasceram todas (t >= 2,7 s) e ainda ha luz bastante (ate t = 3,5 s)
    a, b = 21, 46
    passos = np.diff(alturas[a:b])
    mudancas = np.abs(np.diff(passos))
    print('   altura media (y) dos brilhos de 3 em 3 quadros, t=2,0..3,5 s:', ' '.join('%.0f' % v for v in alturas[1:46:3]))
    print('   de t=2,7 a 3,5 s: descida por quadro min %.2f  mediana %.2f  max %.2f px; maior mudanca entre quadros seguidos %.2f px'
          % (passos.min(), np.median(passos), passos.max(), mudancas.max()))
    rel_luz = np.abs(np.diff(luzes[a:b])) / luzes[a:b - 1]
    print('   luz total: variacao de um quadro para o seguinte mediana %.1f%%, maxima %.1f%%' % (np.median(rel_luz) * 100, rel_luz.max() * 100))
