# Monta as folhas de contato do projeto de teste a partir de uma sequência PNG.
#   renders/_conf/folha.jpg        : visão geral do filme (10 instantes, quadro inteiro)
#   renders/_conf/folha-chuva.jpg  : chuva das letras, de 2,0 a 3,5 s a cada 0,1 s (recorte em tamanho real)
#
# Uso:  python testes/folhas.py PASTA_DA_SEQUENCIA
import os
import sys

from PIL import Image, ImageDraw, ImageFont

pasta = sys.argv[1]
aqui = os.path.dirname(os.path.abspath(__file__))
saida = os.path.join(aqui, '..', 'renders', '_conf')
os.makedirs(saida, exist_ok=True)


def quadro(t):
    n = int(round(t * 30)) + 1
    return Image.open(os.path.join(pasta, 'frame_%06d.png' % n)).convert('RGB')


def fonte(tamanho):
    for nome in ('arialbd.ttf', 'arial.ttf', 'DejaVuSans-Bold.ttf'):
        try:
            return ImageFont.truetype(nome, tamanho)
        except OSError:
            pass
    return ImageFont.load_default()


def folha(tempos, colunas, recorte, tamanho, nome, margem=6):
    largura, altura = tamanho
    linhas = (len(tempos) + colunas - 1) // colunas
    img = Image.new('RGB', (colunas * largura + (colunas - 1) * margem, linhas * altura + (linhas - 1) * margem), 'white')
    f = fonte(max(18, altura // 16))
    for i, t in enumerate(tempos):
        q = quadro(t)
        if recorte:
            q = q.crop(recorte)
        if q.size != (largura, altura):
            q = q.resize((largura, altura), Image.LANCZOS)
        d = ImageDraw.Draw(q)
        rotulo = ('%.1f s' % t).replace('.', ',')
        d.rectangle([0, 0, d.textlength(rotulo, font=f) + 16, f.size + 12], fill=(0, 0, 0))
        d.text((8, 5), rotulo, fill=(255, 255, 255), font=f)
        img.paste(q, ((i % colunas) * (largura + margem), (i // colunas) * (altura + margem)))
    caminho = os.path.join(saida, nome)
    img.save(caminho, quality=90)
    print(os.path.abspath(caminho), img.size)


# Visão geral: quadro inteiro reduzido à metade.
folha([0.5, 1.0, 1.5, 2.0, 2.5, 3.0, 4.0, 5.5, 7.0, 7.7], 2, None, (960, 540), 'folha.jpg')
# Chuva das letras: recorte em tamanho real da faixa das letras e da queda.
folha([2.0 + 0.1 * i for i in range(16)], 2, (460, 450, 1460, 900), (1000, 450), 'folha-chuva.jpg')
