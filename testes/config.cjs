// Mesma configuração de emissores e chuvas do index.html do exemplo, para os
// testes que rodam em Node (sem WebGL). Se mudar lá, mude aqui.

function emissores(fimDoFilme) {
  return [
    {
      id: 'alto',
      caminho: [[-80, 520], [240, 430], [520, 230], [820, 170], [1080, 300], [1360, 180], [1720, 60]],
      inicio: 0.3, duracaoPercurso: 1.6, repetirACada: 2.6, fim: fimDoFilme - 0.4, intensidade: 1, escala: 1,
    },
    {
      id: 'baixo',
      caminho: [[2000, 950], [1650, 880], [1380, 960], [1100, 1010], [820, 930], [560, 990]],
      inicio: 1.2, duracaoPercurso: 1.4, repetirACada: 3.0, fim: fimDoFilme, intensidade: 0.8, escala: 0.85,
    },
  ];
}

// Dez "letras" a cada 90 px, pé em y = 600, uma a cada 0,06 s a partir de 2,0 s.
function chuvasDoTeste() {
  const quantidades = [6, 8, 10, 12, 14, 7, 9, 11, 13, 14];
  const vidas = [0.9, 1.0, 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.2, 1.0];
  const lista = [];
  for (let i = 0; i < 10; i++) {
    lista.push({ id: 'letra-' + i, x: 555 + 90 * i, y: 600, largura: 64, t: 2.0 + 0.06 * i,
      quantidade: quantidades[i], vida: vidas[i], intensidade: 1, escala: 1 });
  }
  return lista;
}

// Opções completas do projeto de teste (8 s).
function opcoesDoTeste(extra) {
  return Object.assign({ semRender: true, largura: 1920, altura: 1080, semente: 2026,
    emissores: emissores(8), chuvas: chuvasDoTeste() }, extra || {});
}

// Cenário de volume pedido: 300 chuvas em 30 s. "rajadas" grupos de 10 letras em 0,3 s;
// intervalo = segundos entre o começo de uma rajada e o da seguinte.
function chuvasDeVolume(intervalo, quantidade, vida) {
  const lista = [];
  for (let r = 0; r < 30; r++) {
    for (let i = 0; i < 10; i++) {
      lista.push({ id: 'r' + r + '-' + i, x: 300 + 140 * i, y: 300 + (r % 4) * 150, largura: 70,
        t: 0.5 + r * intervalo + i * 0.03, quantidade: quantidade, vida: vida });
    }
  }
  return lista;
}

module.exports = { emissores, chuvasDoTeste, opcoesDoTeste, chuvasDeVolume };
