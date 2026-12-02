// Gerador pseudoaleatório com semente (mulberry32).
//
// O three.quarks (e o próprio three) chamam Math.random() por dentro: cor, vida,
// tamanho, ruído, UUIDs... No empacotamento (brilhos/empacotar.mjs) toda referência a
// Math.random dentro do pacote é trocada pela função hfSorteio (fonte/blindagem.js),
// que cai em sortear() aqui embaixo. Ou seja: o código do pacote NÃO TEM COMO chegar
// ao Math.random verdadeiro, e o Math.random da página nunca é alterado.

// Mistura dois inteiros num inteiro de 32 bits bem espalhado (para derivar sementes).
export function misturar(a, b) {
  let h = (a | 0) ^ Math.imul((b | 0) + 0x9e3779b9, 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 16), 0x21f0aaad);
  h = Math.imul(h ^ (h >>> 15), 0x735a2d97);
  return (h ^ (h >>> 15)) >>> 0;
}

// Transforma texto (id do emissor) em inteiro, para entrar na mistura de sementes.
export function textoParaInteiro(texto) {
  let h = 2166136261;
  const s = String(texto);
  for (let i = 0; i < s.length; i++) {
    h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  }
  return h >>> 0;
}

// mulberry32: devolve uma função () => [0, 1) com o método semear(inteiro).
export function criarGerador(sementeInicial) {
  let s = sementeInicial | 0;
  const gerador = function () {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  gerador.semear = function (valor) {
    s = valor | 0;
  };
  return gerador;
}

// Gerador em uso. Fora da simulação (por exemplo os UUIDs que o three cria para
// objetos) vale este gerador padrão de semente fixa: também é determinístico e não
// influencia a imagem.
let atual = criarGerador(0x5eed1e55);

// Sorteio em [0, 1) pelo gerador em uso. É o destino de todo "Math.random" do pacote.
export function sortear() {
  return atual();
}

// Executa fn usando o gerador dado e volta ao anterior no fim, mesmo se fn lançar erro.
export function comAleatorio(gerador, fn) {
  const anterior = atual;
  atual = gerador;
  try {
    return fn();
  } finally {
    atual = anterior;
  }
}
