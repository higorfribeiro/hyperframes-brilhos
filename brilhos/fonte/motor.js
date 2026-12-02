// HFBrilhos — motor de brilhos dourados (Three.js + three.quarks) para HyperFrames.
//
// Uso:
//   var motor = HFBrilhos.criar({ canvas, largura: 1920, altura: 1080, semente: 7,
//                                 emissores: [...], chuvas: [...] });
//   motor.desenhar(t);   // desenha o quadro do instante t (segundos)
//
// Dois efeitos no mesmo motor:
//   - emissores: brilho que percorre um caminho curvo e deixa um rastro que fica vivo;
//   - chuvas:    brilhos delicados que se soltam de um ponto (o pé de uma letra) e caem.
//
// OPÇÕES de criar() (entre parênteses, o valor padrão):
//   canvas            <canvas> onde desenhar. Fundo preto opaco e partículas aditivas:
//                     ponha por cima do HTML com mix-blend-mode: screen.
//   largura, altura   tamanho do quadro em pixels (1920 x 1080). pixelRatio é sempre 1.
//   semente           número ou texto; muda o desenho inteiro (1).
//   fps               quadros por segundo do render (30). Passe o mesmo valor do render
//                     se não for 30 nem 60 (ex.: 30000 / 1001).
//   passosPorQuadro   passos de simulação por quadro (2).
//   ouvirSeek         true: o motor escuta o evento "hf-seek" do HyperFrames e já
//                     desenha o primeiro quadro; false: chame desenhar(t) você mesmo (true).
//   emissores: [ {
//     id                nome do emissor (entra na semente: troque e o desenho muda).
//     caminho           [[x, y], ...] em pixels do quadro, origem no canto superior
//                       esquerdo; no mínimo 2 pontos; é suavizado (Catmull-Rom).
//     inicio            segundo em que a primeira passada começa (0).
//     duracaoPercurso   segundos que a ponta leva para percorrer o caminho (1,4).
//     repetirACada      segundos entre o começo de uma passada e o da seguinte; 0 = só uma (0).
//     fim               segundo em que o emissor já está apagado (sem fim).
//     intensidade       0 a 1: quantidade de partículas (1).
//     escala            multiplica tamanhos e largura do rastro (1).
//     largura           meia largura do rastro em pixels, antes da escala (42).
//     desvanecer        segundos do apagar antes do "fim" (0,8).
//     intensidadeRepeticao  força das passadas depois da primeira (0,7).
//     mistura           { poeira, bokeh, estrelas, nevoa }: dose de cada tipo (1 cada).
//   } ]
//   chuvas: [ {
//     id                nome da chuva (entra na semente; dê um por letra).
//     x, y              ponto de onde os brilhos se soltam, em pixels do quadro (pé da letra).
//     largura           faixa horizontal, em pixels, onde as partículas nascem (40).
//     t                 segundo em que a letra pousa: as partículas nascem a partir daí.
//     quantidade        número exato de partículas da chuva (10).
//     vida              duração máxima em segundos; cada partícula vive de 80% a 100% (1,2).
//     intensidade       0 a 1: brilho das partículas (1).
//     escala            multiplica tamanhos, queda e balanço (1).
//     espalhar          segundos pelos quais o nascimento se distribui (0,15).
//     quedaMin, quedaMax  queda total em pixels até o fim da vida (120 e 280).
//     fracaoEstrelas    parte das partículas que são estrelinhas; o resto é poeira (0,3).
//   } ]
//
// O QUE criar() DEVOLVE:
//   desenhar(t)              desenha o quadro do instante t.
//   posicaoDaCabeca(id, t)   { x, y, progresso, passada } da ponta do rastro, ou null.
//   estatisticas()           contagem de partículas, passos simulados, reconstruções.
//   assinatura()             resumo (hash) do estado, para testes de determinismo.
//   medirAquecimento(t)      custo de simular do zero até t (precisa de opcoes.relogio).
//   amostra(tipo)            partículas vivas de um tipo, para testes.
//   destruir()               solta o contexto WebGL e os ouvintes.
//
// DETERMINISMO (o ponto crítico):
//   - A simulação anda em passos fixos (por padrão 2 passos por quadro a 30 fps = 1/60 s).
//   - O instante pedido vira um número inteiro de passos. O estado depois de N passos é
//     sempre o mesmo, porque:
//       * todo sorteio do three.quarks sai de um mulberry32 que é semeado de novo antes
//         de cada sistema, em cada passo, com (semente, emissor, tipo, número do passo).
//         No pacote final nenhuma chamada chega ao Math.random verdadeiro (blindagem.js);
//       * nada lê relógio de parede nem requestAnimationFrame;
//       * as texturas são calculadas por fórmula, de forma síncrona.
//   - Se o instante pedido for anterior ao já simulado, tudo é recriado do zero e
//     simulado de novo até lá. Um worker que começa no meio do filme faz esse
//     aquecimento uma vez e depois só avança.

import * as THREE from 'three';
import {
  BatchedRenderer,
  ParticleSystem,
  RenderMode,
  ConstantValue,
  IntervalValue,
  ColorRange,
  ConstantColor,
  Gradient,
  ColorOverLife,
  SizeOverLife,
  PiecewiseBezier,
  Bezier,
  LimitSpeedOverLife,
  ApplyForce,
  Noise,
  Vector3 as VetorQ3,
  Vector4 as VetorQ4,
} from 'three.quarks';
import { criarGerador, comAleatorio, misturar, textoParaInteiro } from './aleatorio.js';
import { criarCaminho } from './caminho.js';
import { criarTexturas } from './texturas.js';
import {
  FormaCaminho,
  FormaChuva,
  QuedaComBalanco,
  VidaDoBrilho,
  ValorPotencia,
  FONTE_PASSADA,
  FONTE_AMBIENTE,
} from './extras.js';

const VERSAO = '1.1.0';

// O comportamento Noise do three.quarks guarda 100 tabelas de ruído numa lista global,
// criada no primeiro "new Noise" com sorteios. Criamos essa lista aqui, uma única
// vez e com semente fixa, para as tabelas serem iguais em toda página e todo worker.
comAleatorio(criarGerador(0x0b1c0), function () {
  return new Noise(new ConstantValue(1), new ConstantValue(1));
});

// ---------------------------------------------------------------------------
// Tipos de partícula. Tamanhos e velocidades em pixels do quadro (com escala 1).
//   densidade: partículas por 1000 px percorridos pela cabeça numa passada
//   ambiente:  partículas por segundo a cada 1000 px de rastro já aceso
// ---------------------------------------------------------------------------
const TIPOS = [
  {
    nome: 'poeira',
    grupo: 'poeira',
    textura: 'poeira',
    tamanho: [2.6, 9, 2.6],
    vida: [1.8, 5.2],
    velocidade: [3, 42],
    corA: [1, 1, 1, 1],
    corB: [1, 0.8, 0.5, 0.65],
    alfaVida: [[0, 0], [1, 0.05], [1, 0.6], [0, 1]],
    limiteVelocidade: 5,
    amortecimento: 0.1,
    queda: 5,
    ruido: { frequencia: 0.3, forca: 9 },
    cintilar: { freqMin: 0.5, freqMax: 2.4, profundidade: 0.7, pulsoTamanho: 0 },
    forma: { onda: 1, ondasPorMil: 1.25, dispersao: 0.42, dispersaoSolta: 1.7, fracaoSolta: 0.28, longo: 5, arrasto: 0.16 },
    densidade: 1500,
    ambiente: 150,
  },
  {
    // Bolinhas de luz suaves (bokeh).
    nome: 'bokeh',
    grupo: 'bokeh',
    textura: 'bokeh',
    tamanho: [14, 68, 1.7],
    vida: [2.4, 5.5],
    velocidade: [2, 12],
    corA: [1, 0.96, 0.82, 0.6],
    corB: [1, 0.82, 0.5, 0.26],
    alfaVida: [[0, 0], [1, 0.2], [1, 0.55], [0, 1]],
    tamanhoVida: [[0.7, 0.85, 1.0, 1.12]],
    limiteVelocidade: 3,
    amortecimento: 0.1,
    ruido: { frequencia: 0.14, forca: 14 },
    cintilar: { freqMin: 0.2, freqMax: 0.7, profundidade: 0.35, pulsoTamanho: 0 },
    forma: { onda: 0.8, ondasPorMil: 1.25, dispersao: 0.7, dispersaoSolta: 1.8, fracaoSolta: 0.3, longo: 10, arrasto: 0.05 },
    densidade: 30,
    ambiente: 6,
  },
  {
    // Clarões difusos que dão o fundo de luz do rastro.
    nome: 'nevoa',
    grupo: 'nevoa',
    textura: 'brilho',
    tamanho: [90, 250, 1.3],
    vida: [1.6, 3.8],
    velocidade: [0, 6],
    corA: [1, 0.86, 0.6, 0.22],
    corB: [1, 0.7, 0.4, 0.1],
    alfaVida: [[0, 0], [1, 0.25], [1, 0.5], [0, 1]],
    tamanhoVida: [[0.8, 0.95, 1.05, 1.15]],
    cintilar: { freqMin: 0.15, freqMax: 0.5, profundidade: 0.3, pulsoTamanho: 0 },
    forma: { onda: 0.5, ondasPorMil: 1.25, dispersao: 0.5, dispersaoSolta: 1.2, fracaoSolta: 0.2, longo: 20, arrasto: 0.03 },
    densidade: 10,
    ambiente: 2,
  },
  {
    nome: 'estrela',
    grupo: 'estrelas',
    textura: 'estrela',
    tamanho: [28, 140, 2.4],
    vida: [0.7, 2.4],
    velocidade: [0, 8],
    rotacao: [-0.05, 0.05],
    corA: [1, 1, 1, 1],
    corB: [1, 0.9, 0.7, 0.85],
    alfaVida: [[0, 0], [1, 0.2], [1, 0.6], [0, 1]],
    tamanhoVida: [[0.2, 0.75, 1, 1], [1, 1, 0.75, 0.2]],
    cintilar: { freqMin: 1.2, freqMax: 3.4, profundidade: 0.55, pulsoTamanho: 0.3 },
    forma: { onda: 0.9, ondasPorMil: 1.25, dispersao: 0.6, dispersaoSolta: 1.6, fracaoSolta: 0.2, longo: 8, arrasto: 0.02 },
    densidade: 32,
    ambiente: 12,
  },
  {
    // Clarão que acompanha a ponta do rastro e deixa uma cauda curta de cometa.
    nome: 'cabeca-brilho',
    textura: 'brilho',
    tamanho: [150, 200, 1],
    vida: [0.1, 0.24],
    velocidade: [0, 0],
    corA: [1, 0.92, 0.7, 0.26],
    corB: [1, 0.84, 0.55, 0.2],
    alfaVida: [[1, 0], [0, 1]],
    cintilar: { freqMin: 0, freqMax: 0, profundidade: 0, pulsoTamanho: 0 },
    forma: { naCabeca: true, arrasto: 0 },
    cabecaPorSegundo: 60,
  },
  {
    // Estrela da ponta: nasce uma por passo e vive só esse passo, então em cada quadro
    // existe exatamente uma, na posição exata da cabeça (movimento contínuo, sem contas).
    nome: 'cabeca-estrela',
    textura: 'estrela',
    tamanho: [250, 250, 1],
    vidaEmPassos: 1.5,
    velocidade: [0, 0],
    corA: [1, 1, 1, 0.95],
    corB: [1, 1, 1, 0.95],
    alfaVida: [[1, 0], [1, 1]],
    cintilar: { freqMin: 0, freqMax: 0, profundidade: 0, pulsoTamanho: 0 },
    forma: { naCabeca: true, arrasto: 0 },
    cabecaPorPasso: 1,
  },
];

// ---------------------------------------------------------------------------
// Tipos de partícula das chuvas (brilhos que caem de cada letra). Mesmas texturas e
// cores do rastro, em tamanho menor. Tamanhos em pixels (com escala 1).
// ---------------------------------------------------------------------------
const TIPOS_CHUVA = [
  {
    nome: 'chuva-poeira',
    textura: 'poeira',
    tamanho: [3.5, 10, 1.5],
    corA: [1, 1, 1, 1],
    corB: [1, 0.85, 0.55, 0.85],
    alfaVida: [[0, 0], [1, 0.06], [1, 0.55], [0, 1]],
    cintilar: { freqMin: 1.2, freqMax: 3.2, profundidade: 0.45, pulsoTamanho: 0 },
  },
  {
    nome: 'chuva-estrela',
    textura: 'estrela',
    tamanho: [28, 70, 1.4],
    rotacao: 0.05,
    corA: [1, 1, 1, 1],
    corB: [1, 0.92, 0.72, 0.9],
    alfaVida: [[0, 0], [1, 0.1], [1, 0.55], [0, 1]],
    tamanhoVida: [[0.3, 0.9, 1, 1], [1, 1, 0.75, 0.3]],
    cintilar: { freqMin: 1.4, freqMax: 3.4, profundidade: 0.4, pulsoTamanho: 0.25 },
  },
];

// As chuvas não têm "fim" com apagar geral: cada partícula some sozinha.
const SEM_ENVELOPE = { envelope: 1 };

function limitar01(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function suave01(v) {
  const t = limitar01(v);
  return t * t * (3 - 2 * t);
}

// Avanço da cabeça ao longo do caminho: quase linear, com leve arranque e freada.
function facilitar(x) {
  const t = limitar01(x);
  return t + 0.6 * (t * t * (3 - 2 * t) - t);
}

function numero(valor, padrao) {
  const n = Number(valor);
  return Number.isFinite(n) ? n : padrao;
}

function criar(opcoes) {
  opcoes = opcoes || {};
  const largura = numero(opcoes.largura, 1920);
  const altura = numero(opcoes.altura, 1080);
  const fps = numero(opcoes.fps, 30);
  const passosPorQuadro = Math.max(1, Math.round(numero(opcoes.passosPorQuadro, 2)));
  const passosPorSegundo = fps * passosPorQuadro;
  const dt = 1 / passosPorSegundo;
  const semente =
    typeof opcoes.semente === 'string' ? textoParaInteiro(opcoes.semente) : numero(opcoes.semente, 1) >>> 0;
  const semRender = opcoes.semRender === true;
  // Relógio opcional, só para medir desempenho nas estatísticas (ex.: () => performance.now()
  // passado pela página de teste). O motor não tem relógio próprio e nunca usa este valor
  // na simulação nem no desenho.
  const agora = typeof opcoes.relogio === 'function' ? opcoes.relogio : function () { return 0; };

  // ----- Three.js: cena, câmera em pixels e renderizador -----
  const cena = new THREE.Scene();
  // Câmera ortográfica em pixels: x de 0 a largura, y de 0 (topo) a -altura (base).
  const camera = new THREE.OrthographicCamera(0, largura, 0, -altura, -100, 100);
  let renderizador = null;
  let canvas = opcoes.canvas || null;
  if (!semRender) {
    if (!canvas) {
      canvas = document.createElement('canvas');
    }
    renderizador = new THREE.WebGLRenderer({
      canvas: canvas,
      alpha: false, // fundo preto opaco: o canvas vai por cima do HTML em "screen"
      antialias: false,
      depth: false,
      stencil: false,
      preserveDrawingBuffer: true, // o quadro continua no canvas até a captura
      powerPreference: 'high-performance',
    });
    renderizador.setPixelRatio(1);
    renderizador.setSize(largura, altura, false);
    renderizador.setClearColor(0x000000, 1);
    renderizador.outputColorSpace = THREE.LinearSRGBColorSpace; // sem conversão de cor
    renderizador.toneMapping = THREE.NoToneMapping;
  }

  const texturas = criarTexturas();
  const materiais = {};
  Object.keys(texturas).forEach(function (nome) {
    materiais[nome] = new THREE.MeshBasicMaterial({
      map: texturas[nome],
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthTest: false,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
  });

  // ----- Emissores (dados que não mudam durante o filme) -----
  const emissores = (opcoes.emissores || []).map(function (bruto, indice) {
    const escala = numero(bruto.escala, 1);
    const id = bruto.id !== undefined ? String(bruto.id) : 'emissor-' + indice;
    const sementeEmissor = misturar(semente, textoParaInteiro(id));
    const fim = bruto.fim === undefined || bruto.fim === null ? Infinity : numero(bruto.fim, Infinity);
    return {
      id: id,
      caminho: criarCaminho(bruto.caminho),
      inicio: numero(bruto.inicio, 0),
      duracao: Math.max(dt, numero(bruto.duracaoPercurso, 1.4)),
      repetir: Math.max(0, numero(bruto.repetirACada, 0)),
      fim: fim,
      intensidade: limitar01(numero(bruto.intensidade, 1)),
      escala: escala,
      largura: numero(bruto.largura, 42) * escala,
      desvanecer: Math.max(dt, numero(bruto.desvanecer, 0.8)),
      forcaRepeticao: numero(bruto.intensidadeRepeticao, 0.7),
      // Dosagem por tipo (1 = padrão): { poeira, bokeh, estrelas, nevoa }.
      mistura: {
        poeira: Math.max(0, numero(bruto.mistura && bruto.mistura.poeira, 1)),
        bokeh: Math.max(0, numero(bruto.mistura && bruto.mistura.bokeh, 1)),
        estrelas: Math.max(0, numero(bruto.mistura && bruto.mistura.estrelas, 1)),
        nevoa: Math.max(0, numero(bruto.mistura && bruto.mistura.nevoa, 1)),
      },
      semente: sementeEmissor,
      fase: (sementeEmissor / 4294967296) * Math.PI * 2,
      // estado do passo atual (preenchido em prepararPasso)
      fontes: [],
      envelope: 1,
      sistemas: [],
    };
  });

  // ----- Chuvas (dados que não mudam durante o filme) -----
  const chuvas = (opcoes.chuvas || []).map(function (bruto, indice) {
    const id = bruto.id !== undefined ? String(bruto.id) : 'chuva-' + indice;
    const quantidade = Math.max(0, Math.round(numero(bruto.quantidade, 10)));
    // Parte das partículas são estrelinhas (pelo menos uma, se houver 4 ou mais partículas).
    const fracao = limitar01(numero(bruto.fracaoEstrelas, 0.3));
    let estrelas = Math.round(quantidade * fracao);
    if (fracao > 0 && quantidade >= 4 && estrelas < 1) estrelas = 1;
    if (estrelas > quantidade) estrelas = quantidade;
    return {
      id: id,
      x: numero(bruto.x, 0),
      y: numero(bruto.y, 0),
      largura: Math.max(0, numero(bruto.largura, 40)),
      t: Math.max(0, numero(bruto.t, 0)),
      quantidade: quantidade,
      estrelas: estrelas,
      vida: Math.max(2 * dt, numero(bruto.vida, 1.2)),
      intensidade: limitar01(numero(bruto.intensidade, 1)),
      escala: numero(bruto.escala, 1),
      espalhar: Math.max(0, numero(bruto.espalhar, 0.15)),
      quedaMin: numero(bruto.quedaMin, 120),
      quedaMax: numero(bruto.quedaMax, 280),
      semente: misturar(semente ^ 0x0c4a5a, textoParaInteiro(id)),
    };
  });

  // Lista de nascimentos de um tipo de partícula de chuva, em ordem de passo. O instante
  // de cada partícula é o "t" da chuva mais um atraso fixo (0 a "espalhar" segundos)
  // que sai da semente: o nascimento se espalha e não parece um estalo.
  function montarNascimentos(indiceTipo) {
    const lista = [];
    for (let i = 0; i < chuvas.length; i++) {
      const c = chuvas[i];
      const n = indiceTipo === 1 ? c.estrelas : c.quantidade - c.estrelas;
      for (let j = 0; j < n; j++) {
        const chave = j + indiceTipo * 1000;
        const atraso = c.espalhar * (misturar(c.semente, chave + 5000) / 4294967296);
        lista.push({
          chuva: c,
          chave: chave,
          passo: passoDoInstante(c.t + atraso),
          id: i * 2000 + chave,
          ordem: lista.length,
        });
      }
    }
    lista.sort(function (a, b) {
      return a.passo - b.passo || a.ordem - b.ordem;
    });
    return lista;
  }
  const nascimentosChuva = TIPOS_CHUVA.map(function (tipo, indiceTipo) {
    return montarNascimentos(indiceTipo);
  });

  // ----- Estado da simulação -----
  const gerador = criarGerador(semente);
  let lotes = null; // BatchedRenderer do three.quarks
  // Um plano (quadrado 1x1) próprio para cada textura/lote. Sem isto todos os lotes
  // usariam o mesmo plano padrão do three.quarks, e quando um lote cresce (passa de
  // 1000 partículas) ele descarta a geometria antiga e apaga da GPU os buffers desse
  // plano compartilhado: o lote que estivesse ativo na GPU parava de desenhar
  // (aviso "no buffer is bound to enabled attribute"; as estrelas sumiam).
  let planos = {};
  let sistemas = []; // todos os ParticleSystem, em ordem fixa
  let passo = 0; // quantos passos já foram simulados
  let lotesDesatualizados = true;
  let destruido = false;
  const medidas = { reconstrucoes: 0, passosSimulados: 0, ultimaSimulacaoMs: 0, ultimosPassos: 0 };

  function criarSistema(emissor, tipo, indiceTipo) {
    const s = emissor.escala;
    const comportamentos = [];
    comportamentos.push(
      new ColorOverLife(new Gradient([[new VetorQ3(1, 1, 1), 0], [new VetorQ3(1, 1, 1), 1]], tipo.alfaVida)),
    );
    if (tipo.tamanhoVida) {
      const n = tipo.tamanhoVida.length;
      comportamentos.push(
        new SizeOverLife(
          new PiecewiseBezier(
            tipo.tamanhoVida.map(function (c, i) {
              return [new Bezier(c[0], c[1], c[2], c[3]), i / n];
            }),
          ),
        ),
      );
    }
    if (tipo.queda) {
      comportamentos.push(new ApplyForce(new VetorQ3(0, -1, 0), new ConstantValue(tipo.queda * s)));
    }
    if (tipo.limiteVelocidade) {
      comportamentos.push(new LimitSpeedOverLife(new ConstantValue(tipo.limiteVelocidade * s), tipo.amortecimento));
    }
    if (tipo.ruido) {
      comportamentos.push(new Noise(new ConstantValue(tipo.ruido.frequencia), new ConstantValue(tipo.ruido.forca * s)));
    }
    // Sempre por último: multiplica cor e tamanho calculados pelos anteriores.
    comportamentos.push(new VidaDoBrilho(emissor, tipo.cintilar));

    const forma = new FormaCaminho(emissor, tipo.forma);
    const rotacao = tipo.rotacao ? new IntervalValue(tipo.rotacao[0], tipo.rotacao[1]) : new ConstantValue(0);
    const ps = new ParticleSystem({
      duration: 1e9, // nunca reinicia o ciclo interno
      looping: true,
      worldSpace: true,
      startLife: tipo.vidaEmPassos
        ? new ConstantValue(tipo.vidaEmPassos * dt)
        : new IntervalValue(tipo.vida[0], tipo.vida[1]),
      startSpeed: new IntervalValue(tipo.velocidade[0] * s, tipo.velocidade[1] * s),
      startSize: new ValorPotencia(tipo.tamanho[0] * s, tipo.tamanho[1] * s, tipo.tamanho[2]),
      startRotation: rotacao,
      startColor: new ColorRange(
        new VetorQ4(tipo.corA[0], tipo.corA[1], tipo.corA[2], tipo.corA[3]),
        new VetorQ4(tipo.corB[0], tipo.corB[1], tipo.corB[2], tipo.corB[3]),
      ),
      emissionOverTime: new ConstantValue(0), // a taxa é ajustada a cada passo
      emissionBursts: [],
      shape: forma,
      material: materiais[tipo.textura],
      instancingGeometry: planos[tipo.textura],
      renderMode: RenderMode.BillBoard,
      renderOrder: 0, // mesclagem aditiva: a ordem não muda o resultado; um lote por textura
      behaviors: comportamentos,
    });
    ps.emitter.name = 'brilho:' + emissor.id + ':' + tipo.nome;
    cena.add(ps.emitter);
    lotes.addSystem(ps);
    return {
      ps: ps,
      forma: forma,
      tipo: tipo,
      semente: misturar(emissor.semente, indiceTipo + 1),
    };
  }

  // Sistema de um tipo de partícula das chuvas. Um único sistema atende todas as chuvas:
  // cada partícula é uma rajada (emissionBursts) de 1, marcada para o meio do passo
  // anterior ao do nascimento, de modo que ela dispare sempre no mesmo passo.
  function criarSistemaChuva(tipo, indiceTipo) {
    const nascimentos = nascimentosChuva[indiceTipo];
    const um = new ConstantValue(1);
    const comportamentos = [
      new ColorOverLife(new Gradient([[new VetorQ3(1, 1, 1), 0], [new VetorQ3(1, 1, 1), 1]], tipo.alfaVida)),
    ];
    if (tipo.tamanhoVida) {
      const n = tipo.tamanhoVida.length;
      comportamentos.push(
        new SizeOverLife(
          new PiecewiseBezier(
            tipo.tamanhoVida.map(function (c, i) {
              return [new Bezier(c[0], c[1], c[2], c[3]), i / n];
            }),
          ),
        ),
      );
    }
    comportamentos.push(new QuedaComBalanco());
    comportamentos.push(new VidaDoBrilho(SEM_ENVELOPE, tipo.cintilar));
    const forma = new FormaChuva(nascimentos, tipo, gerador);
    const ps = new ParticleSystem({
      duration: 1e9,
      looping: true,
      worldSpace: true,
      // Vida, tamanho, cor e velocidade de cada partícula são definidos pela FormaChuva.
      startLife: new ConstantValue(1),
      startSpeed: new ConstantValue(0),
      startSize: new ConstantValue(1),
      startRotation: new ConstantValue(0),
      startColor: new ConstantColor(new VetorQ4(1, 1, 1, 1)),
      emissionOverTime: new ConstantValue(0),
      emissionBursts: nascimentos.map(function (n) {
        return { time: (n.passo - 0.5) * dt, count: um, cycle: 1, interval: 0, probability: 1 };
      }),
      shape: forma,
      material: materiais[tipo.textura],
      instancingGeometry: planos[tipo.textura],
      renderMode: RenderMode.BillBoard,
      renderOrder: 0,
      behaviors: comportamentos,
    });
    ps.emitter.name = 'brilho:' + tipo.nome;
    cena.add(ps.emitter);
    lotes.addSystem(ps);
    return { ps: ps, forma: forma, tipo: tipo, semente: misturar(semente, 0xc4a0 + indiceTipo) };
  }

  function descartarSimulacao() {
    for (let i = 0; i < sistemas.length; i++) {
      sistemas[i].ps.dispose();
    }
    sistemas = [];
    if (lotes) {
      for (let i = 0; i < lotes.batches.length; i++) {
        lotes.batches[i].geometry.dispose();
        lotes.batches[i].material.dispose();
      }
      cena.remove(lotes);
      lotes = null;
    }
    Object.keys(planos).forEach(function (nome) {
      planos[nome].dispose();
    });
    planos = {};
  }

  // Recria lotes e sistemas do zero (estado idêntico ao de uma página recém-aberta).
  function reconstruir() {
    gerador.semear(misturar(semente, 0x51ed));
    comAleatorio(gerador, function () {
      descartarSimulacao();
      lotes = new BatchedRenderer();
      cena.add(lotes);
      Object.keys(materiais).forEach(function (nome) {
        planos[nome] = new THREE.PlaneGeometry(1, 1, 1, 1);
      });
      for (let i = 0; i < emissores.length; i++) {
        const e = emissores[i];
        e.fontes.length = 0;
        e.envelope = 1;
        e.sistemas = TIPOS.map(function (tipo, indiceTipo) {
          return criarSistema(e, tipo, indiceTipo);
        });
        for (let j = 0; j < e.sistemas.length; j++) sistemas.push(e.sistemas[j]);
      }
      for (let i = 0; i < TIPOS_CHUVA.length; i++) {
        if (nascimentosChuva[i].length > 0) sistemas.push(criarSistemaChuva(TIPOS_CHUVA[i], i));
      }
    });
    passo = 0;
    lotesDesatualizados = true;
    medidas.reconstrucoes++;
  }

  // Calcula, para o passo k (do instante k*dt a (k+1)*dt), o que cada emissor emite.
  function prepararPasso(e, k) {
    const t0 = k * dt;
    const t1 = (k + 1) * dt;
    const fontes = e.fontes;
    fontes.length = 0;
    const comprimento = e.caminho.comprimento;
    const emitindo = t0 < e.fim && t1 > e.inicio;

    if (emitindo) {
      // Passadas ativas neste passo (a primeira e as repetições).
      let primeira = 0;
      let ultima = 0;
      if (e.repetir > 0) {
        primeira = Math.max(0, Math.ceil((t0 - e.inicio - e.duracao) / e.repetir));
        ultima = Math.floor((t1 - e.inicio) / e.repetir);
      }
      for (let n = primeira; n <= ultima; n++) {
        const comeco = e.inicio + n * e.repetir;
        if (comeco >= e.fim) break;
        const x0 = (t0 - comeco) / e.duracao;
        const x1 = (t1 - comeco) / e.duracao;
        if (x1 <= 0 || x0 >= 1) continue;
        const uA = facilitar(x0);
        const uB = facilitar(x1);
        // As repetições variam um pouco de força e de desenho da onda, para não
        // parecerem a mesma passada tocada de novo.
        const sorteio = misturar(e.semente, n + 77) / 4294967296;
        const forca = n === 0 ? 1 : e.forcaRepeticao * (0.8 + 0.4 * sorteio);
        // Pontas do caminho um pouco mais ralas, para o rastro não começar em degrau.
        const meio = limitar01((x0 + x1) * 0.5);
        const pontas = suave01(meio / 0.04) * suave01((1 - meio) / 0.04);
        fontes.push({
          tipo: FONTE_PASSADA,
          uA: uA,
          uB: uB,
          distancia: (uB - uA) * comprimento,
          velocidade: ((uB - uA) * comprimento) / dt,
          forca: forca,
          pontas: 0.25 + 0.75 * pontas,
          // Tamanho da cabeça: cresce ao entrar, some ao chegar e tremula de leve
          // (função contínua do tempo: nada de sorteio quadro a quadro).
          cabeca: suave01(x1 / 0.06) * suave01((1 - x1) / 0.1) * (0.9 + 0.1 * Math.sin(t1 * 44 + n)),
          fase: e.fase + n * 2.399963,
        });
      }
      // Fonte ambiente: mantém vivo o trecho já percorrido pela primeira passada.
      const aceso = facilitar((t1 - e.inicio) / e.duracao);
      if (aceso > 0) {
        fontes.push({
          tipo: FONTE_AMBIENTE,
          uA: 0,
          uB: aceso,
          distancia: aceso * comprimento,
          velocidade: 0,
          forca: 1,
          pontas: 1,
          cabeca: 1,
          fase: e.fase,
        });
      }
    }

    // Apagar suave antes do "fim".
    e.envelope = e.fim === Infinity ? 1 : suave01((e.fim - t1) / e.desvanecer);

    // Taxa de emissão e peso de cada fonte, por tipo de partícula.
    for (let i = 0; i < e.sistemas.length; i++) {
      const sis = e.sistemas[i];
      const tipo = sis.tipo;
      const dose = e.intensidade * (tipo.grupo ? e.mistura[tipo.grupo] : 1);
      const contagens = sis.forma.contagens;
      contagens.length = fontes.length;
      let total = 0;
      for (let j = 0; j < fontes.length; j++) {
        const f = fontes[j];
        let n = 0;
        if (f.tipo === FONTE_PASSADA) {
          if (tipo.cabecaPorPasso) n = tipo.cabecaPorPasso;
          else if (tipo.cabecaPorSegundo) n = tipo.cabecaPorSegundo * dt;
          else n = (tipo.densidade / 1000) * f.distancia * f.forca * f.pontas * dose;
        } else if (tipo.ambiente) {
          n = (tipo.ambiente / 1000) * f.distancia * dt * dose;
        }
        contagens[j] = n;
        total += n;
      }
      sis.forma.total = total;
      sis.ps.emissionOverTime.value = total / dt;
    }
  }

  function simularAte(alvo) {
    const inicio = agora();
    const quantos = alvo - passo;
    comAleatorio(gerador, function () {
      while (passo < alvo) {
        for (let i = 0; i < emissores.length; i++) prepararPasso(emissores[i], passo);
        for (let i = 0; i < sistemas.length; i++) {
          // Semente própria por (emissor, tipo, passo): mexer num emissor não muda os outros.
          gerador.semear(misturar(sistemas[i].semente, passo));
          sistemas[i].ps.update(dt);
        }
        passo++;
      }
    });
    lotesDesatualizados = true;
    medidas.passosSimulados += quantos;
    medidas.ultimosPassos = quantos;
    medidas.ultimaSimulacaoMs = agora() - inicio;
  }

  function passoDoInstante(t) {
    const seguro = Math.max(0, Number(t) || 0);
    // A folga cobre erros de ponto flutuante de tempos como k/30.
    return Math.floor(seguro * passosPorSegundo + 1e-4);
  }

  // Desenha o quadro do instante t (segundos). Mesmo t => mesma imagem, de onde vier.
  function desenhar(t) {
    if (destruido) return;
    const alvo = passoDoInstante(t);
    if (alvo < passo) reconstruir();
    if (alvo > passo) simularAte(alvo);
    if (lotesDesatualizados) {
      // Copia as partículas para os buffers da GPU (um lote por textura).
      for (let i = 0; i < lotes.batches.length; i++) lotes.batches[i].update();
      lotesDesatualizados = false;
    }
    if (renderizador) renderizador.render(cena, camera);
  }

  function contarParticulas() {
    let total = 0;
    for (let i = 0; i < sistemas.length; i++) total += sistemas[i].ps.particleNum;
    return total;
  }

  function estatisticas() {
    const porTipo = {};
    for (let i = 0; i < sistemas.length; i++) {
      const nome = sistemas[i].tipo.nome;
      porTipo[nome] = (porTipo[nome] || 0) + sistemas[i].ps.particleNum;
    }
    return {
      passo: passo,
      tempo: passo * dt,
      passosPorSegundo: passosPorSegundo,
      particulas: contarParticulas(),
      porTipo: porTipo,
      sistemas: sistemas.length,
      lotes: lotes ? lotes.batches.length : 0,
      reconstrucoes: medidas.reconstrucoes,
      passosSimulados: medidas.passosSimulados,
      ultimosPassos: medidas.ultimosPassos,
      ultimaSimulacaoMs: medidas.ultimaSimulacaoMs,
    };
  }

  // Resumo (hash) do estado de todas as partículas: serve para provar que dois
  // caminhos diferentes até o mesmo instante chegam exatamente ao mesmo estado.
  function assinatura() {
    const f = new Float64Array(1);
    const u = new Uint32Array(f.buffer);
    let h = 2166136261;
    function somar(v) {
      f[0] = v;
      h = Math.imul(h ^ u[0], 16777619);
      h = Math.imul(h ^ u[1], 16777619);
    }
    for (let i = 0; i < sistemas.length; i++) {
      const ps = sistemas[i].ps;
      somar(ps.particleNum);
      for (let j = 0; j < ps.particleNum; j++) {
        const p = ps.particles[j];
        somar(p.position.x);
        somar(p.position.y);
        somar(p.velocity.x);
        somar(p.velocity.y);
        somar(p.size.x);
        somar(p.rotation);
        somar(p.color.x);
        somar(p.color.y);
        somar(p.color.z);
        somar(p.color.w);
        somar(p.age);
        somar(p.life);
      }
    }
    return (h >>> 0).toString(16).padStart(8, '0') + ':' + contarParticulas();
  }

  // Diagnóstico: posição e aparência das partículas vivas de um tipo ("poeira",
  // "chuva-poeira", "chuva-estrela"...), em pixels do quadro. Usado nos testes de fluidez.
  function amostra(nomeTipo) {
    const lista = [];
    for (let i = 0; i < sistemas.length; i++) {
      if (sistemas[i].tipo.nome !== nomeTipo) continue;
      const ps = sistemas[i].ps;
      for (let j = 0; j < ps.particleNum; j++) {
        const p = ps.particles[j];
        lista.push({
          sistema: i,
          id: p.hfId,
          x: p.position.x,
          y: -p.position.y,
          tamanho: p.size.x,
          alfa: p.color.w,
          idade: p.age,
          vida: p.life,
        });
      }
    }
    return lista;
  }

  // Mede o custo de recriar tudo e simular do zero até t (o pior caso de um worker).
  function medirAquecimento(t) {
    const inicio = agora();
    reconstruir();
    const alvo = passoDoInstante(t);
    if (alvo > passo) simularAte(alvo);
    return { passos: alvo, ms: agora() - inicio, particulas: contarParticulas() };
  }

  // Posição da ponta do rastro no instante t, em pixels do quadro, para sincronizar
  // outros elementos (um som, um flash no logo...). É conta direta sobre o caminho, não
  // depende da simulação. Devolve null se o emissor não tiver passada em curso.
  function posicaoDaCabeca(id, t) {
    let e = null;
    for (let i = 0; i < emissores.length; i++) {
      if (emissores[i].id === String(id)) e = emissores[i];
    }
    if (!e) return null;
    const instante = passoDoInstante(t) * dt; // o mesmo instante usado no desenho
    if (instante <= e.inicio || instante - dt >= e.fim) return null;
    let n = e.repetir > 0 ? Math.floor((instante - e.inicio) / e.repetir) : 0;
    for (; n >= 0; n--) {
      const comeco = e.inicio + n * e.repetir;
      const x = (instante - comeco) / e.duracao;
      if (comeco < e.fim && x > 0 && x < 1) {
        const c = e.caminho.avaliar(facilitar(x), { x: 0, y: 0, tx: 1, ty: 0 });
        return { x: c.x, y: -c.y, progresso: x, passada: n };
      }
      if (e.repetir <= 0) break;
    }
    return null;
  }

  function aoBuscar(evento) {
    desenhar(evento && evento.detail ? evento.detail.time : 0);
  }

  function destruir() {
    if (destruido) return;
    destruido = true;
    if (typeof window !== 'undefined') window.removeEventListener('hf-seek', aoBuscar);
    descartarSimulacao();
    Object.keys(materiais).forEach(function (nome) {
      materiais[nome].dispose();
      texturas[nome].dispose();
    });
    if (renderizador) renderizador.dispose();
  }

  reconstruir();
  medidas.reconstrucoes = 0;

  // Por padrão o motor já escuta o HyperFrames (evento hf-seek) e desenha o primeiro
  // quadro na hora, de forma síncrona. Passe ouvirSeek: false para chamar desenhar(t)
  // por conta própria.
  if (typeof window !== 'undefined' && opcoes.ouvirSeek !== false) {
    window.addEventListener('hf-seek', aoBuscar);
    desenhar(window.__hfThreeTime || 0);
  }

  return {
    desenhar: desenhar,
    destruir: destruir,
    estatisticas: estatisticas,
    assinatura: assinatura,
    medirAquecimento: medirAquecimento,
    posicaoDaCabeca: posicaoDaCabeca,
    amostra: amostra,
    canvas: canvas,
  };
}

const HFBrilhos = { criar: criar, versao: VERSAO };

if (typeof window !== 'undefined') {
  window.HFBrilhos = HFBrilhos;
} else if (typeof globalThis !== 'undefined') {
  globalThis.HFBrilhos = HFBrilhos;
}

export { criar, VERSAO };
