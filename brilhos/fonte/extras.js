// Peças próprias encaixadas nas interfaces do three.quarks:
//   - FormaCaminho: "emitter shape" que nasce partículas ao longo do caminho curvo;
//   - FormaChuva: "emitter shape" das chuvas (brilhos que caem de cada letra);
//   - QuedaComBalanco: "behavior" das chuvas (gravidade leve e balanço lateral);
//   - VidaDoBrilho: "behavior" que faz cintilar e aplica o apagar do emissor;
//   - ValorPotencia: gerador de valor com mais sorteios perto do mínimo.
//
// Todas sorteiam com sortear() (aleatorio.js), o gerador com semente da simulação.

import { sortear, misturar } from './aleatorio.js';

const DUAS_PI = Math.PI * 2;

export const FONTE_PASSADA = 1;
export const FONTE_AMBIENTE = 2;

// Normal padrão (Box-Muller) a partir de dois sorteios.
function gauss() {
  const a = 1 - sortear();
  const b = sortear();
  return Math.sqrt(-2 * Math.log(a)) * Math.cos(DUAS_PI * b);
}

// Gerador de valor: a + (b - a) * sorteio^expoente. Com expoente > 1 a maioria fica
// perto de "a" e poucos chegam perto de "b" (muita poeira fina, poucas partículas grandes).
export class ValorPotencia {
  constructor(a, b, expoente) {
    this.a = a;
    this.b = b;
    this.expoente = expoente;
    this.indexCount = -1;
    this.type = 'value';
  }
  startGen(memory) {
    this.indexCount = memory.length;
    memory.push(Math.pow(sortear(), this.expoente));
  }
  genValue(memory) {
    if (this.indexCount === -1) this.startGen(memory);
    return this.a + (this.b - this.a) * memory[this.indexCount];
  }
  toJSON() {
    return { type: 'ValorPotencia', a: this.a, b: this.b, expoente: this.expoente };
  }
  clone() {
    return new ValorPotencia(this.a, this.b, this.expoente);
  }
}

// Forma de emissão: sorteia uma das fontes ativas do emissor neste passo e nasce a
// partícula no trecho correspondente do caminho.
//   - fonte "passada": o trecho que a cabeça do brilho percorreu neste passo (assim o
//     rastro sai contínuo, sem formar contas a cada passo);
//   - fonte "ambiente": qualquer ponto do caminho já percorrido (mantém o rastro vivo).
export class FormaCaminho {
  constructor(emissor, cfg) {
    this.type = 'hf_caminho';
    this.emissor = emissor;
    this.cfg = cfg;
    this.contagens = []; // partículas esperadas por fonte neste passo
    this.total = 0;
    this.proximoId = 0; // numera as partículas (só para os testes acompanharem cada uma)
    this._p = { x: 0, y: 0, tx: 1, ty: 0 };
  }
  update() {}
  initialize(p) {
    const e = this.emissor;
    const cfg = this.cfg;
    const fontes = e.fontes;
    p.hfId = this.proximoId++;
    let fonte = null;
    if (this.total > 0) {
      let r = sortear() * this.total;
      for (let i = 0; i < fontes.length; i++) {
        if (this.contagens[i] <= 0) continue;
        fonte = fontes[i];
        r -= this.contagens[i];
        if (r <= 0) break;
      }
    }
    if (!fonte) {
      // Sobra de arredondamento depois que a emissão parou: nasce já sem vida.
      p.life = 1e-6;
      p.position.set(0, 0, 0);
      p.velocity.set(0, 0, 0);
      return;
    }
    const passada = fonte.tipo === FONTE_PASSADA;
    let u;
    if (cfg.naCabeca) u = fonte.uB;
    else if (passada) u = fonte.uA + (fonte.uB - fonte.uA) * sortear();
    else u = fonte.uB * sortear();
    const c = e.caminho.avaliar(u, this._p);
    // Normal ao caminho (perpendicular à tangente).
    const nx = -c.ty;
    const ny = c.tx;
    let lateral = 0;
    let longo = 0;
    if (cfg.naCabeca) {
      // O tamanho acompanha o envelope da cabeça (entra crescendo, chega sumindo).
      p.startSize.multiplyScalar(fonte.cabeca);
    } else {
      // Duas "fitas" que se cruzam em onda ao longo do caminho, como o redemoinho da arte.
      const fita = sortear() < 0.5 ? 0 : Math.PI;
      const onda =
        Math.sin(DUAS_PI * cfg.ondasPorMil * ((u * e.caminho.comprimento) / 1000) + fonte.fase + fita) *
        e.largura *
        cfg.onda;
      const solta = sortear() < cfg.fracaoSolta;
      lateral = onda + gauss() * e.largura * (solta ? cfg.dispersaoSolta : cfg.dispersao);
      longo = gauss() * cfg.longo * e.escala;
    }
    p.position.set(c.x + nx * lateral + c.tx * longo, c.y + ny * lateral + c.ty * longo, 0);
    // Velocidade: direção sorteada + um pouco do embalo da cabeça (só nas passadas).
    const angulo = sortear() * DUAS_PI;
    const arrasto = passada ? fonte.velocidade * cfg.arrasto * sortear() : 0;
    p.velocity.set(
      Math.cos(angulo) * p.startSpeed + c.tx * arrasto,
      Math.sin(angulo) * p.startSpeed + c.ty * arrasto,
      0,
    );
  }
  toJSON() {
    return { type: this.type };
  }
  clone() {
    return new FormaCaminho(this.emissor, this.cfg);
  }
}

// Comportamento: cintilar por partícula (fase e frequência sorteadas no nascimento)
// e apagar geral do emissor perto do "fim". Deve vir depois de ColorOverLife e
// SizeOverLife, porque multiplica o que eles calcularam no passo.
export class VidaDoBrilho {
  constructor(emissor, cfg) {
    this.type = 'hf_vida';
    this.emissor = emissor;
    this.cfg = cfg;
  }
  initialize(p) {
    p.hfFase = sortear() * DUAS_PI;
    p.hfFrequencia = (this.cfg.freqMin + (this.cfg.freqMax - this.cfg.freqMin) * sortear()) * DUAS_PI;
  }
  update(p) {
    const cfg = this.cfg;
    const s = 0.5 + 0.5 * Math.sin(p.hfFase + p.hfFrequencia * p.age);
    // s*s deixa os picos mais curtos que os vales: lembra um lampejo.
    const brilho = 1 - cfg.profundidade + cfg.profundidade * s * s;
    p.color.w *= brilho * this.emissor.envelope;
    if (cfg.pulsoTamanho > 0) {
      p.size.multiplyScalar(1 - cfg.pulsoTamanho * (1 - s));
    }
  }
  frameUpdate() {}
  reset() {}
  toJSON() {
    return { type: this.type };
  }
  clone() {
    return new VidaDoBrilho(this.emissor, this.cfg);
  }
}

// Forma de emissão das chuvas. O sistema tem uma rajada (emissionBursts) de 1 partícula
// para cada partícula de cada chuva; o índice da rajada em curso diz qual é. Tudo da
// partícula (vida, tamanho, cor, posição, queda, balanço) é decidido aqui, a partir de
// uma semente própria (chuva + número da partícula). Assim acrescentar, tirar ou mexer
// numa letra não altera as partículas das outras letras.
export class FormaChuva {
  constructor(nascimentos, tipo, gerador) {
    this.type = 'hf_chuva';
    this.nascimentos = nascimentos;
    this.tipo = tipo;
    this.gerador = gerador;
  }
  update() {}
  initialize(p, estado) {
    const n = this.nascimentos[estado.burstIndex];
    if (!n) {
      p.life = 1e-6;
      p.position.set(0, 0, 0);
      p.velocity.set(0, 0, 0);
      return;
    }
    const c = n.chuva;
    const tipo = this.tipo;
    const s = c.escala;
    this.gerador.semear(misturar(c.semente, n.chave));
    p.hfId = n.id;
    // Vida: de 80% a 100% da "vida" pedida, para não apagarem todas juntas.
    p.life = c.vida * (0.8 + 0.2 * sortear());
    const tamanho =
      (tipo.tamanho[0] + (tipo.tamanho[1] - tipo.tamanho[0]) * Math.pow(sortear(), tipo.tamanho[2])) * s;
    p.startSize.set(tamanho, tamanho, tamanho);
    const k = sortear();
    const a = tipo.corA;
    const b = tipo.corB;
    p.startColor.set(
      a[0] + (b[0] - a[0]) * k,
      a[1] + (b[1] - a[1]) * k,
      a[2] + (b[2] - a[2]) * k,
      (a[3] + (b[3] - a[3]) * k) * c.intensidade,
    );
    p.color.copy(p.startColor);
    if (tipo.rotacao) p.rotation = (sortear() * 2 - 1) * tipo.rotacao;
    // Nasce na faixa da letra (largura) e bem rente ao pé dela. No mundo do Three o Y sobe.
    p.position.set(c.x + (sortear() - 0.5) * c.largura, -(c.y + (sortear() - 0.5) * 6 * s), 0);
    // Queda: sai devagar e acelera com gravidade leve (cerca de 170 px/s²). A distância
    // total até o fim da vida é mantida entre quedaMin e quedaMax (120 a 280 px por
    // padrão), ajustando a gravidade da partícula quando a conta natural sairia disso.
    const vida = p.life;
    // (as faixas são largas de propósito: umas descem na frente, outras ficam para trás)
    let descida = s * (20 + 75 * sortear()); // velocidade inicial para baixo, px/s
    const gravidade = 170 * s * (0.6 + 0.8 * sortear());
    let queda = descida * vida + 0.5 * gravidade * vida * vida;
    const minima = c.quedaMin * s;
    const maxima = c.quedaMax * s;
    if (queda < minima) queda = minima;
    else if (queda > maxima) queda = maxima;
    if (descida * vida > 0.85 * queda) descida = (0.85 * queda) / vida; // nunca desacelera
    p.velocity.set((sortear() * 2 - 1) * 9 * s, -descida, 0);
    p.hfGravidade = (2 * (queda - descida * vida)) / (vida * vida);
    // Balanço lateral: senoide com amplitude, ritmo e fase próprios.
    p.hfBalancoAmplitude = (5 + 9 * sortear()) * s;
    p.hfBalancoRitmo = DUAS_PI * (0.6 + 0.8 * sortear());
    p.hfBalancoFase = DUAS_PI * sortear();
    p.hfBalancoAnterior = 0;
  }
  toJSON() {
    return { type: this.type };
  }
  clone() {
    return new FormaChuva(this.nascimentos, this.tipo, this.gerador);
  }
}

// Comportamento das chuvas: gravidade leve (própria de cada partícula) e balanço lateral.
// O balanço entra como deslocamento (tira o do passo anterior, põe o novo), começa em
// zero no nascimento e por isso não dá salto.
export class QuedaComBalanco {
  constructor() {
    this.type = 'hf_queda';
  }
  initialize() {}
  update(p, delta) {
    p.velocity.y -= p.hfGravidade * delta;
    const novo =
      p.hfBalancoAmplitude *
      (Math.sin(p.hfBalancoFase + p.hfBalancoRitmo * (p.age + delta)) - Math.sin(p.hfBalancoFase));
    p.position.x += novo - p.hfBalancoAnterior;
    p.hfBalancoAnterior = novo;
  }
  frameUpdate() {}
  reset() {}
  toJSON() {
    return { type: this.type };
  }
  clone() {
    return new QuedaComBalanco();
  }
}
