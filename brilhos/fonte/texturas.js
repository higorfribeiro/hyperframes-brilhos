// Texturas das partículas, calculadas por fórmula (nada é baixado nem desenhado em
// canvas 2D). Por isso ficam prontas de forma síncrona e são idênticas em todo worker.
//
// Cada textura guarda a cor no RGB (dourado nas bordas, quase branco no núcleo) e a
// intensidade no alfa. Com mesclagem aditiva o resultado é cor * alfa somado ao fundo.

import {
  DataTexture,
  RGBAFormat,
  UnsignedByteType,
  LinearFilter,
  LinearMipmapLinearFilter,
  ClampToEdgeWrapping,
  NoColorSpace,
} from 'three';

function limitar(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

// Transição suave de 0 a 1 entre a e b (aceita a > b para inverter).
function suave(a, b, x) {
  const t = limitar((x - a) / (b - a));
  return t * t * (3 - 2 * t);
}

// Dourado quente usado na parte fraca de cada textura.
// Sem azul de propósito: em modo "tela" sobre fundo azul, qualquer azul na fonte
// empalidece o dourado.
const OURO = [255, 188, 6];

function criarTextura(tamanho, intensidade, inicioBranco) {
  const dados = new Uint8Array(tamanho * tamanho * 4);
  let o = 0;
  for (let y = 0; y < tamanho; y++) {
    const ny = ((y + 0.5) / tamanho) * 2 - 1;
    for (let x = 0; x < tamanho; x++) {
      const nx = ((x + 0.5) / tamanho) * 2 - 1;
      const r = Math.hypot(nx, ny);
      const i = limitar(intensidade(nx, ny, r));
      // Quanto mais intenso, mais perto do branco (núcleo quase branco).
      const branco = suave(inicioBranco, 1, i);
      dados[o++] = 255;
      dados[o++] = Math.round(OURO[1] + (252 - OURO[1]) * branco);
      dados[o++] = Math.round(OURO[2] + (236 - OURO[2]) * branco);
      dados[o++] = Math.round(i * 255);
    }
  }
  const textura = new DataTexture(dados, tamanho, tamanho, RGBAFormat, UnsignedByteType);
  textura.magFilter = LinearFilter;
  textura.minFilter = LinearMipmapLinearFilter;
  textura.generateMipmaps = true;
  textura.wrapS = ClampToEdgeWrapping;
  textura.wrapT = ClampToEdgeWrapping;
  textura.colorSpace = NoColorSpace;
  textura.needsUpdate = true;
  return textura;
}

// Poeira: ponto pequeno com núcleo firme e borda macia.
function pontoPoeira(nx, ny, r) {
  return 1 - suave(0.3, 0.95, r);
}

// Brilho difuso (névoa de luz e cabeça do rastro): gaussiana que zera na borda.
function brilhoDifuso(nx, ny, r) {
  return Math.exp(-(r * r) / (2 * 0.27 * 0.27)) * (1 - suave(0.72, 1, r));
}

// Bokeh: bolinha de luz macia, uniforme por dentro e com a borda esfumada.
function discoBokeh(nx, ny, r) {
  return 1 - suave(0.5, 0.98, r);
}

// Estrela de quatro pontas: núcleo forte, halo e dois raios finos (o vertical mais longo).
function estrelaQuatroPontas(nx, ny, r) {
  const ax = Math.abs(nx);
  const ay = Math.abs(ny);
  const nucleo = Math.exp(-Math.pow(r / 0.055, 2));
  const halo = 0.3 * Math.exp(-Math.pow(r / 0.2, 2));
  // Raio horizontal (chega a 78% da largura).
  const hx = limitar(1 - ax / 0.78);
  const larguraH = 0.006 + 0.024 * hx * hx;
  const raioH = Math.exp(-Math.pow(ay / larguraH, 2)) * Math.pow(hx, 2.4) * 0.95;
  // Raio vertical (chega quase à borda).
  const vy = limitar(1 - ay / 0.97);
  const larguraV = 0.006 + 0.024 * vy * vy;
  const raioV = Math.exp(-Math.pow(ax / larguraV, 2)) * Math.pow(vy, 2.4) * 0.95;
  const janela = 1 - suave(0.9, 1, Math.max(ax, ay));
  return (nucleo + halo + raioH + raioV) * janela;
}

export function criarTexturas() {
  return {
    poeira: criarTextura(32, pontoPoeira, 0.55),
    brilho: criarTextura(128, brilhoDifuso, 0.6),
    bokeh: criarTextura(128, discoBokeh, 0.6),
    estrela: criarTextura(256, estrelaQuatroPontas, 0.35),
  };
}
