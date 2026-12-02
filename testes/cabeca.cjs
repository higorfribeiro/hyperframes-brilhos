// Imprime em JSON a posição da ponta de cada rastro do projeto de teste, quadro a quadro
// (30 fps, 8 s), calculada pelo próprio motor (posicaoDaCabeca). Usado por fluidez.py.
const path = require('node:path');
const cfg = require('./config.cjs');
const original = console.log;
console.log = function () {}; // cala o aviso do three.quarks; a saída tem que ser só o JSON
require(path.join(__dirname, '..', 'brilhos', 'hf-brilhos.js'));
console.log = original;
const motor = globalThis.HFBrilhos.criar(cfg.opcoesDoTeste());
const saida = { alto: [], baixo: [] };
for (let q = 0; q < 240; q++) {
  for (const id of ['alto', 'baixo']) {
    const c = motor.posicaoDaCabeca(id, q / 30);
    saida[id].push(c ? [c.x, c.y, c.progresso, c.passada] : null);
  }
}
console.log(JSON.stringify(saida));
