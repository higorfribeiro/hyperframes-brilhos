// Caminho curvo: recebe pontos em pixels do quadro (origem no canto superior esquerdo),
// suaviza com Catmull-Rom e guarda uma tabela por comprimento de arco.
// Assim "u" de 0 a 1 anda a mesma distância em qualquer trecho da curva.

import { CatmullRomCurve3, Vector3 } from 'three';

export function criarCaminho(pontos, amostras) {
  if (!Array.isArray(pontos) || pontos.length < 2) {
    throw new Error('HFBrilhos: "caminho" precisa de pelo menos 2 pontos [x, y].');
  }
  const n = amostras || 480;
  // No mundo do Three o eixo Y sobe; no quadro ele desce. Por isso o sinal trocado.
  const vetores = pontos.map(function (p) {
    return new Vector3(Number(p[0]), -Number(p[1]), 0);
  });
  const curva = new CatmullRomCurve3(vetores, false, 'centripetal');
  curva.arcLengthDivisions = Math.max(400, pontos.length * 80);
  const espacados = curva.getSpacedPoints(n);
  const xs = new Float64Array(n + 1);
  const ys = new Float64Array(n + 1);
  for (let i = 0; i <= n; i++) {
    xs[i] = espacados[i].x;
    ys[i] = espacados[i].y;
  }
  let comprimento = 0;
  for (let i = 0; i < n; i++) {
    comprimento += Math.hypot(xs[i + 1] - xs[i], ys[i + 1] - ys[i]);
  }

  // Preenche saida = { x, y, tx, ty } (posição e tangente unitária) para u em [0, 1].
  function avaliar(u, saida) {
    const f = (u <= 0 ? 0 : u >= 1 ? 1 : u) * n;
    let i = Math.floor(f);
    if (i >= n) i = n - 1;
    const k = f - i;
    saida.x = xs[i] + (xs[i + 1] - xs[i]) * k;
    saida.y = ys[i] + (ys[i + 1] - ys[i]) * k;
    // Tangente por diferença central, para não mudar aos saltos de um trecho ao outro.
    const a = i > 0 ? i - 1 : 0;
    const b = i + 2 <= n ? i + 2 : n;
    let tx = xs[b] - xs[a];
    let ty = ys[b] - ys[a];
    const m = Math.hypot(tx, ty) || 1;
    saida.tx = tx / m;
    saida.ty = ty / m;
    return saida;
  }

  return { comprimento: comprimento, avaliar: avaliar };
}
