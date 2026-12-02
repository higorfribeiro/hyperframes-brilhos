// Blindagem do pacote contra fontes de não determinismo.
//
// Este arquivo é injetado pelo esbuild em todos os módulos (ver brilhos/empacotar.mjs):
//   Math.random            -> hfSorteio   (gerador com semente; ver aleatorio.js)
//   performance.now        -> hfRelogio   (sempre 0: dentro do pacote não existe relógio)
//   requestAnimationFrame  -> hfSemLaco   (nunca agenda nada: o quadro vem do hf-seek)
//
// O three traz relógio (Clock/Timer) e laço de animação (setAnimationLoop) que o motor
// não usa. Com a troca, mesmo que alguém os chamasse, eles não leriam o tempo real.

import { sortear } from './aleatorio.js';

export function hfSorteio() {
  return sortear();
}

export function hfRelogio() {
  return 0;
}

export function hfSemLaco() {
  return 0;
}
