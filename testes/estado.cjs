// Teste em Node (sem WebGL) do motor de brilhos: rastros + chuvas.
//   1) determinismo do ESTADO: o mesmo instante alcançado por caminhos diferentes;
//   2) custo da simulação (aquecimento do zero) e contagem de partículas;
//   3) chuvas: partículas vivas no pico, custo, distância de queda e fluidez.
//
// Uso:  node testes/estado.cjs            (na pasta do projeto de teste)
//       node testes/estado.cjs caminho/para/hf-brilhos.js

const path = require('node:path');
const { performance } = require('node:perf_hooks');
const cfg = require('./config.cjs');

require(process.argv[2] ? path.resolve(process.argv[2]) : path.join(__dirname, '..', 'brilhos', 'hf-brilhos.js'));
const HF = globalThis.HFBrilhos;
const relogio = () => performance.now();
let falhas = 0;

console.log('HFBrilhos', HF.versao);

// ---------------------------------------------------------------- 1) determinismo
console.log('\n== 1) Determinismo do estado (projeto de teste, 8 s, rastros + chuvas) ==');
const tempos = [0, 0.5, 1.0, 1.9, 2.1, 2.5, 3.0, 4.0, 5.3, 6.9, 7.5];
const achar = (t) => tempos.findIndex((x) => Math.abs(x - t) < 1e-9);
// a) sequencial, quadro a quadro (30 fps)
const a = tempos.map(() => null);
const mA = HF.criar(cfg.opcoesDoTeste());
for (let q = 0; q <= 240; q++) { mA.desenhar(q / 30); const i = achar(q / 30); if (i >= 0) a[i] = mA.assinatura(); }
// b) salto direto, numa instância nova para cada instante
const b = tempos.map((t) => { const m = HF.criar(cfg.opcoesDoTeste()); m.desenhar(t); return m.assinatura(); });
// c) mesma instância, vai e volta (cada volta recria e simula de novo)
const c = tempos.map(() => null);
const mC = HF.criar(cfg.opcoesDoTeste());
[9, 2, 10, 0, 5, 1, 7, 3, 8, 4, 6].forEach((i) => { mC.desenhar(tempos[i]); c[i] = mC.assinatura(); });
// d) como os workers do HyperFrames 0.10: 6 instâncias, cada uma pega 1 quadro a cada 6
const d = tempos.map(() => null);
for (let w = 0; w < 6; w++) {
  const m = HF.criar(cfg.opcoesDoTeste());
  m.desenhar(0);
  for (let q = w; q <= 240; q += 6) { m.desenhar(q / 30); const i = achar(q / 30); if (i >= 0) d[i] = m.assinatura(); }
}
// e) um worker que começa no meio (t = 4,0 s) e avança
const e = tempos.map(() => null);
const mE = HF.criar(cfg.opcoesDoTeste());
for (let q = 120; q <= 240; q++) { mE.desenhar(q / 30); const i = achar(q / 30); if (i >= 0) e[i] = mE.assinatura(); }
tempos.forEach((t, i) => {
  const iguais = a[i] === b[i] && a[i] === c[i] && a[i] === d[i] && (e[i] === null || e[i] === a[i]);
  if (!iguais) falhas++;
  console.log('t=' + t.toFixed(2).padStart(5), 'hash:particulas', a[i].padEnd(14), iguais ? 'igual nos 5 caminhos' : 'DIFERENTE ' + [b[i], c[i], d[i], e[i]].join(' '));
});
const outra = HF.criar(cfg.opcoesDoTeste({ semente: 2027 })); outra.desenhar(2.5);
console.log('controle: semente 2027 em t=2,5 ->', outra.assinatura(), outra.assinatura() !== a[5] ? '(diferente, como esperado)' : '(IGUAL: ERRADO)');
if (outra.assinatura() === a[5]) falhas++;

// Independência entre letras: tirar uma chuva não muda as partículas das outras.
const semUma = cfg.opcoesDoTeste(); semUma.emissores = []; semUma.chuvas = cfg.chuvasDoTeste().filter((x) => x.id !== 'letra-4');
const comTodas = cfg.opcoesDoTeste(); comTodas.emissores = [];
const m1 = HF.criar(comTodas); const m2 = HF.criar(semUma); m1.desenhar(2.8); m2.desenhar(2.8);
const chave = (p) => [p.x.toFixed(6), p.y.toFixed(6), p.tamanho.toFixed(6), p.alfa.toFixed(6)].join('|');
const conjunto = new Set(m1.amostra('chuva-poeira').concat(m1.amostra('chuva-estrela')).map(chave));
const restantes = m2.amostra('chuva-poeira').concat(m2.amostra('chuva-estrela'));
const iguaisSem = restantes.filter((p) => conjunto.has(chave(p))).length;
console.log('independencia: sem a "letra-4" ficam', restantes.length, 'particulas de chuva em t=2,8;', iguaisSem, 'identicas as do filme completo');
if (iguaisSem !== restantes.length) falhas++;

// ---------------------------------------------------------------- 2) custo dos rastros
console.log('\n== 2) Custo da simulação (2 rastros + chuvas do teste esticados para 30 s) ==');
const o30 = cfg.opcoesDoTeste({ relogio }); o30.emissores = cfg.emissores(30);
const m30 = HF.criar(o30);
for (const t of [5, 10, 20, 30]) {
  const r = m30.medirAquecimento(t);
  console.log('aquecimento do zero ate ' + String(t).padStart(2) + ' s: ' + String(r.passos).padStart(4) + ' passos, ' + r.ms.toFixed(0).padStart(5) + ' ms, ' + r.particulas + ' particulas vivas no fim');
}
const mm = HF.criar(o30); let pico = 0, soma = 0, n = 0, picoT = 0, porTipoPico = null;
const ini = performance.now();
for (let q = 0; q <= 900; q++) { mm.desenhar(q / 30); const s = mm.estatisticas(); soma += s.particulas; n++; if (s.particulas > pico) { pico = s.particulas; picoT = q / 30; porTipoPico = s.porTipo; } }
const total = performance.now() - ini;
console.log('30 s quadro a quadro: ' + total.toFixed(0) + ' ms no total (' + (total / 1800).toFixed(2) + ' ms por passo, ' + (total / 900).toFixed(2) + ' ms por quadro)');
console.log('particulas vivas: pico ' + pico + ' em t=' + picoT.toFixed(2) + ' s, media ' + (soma / n).toFixed(0));
console.log('no pico, por tipo:', JSON.stringify(porTipoPico));
const s30 = mm.estatisticas(); console.log('sistemas do three.quarks:', s30.sistemas, '| lotes (chamadas de desenho):', s30.lotes);

// ---------------------------------------------------------------- 3) chuvas
console.log('\n== 3) Chuvas: volume pedido (300 chuvas em 30 s, rajadas de 10 letras em 0,3 s) ==');
function medirChuvas(nome, lista) {
  const m = HF.criar({ semRender: true, semente: 2026, emissores: [], chuvas: lista, relogio });
  let p = 0, pt = 0, total = 0;
  const t0 = performance.now();
  for (let q = 0; q <= 900; q++) { m.desenhar(q / 30); const s = m.estatisticas().particulas; if (s > p) { p = s; pt = q / 30; } total += s; }
  const ms = performance.now() - t0;
  const frio = m.medirAquecimento(30);
  console.log(nome + ': ' + lista.length + ' chuvas, ' + lista.reduce((x, c) => x + c.quantidade, 0) + ' particulas no filme; pico ' + p + ' vivas (t=' + pt.toFixed(2) + ' s), media ' + (total / 901).toFixed(0) + '; 30 s quadro a quadro ' + ms.toFixed(0) + ' ms; aquecimento do zero ate 30 s ' + frio.ms.toFixed(0) + ' ms');
}
medirChuvas('tipico  (rajada a cada 1,0 s, 10 particulas, vida 1,2)', cfg.chuvasDeVolume(1.0, 10, 1.2));
medirChuvas('pesado  (rajada a cada 1,0 s, 14 particulas, vida 1,6)', cfg.chuvasDeVolume(1.0, 14, 1.6));
medirChuvas('extremo (rajadas coladas a cada 0,3 s, 14 particulas, vida 1,6)', cfg.chuvasDeVolume(0.3, 14, 1.6));

// Distância de queda e fluidez das partículas das chuvas do projeto de teste.
console.log('\n== Chuvas do projeto de teste: queda e fluidez (30 fps) ==');
const mq = HF.criar({ semRender: true, semente: 2026, emissores: [], chuvas: cfg.chuvasDoTeste() });
const trilhas = new Map();
for (let q = 55; q <= 140; q++) {
  mq.desenhar(q / 30);
  for (const tipo of ['chuva-poeira', 'chuva-estrela']) {
    for (const p of mq.amostra(tipo)) {
      if (!trilhas.has(p.id)) trilhas.set(p.id, []);
      trilhas.get(p.id).push({ q, x: p.x, y: p.y, idade: p.idade, vida: p.vida });
    }
  }
}
let quedaMin = 1e9, quedaMax = 0, lateralMax = 0, passoMax = 0, aceleracaoMax = 0, nascMin = 1e9, nascMax = 0, vidaMin = 1e9, vidaMax = 0;
for (const pontos of trilhas.values()) {
  const y0 = pontos[0].y, x0 = pontos[0].x;
  const ultimo = pontos[pontos.length - 1];
  quedaMin = Math.min(quedaMin, ultimo.y - y0); quedaMax = Math.max(quedaMax, ultimo.y - y0);
  nascMin = Math.min(nascMin, pontos[0].q / 30 - pontos[0].idade); nascMax = Math.max(nascMax, pontos[0].q / 30 - pontos[0].idade);
  vidaMin = Math.min(vidaMin, pontos[0].vida); vidaMax = Math.max(vidaMax, pontos[0].vida);
  for (let i = 0; i < pontos.length; i++) {
    lateralMax = Math.max(lateralMax, Math.abs(pontos[i].x - x0));
    if (i > 0) passoMax = Math.max(passoMax, Math.hypot(pontos[i].x - pontos[i - 1].x, pontos[i].y - pontos[i - 1].y));
    if (i > 1) aceleracaoMax = Math.max(aceleracaoMax, Math.hypot(pontos[i].x - 2 * pontos[i - 1].x + pontos[i - 2].x, pontos[i].y - 2 * pontos[i - 1].y + pontos[i - 2].y));
  }
}
const esperado = cfg.chuvasDoTeste().reduce((x, c) => x + c.quantidade, 0);
console.log('particulas acompanhadas:', trilhas.size, '(esperado ' + esperado + ')');
console.log('nascimento entre t=' + nascMin.toFixed(3) + ' e t=' + nascMax.toFixed(3) + ' s; vida de ' + vidaMin.toFixed(2) + ' a ' + vidaMax.toFixed(2) + ' s');
console.log('queda total (ate o ultimo quadro vivo): de ' + quedaMin.toFixed(0) + ' a ' + quedaMax.toFixed(0) + ' px; desvio lateral maximo ' + lateralMax.toFixed(1) + ' px');
console.log('maior deslocamento em 1 quadro: ' + passoMax.toFixed(2) + ' px; maior mudanca de deslocamento entre quadros seguidos: ' + aceleracaoMax.toFixed(2) + ' px');
if (trilhas.size !== esperado) falhas++;
if (aceleracaoMax > 3) falhas++;

// Fluidez das partículas do rastro: acompanha cada uma, quadro a quadro.
console.log('\n== Rastros do projeto de teste: fluidez de cada particula (30 fps, t = 0 a 6 s) ==');
const mr = HF.criar({ semRender: true, semente: 2026, emissores: cfg.emissores(8), chuvas: [] });
const ultimas = { poeira: new Map(), bokeh: new Map(), nevoa: new Map(), estrela: new Map() };
const medida = {};
for (const tipo of Object.keys(ultimas)) medida[tipo] = { vistas: 0, passo: 0, mudanca: 0 };
for (let q = 0; q <= 180; q++) {
  mr.desenhar(q / 30);
  for (const tipo of Object.keys(ultimas)) {
    const mapa = ultimas[tipo];
    const m = medida[tipo];
    for (const p of mr.amostra(tipo)) {
      const chaveP = p.sistema + ':' + p.id;
      const ant = mapa.get(chaveP);
      if (!ant) { mapa.set(chaveP, { q, x: p.x, y: p.y, dx: null, dy: null }); m.vistas++; continue; }
      if (ant.q !== q - 1) { falhas++; continue; } // uma partícula não pode sumir e voltar
      const dx = p.x - ant.x, dy = p.y - ant.y;
      m.passo = Math.max(m.passo, Math.hypot(dx, dy));
      if (ant.dx !== null) m.mudanca = Math.max(m.mudanca, Math.hypot(dx - ant.dx, dy - ant.dy));
      ant.q = q; ant.x = p.x; ant.y = p.y; ant.dx = dx; ant.dy = dy;
    }
  }
}
for (const tipo of Object.keys(medida)) {
  const m = medida[tipo];
  console.log(tipo.padEnd(8) + ': ' + String(m.vistas).padStart(6) + ' particulas acompanhadas; maior deslocamento em 1 quadro ' + m.passo.toFixed(2) + ' px; maior mudanca de deslocamento entre quadros seguidos ' + m.mudanca.toFixed(2) + ' px');
  if (m.mudanca > 3) falhas++;
}

console.log('\nRESULTADO:', falhas === 0 ? 'TUDO OK' : falhas + ' FALHA(S)');
process.exit(falhas === 0 ? 0 : 1);
