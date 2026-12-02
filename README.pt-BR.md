# hyperframes-brilhos

[English](README.md) · **Português**

Motor de brilhos dourados para vídeos feitos no [HyperFrames](https://hyperframes.heygen.com),
construído com [three.js](https://threejs.org) e [three.quarks](https://github.com/Alchemist0823/three.quarks).

![Quadro do exemplo: rastros de brilho dourado e brilhos caindo das letras](docs/exemplo.jpg)

Ele faz dois efeitos:

- **Rastros:** um brilho percorre um caminho curvo e deixa um rastro de poeira, bokeh,
  estrelinhas e névoa que continua vivo depois da passada.
- **Chuvas:** brilhos delicados se soltam de um ponto (o pé de uma letra, por exemplo)
  e caem balançando.

O ponto principal é o **determinismo**: o mesmo instante sempre gera o mesmo quadro,
não importa em que ordem os quadros são pedidos nem quantos workers renderizam ao mesmo
tempo. Isso é o que o HyperFrames exige para o render sair certo (testado com 6 workers:
diferença de pixel zero).

## Como usar

Copie `brilhos/hf-brilhos.js` para o seu projeto HyperFrames. É um arquivo único, sem
dependências: o three.js e o three.quarks já estão dentro dele.

```html
<!-- o canvas vai por cima de tudo, em modo "tela": o fundo preto some -->
<canvas id="brilhos" width="1920" height="1080" data-layout-ignore
        style="position:absolute; inset:0; mix-blend-mode:screen; pointer-events:none"></canvas>

<script src="brilhos/hf-brilhos.js"></script>
<script>
  // Crie o motor de forma síncrona, junto com a linha do tempo GSAP.
  HFBrilhos.criar({
    canvas: document.getElementById("brilhos"),
    largura: 1920,
    altura: 1080,
    semente: 2026,
    emissores: [
      { id: "alto",
        caminho: [[-80, 520], [520, 230], [1080, 300], [1720, 60]],
        inicio: 0.3, duracaoPercurso: 1.6, repetirACada: 2.6, fim: 7.6 }
    ],
    chuvas: [
      { id: "letra-0", x: 555, y: 600, t: 2.0, quantidade: 10 }
    ]
  });
</script>
```

O motor escuta o evento `hf-seek` do HyperFrames e desenha cada quadro sozinho.
Se preferir controlar na mão, passe `ouvirSeek: false` e chame `motor.desenhar(t)`.

O exemplo completo está em [`index.html`](index.html): duas passadas de brilho e dez
letras que soltam brilhos ao pousar. Para ver:

```bash
npx hyperframes preview
npx hyperframes render --output exemplo.mp4
```

## Opções

### `HFBrilhos.criar(opções)`

| Opção | Padrão | O que faz |
| --- | --- | --- |
| `canvas` | — | `<canvas>` onde desenhar. Fundo preto e partículas aditivas: use `mix-blend-mode: screen`. |
| `largura`, `altura` | 1920, 1080 | Tamanho do quadro em pixels. |
| `semente` | 1 | Número ou texto. Mudar a semente muda o desenho inteiro. |
| `fps` | 30 | Quadros por segundo do render. |
| `passosPorQuadro` | 2 | Passos de simulação por quadro. |
| `ouvirSeek` | true | Escuta o `hf-seek` do HyperFrames e desenha sozinho. |
| `emissores` | [] | Lista de rastros (abaixo). |
| `chuvas` | [] | Lista de chuvas (abaixo). |

### Emissores (rastros)

| Campo | Padrão | O que faz |
| --- | --- | --- |
| `id` | — | Nome do emissor. Entra na semente: trocar o nome muda o desenho. |
| `caminho` | — | `[[x, y], ...]` em pixels do quadro, no mínimo 2 pontos. É suavizado (Catmull-Rom). |
| `inicio` | 0 | Segundo em que a primeira passada começa. |
| `duracaoPercurso` | 1,4 | Segundos que a ponta leva para percorrer o caminho. |
| `repetirACada` | 0 | Segundos entre o começo de uma passada e o da seguinte. 0 = uma passada só. |
| `fim` | sem fim | Segundo em que o emissor já está apagado. |
| `desvanecer` | 0,8 | Segundos que ele leva apagando antes do `fim`. |
| `intensidade` | 1 | 0 a 1: quantidade de partículas. |
| `intensidadeRepeticao` | 0,7 | Força das passadas depois da primeira. |
| `escala` | 1 | Multiplica tamanhos e largura do rastro. |
| `largura` | 42 | Meia largura do rastro, em pixels, antes da escala. |
| `mistura` | 1 cada | `{ poeira, bokeh, estrelas, nevoa }`: dose de cada tipo de partícula. |

### Chuvas

| Campo | Padrão | O que faz |
| --- | --- | --- |
| `id` | — | Nome da chuva. Entra na semente: dê um nome por letra. |
| `x`, `y` | — | Ponto de onde os brilhos se soltam, em pixels do quadro. |
| `t` | — | Segundo em que as partículas começam a nascer. |
| `largura` | 40 | Faixa horizontal, em pixels, onde as partículas nascem. |
| `quantidade` | 10 | Número exato de partículas. |
| `vida` | 1,2 | Duração máxima em segundos. Cada partícula vive de 80% a 100% disso. |
| `intensidade` | 1 | 0 a 1: brilho das partículas. |
| `escala` | 1 | Multiplica tamanhos, queda e balanço. |
| `espalhar` | 0,15 | Segundos pelos quais os nascimentos se distribuem. |
| `quedaMin`, `quedaMax` | 120, 280 | Queda total em pixels até o fim da vida. |
| `fracaoEstrelas` | 0,3 | Parte das partículas que são estrelinhas. O resto é poeira. |

### O que `criar()` devolve

| Função | O que faz |
| --- | --- |
| `desenhar(t)` | Desenha o quadro do instante `t` (segundos). |
| `posicaoDaCabeca(id, t)` | `{ x, y, progresso, passada }` da ponta do rastro, ou `null`. |
| `estatisticas()` | Contagem de partículas, passos simulados e reconstruções. |
| `assinatura()` | Resumo (hash) do estado, para testes de determinismo. |
| `destruir()` | Solta o contexto WebGL e os ouvintes. |

## Como o determinismo funciona

- A simulação anda em passos fixos (2 por quadro a 30 fps = 1/60 s).
- Todo sorteio do three.quarks sai de um gerador `mulberry32` semeado de novo antes de
  cada sistema, em cada passo, com a semente, o emissor, o tipo e o número do passo.
- O pacote final troca `Math.random`, `performance.now` e `requestAnimationFrame` por
  versões fixas, e o empacotador confere que nenhuma chamada original sobrou.
- As texturas são calculadas por fórmula, de forma síncrona, sem carregar imagens.
- Se o instante pedido for anterior ao já simulado, tudo é recriado e simulado do zero
  até lá. Um worker que começa no meio do filme faz esse aquecimento uma vez e depois
  só avança.

## Mexer no código

O código comentado está em `brilhos/fonte/`. Depois de editar, gere de novo o arquivo
único (precisa de Node 18+ e, na primeira vez, de internet para o `npx` baixar o esbuild):

```bash
node brilhos/empacotar.mjs
```

As bibliotecas usadas no empacotamento estão em `vendor/`: three 0.187.0,
three.quarks 0.18.0 e quarks.core 0.18.0.

## Testes

Os testes em `testes/` usam a mesma configuração do exemplo:

```bash
node testes/estado.cjs            # determinismo do estado, custo e contagem de partículas
python testes/fluidez.py <pasta-de-quadros>                # fluidez do movimento
python testes/comparar.py <pasta-a> <pasta-b>              # diferença de pixel entre dois renders
python testes/folhas.py <pasta-de-quadros>                 # folhas de contato para conferir
```

Os testes em Python precisam de `numpy` e `Pillow`.

## Licença

MIT, veja [LICENSE](LICENSE). O three.js e o three.quarks embutidos também são MIT;
os avisos deles estão em [`vendor/`](vendor) e em [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

Feito pela Bluedog Media.
