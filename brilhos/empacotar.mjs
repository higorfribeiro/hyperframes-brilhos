// Gera brilhos/hf-brilhos.js: um arquivo único (script clássico) com o motor, o three e o
// three.quarks, a partir de brilhos/fonte e das bibliotecas locais em vendor/.
//
// Uso (na pasta do projeto):   node brilhos/empacotar.mjs
// Precisa de Node 18+ e, na primeira vez, de internet para o npx baixar o esbuild.
//
// Além de empacotar, este script BLINDA o pacote contra não determinismo:
//   Math.random           -> hfSorteio (gerador com semente)
//   performance.now       -> hfRelogio (sempre 0)
//   requestAnimationFrame -> hfSemLaco (não agenda nada)
// e confere no fim que nenhuma dessas chamadas sobrou no arquivo gerado.

import { execSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ESBUILD = 'esbuild@0.28.2';
const VERSOES = 'three 0.187.0 + three.quarks 0.18.0 + quarks.core 0.18.0 (MIT)';

const pastaBrilhos = dirname(fileURLToPath(import.meta.url));
const raiz = join(pastaBrilhos, '..');
const temporaria = join(pastaBrilhos, '.empacotando');
const saida = join(pastaBrilhos, 'hf-brilhos.js');

// 1) Cópia do three.module.js com o laço de animação apontando para o global
//    requestAnimationFrame (que o esbuild troca por hfSemLaco). O vendor fica intacto.
let three = readFileSync(join(raiz, 'vendor', 'three.module.js'), 'utf8');
const alvoLaco = 'context.requestAnimationFrame( onAnimationFrame )';
const quantos = three.split(alvoLaco).length - 1;
if (quantos !== 2) {
  throw new Error('Esperava 2 usos de "' + alvoLaco + '" no three.module.js e achei ' + quantos + '. A versão do three mudou?');
}
three = three.split(alvoLaco).join('requestAnimationFrame( onAnimationFrame )');
if (!three.includes("'./three.core.js'")) {
  throw new Error('Não achei o import de ./three.core.js no three.module.js.');
}
three = three.split("'./three.core.js'").join("'../../vendor/three.core.js'");
rmSync(temporaria, { recursive: true, force: true });
mkdirSync(temporaria, { recursive: true });
writeFileSync(join(temporaria, 'three.module.js'), three);

try {
  // 2) Empacota com o esbuild.
  const comando = [
    'npx --yes ' + ESBUILD,
    'brilhos/fonte/motor.js',
    '--bundle --format=iife --minify --target=es2020 --log-level=warning',
    '--alias:three=./brilhos/.empacotando/three.module.js',
    '--alias:three.quarks=./vendor/three.quarks.esm.js',
    '--alias:quarks.core=./vendor/quarks.core.esm.js',
    '--inject:./brilhos/fonte/blindagem.js',
    '--define:Math.random=hfSorteio',
    '--define:performance.now=hfRelogio',
    '--define:requestAnimationFrame=hfSemLaco',
    '--outfile=brilhos/hf-brilhos.js',
  ].join(' ');
  execSync(comando, { cwd: raiz, stdio: 'inherit' });
} finally {
  rmSync(temporaria, { recursive: true, force: true });
}

// 3) Confere a blindagem (as mesmas expressões que o lint do HyperFrames procura).
let pacote = readFileSync(saida, 'utf8');
const proibidos = [/Math\.random\s*\(/, /Date\.now\s*\(/, /performance\.now\s*\(/, /requestAnimationFrame\s*\(/];
for (const padrao of proibidos) {
  const achado = padrao.exec(pacote);
  if (achado) {
    const trecho = pacote.slice(Math.max(0, achado.index - 60), achado.index + 60);
    throw new Error('Sobrou ' + padrao + ' no pacote: ...' + trecho + '...');
  }
}

// 4) Cabeçalho com as versões.
const cabecalho =
  '/* HFBrilhos 1.1.0 - ' + VERSOES + '. Fonte em brilhos/fonte; gerado por brilhos/empacotar.mjs. ' +
  'Sorteios com semente; sem relogio de parede. */\n';
pacote = cabecalho + pacote;
writeFileSync(saida, pacote);
console.log('OK: brilhos/hf-brilhos.js (' + Math.round(pacote.length / 1024) + ' KB), blindagem conferida.');
