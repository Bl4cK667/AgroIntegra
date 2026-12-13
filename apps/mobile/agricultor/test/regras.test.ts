// Regras do agricultor sem tela: dados de exemplo, solicitações, programas, caderno, terreno, clima e envio.
import { DemoProducer, montarDemo } from '../src/dados/demo';
import { ArquivoNaMemoria, Col, Loja, SessaoApp } from '../src/dados/loja';
import {
  areaHa,
  cancelarSolicitacao,
  conselho,
  conselhos,
  contarAnimais,
  contarPendentes,
  contornoDe,
  converterClima,
  criarSolicitacao,
  descricaoClima,
  enviarDocPrograma,
  enviarPendentes,
  haversine,
  inscrever,
  inscricaoDe,
  linkWhatsapp,
  mm,
  operacaoPara,
  perimetroM,
  podeCancelar,
  prepararLoja,
  proximaSituacao,
  resumoDoMes,
  SemInternet,
  simularAndamento,
  ultimosMeses,
} from '../src/dados/regras';
import { acessoPendente } from '../src/raiz';
import { codigoValido } from '../src/telas/entrada';
import { idFalso } from './apoio';

const novaLoja = () => {
  const l = new Loja(new ArquivoNaMemoria(), idFalso);
  prepararLoja(l);
  return l;
};

describe('dados de exemplo', () => {
  test('mesmos números do app antigo', () => {
    const d = montarDemo(idFalso);
    expect(d[Col.properties]).toHaveLength(2);
    expect(d[Col.visits]).toHaveLength(5);
    expect(d[Col.requests]).toHaveLength(2);
    expect(d[Col.programs]).toHaveLength(6);
    expect(d[Col.notifications].filter((n) => n.readAt == null)).toHaveLength(3);
    expect(d[Col.financeEntries]).toHaveLength(18);
    expect(d[Col.producer][0].name).toBe(DemoProducer.name);
  });
  test('só grava os exemplos na primeira vez', () => {
    const l = novaLoja();
    l.apagar(Col.requests, l.todos(Col.requests)[0].id);
    prepararLoja(l);
    expect(l.todos(Col.requests)).toHaveLength(1);
  });
  test('grava no arquivo e lê de novo', async () => {
    const arq = new ArquivoNaMemoria();
    const l = new Loja(arq, idFalso);
    prepararLoja(l);
    l.setConfig('fontSize', 'grande');
    await l.gravarAgora();
    const outra = new Loja(arq, idFalso);
    await outra.carregar();
    expect(outra.todos(Col.properties)).toHaveLength(2);
    expect(outra.config('fontSize', 'normal')).toBe('grande');
  });
});

describe('entrada', () => {
  test('código da demonstração aceita espaços', () => {
    expect(codigoValido(' 12 34 ')).toBe(true);
    expect(codigoValido('4321')).toBe(false);
  });
  test('ordem: entrar, digital, privacidade, primeiros passos', () => {
    const l = novaLoja();
    const s = new SessaoApp();
    expect(acessoPendente(l, s)).toBe('entrar');
    l.setConfig('logged', true);
    l.setConfig('biometric', true);
    expect(acessoPendente(l, s)).toBe('desbloquear');
    s.setDesbloqueado(true);
    expect(acessoPendente(l, s)).toBe('privacidade');
    l.setConfig('consentAt', 'x');
    expect(acessoPendente(l, s)).toBe('tutorial');
    l.setConfig('tutorial', true);
    expect(acessoPendente(l, s)).toBeNull();
  });
});

describe('solicitações', () => {
  test('nova solicitação fica aguardando envio, com protocolo e histórico', () => {
    const l = novaLoja();
    const r = criarSolicitacao(l, { subject: 'Animal doente', description: 'x', priority: 'HIGH' });
    expect(r).toMatchObject({ status: 'NEW', syncStatus: 'pending', producerId: DemoProducer.id, priority: 'HIGH' });
    expect(r.protocol).toMatch(/^AT-\d{4}-\d{4}$/);
    expect(r.propertyId).toBe(l.todos(Col.properties)[0].id);
    expect(contarPendentes(l)).toBe(1);
  });
  test('cancelar só antes de agendar', () => {
    const l = novaLoja();
    expect(podeCancelar('NEW')).toBe(true);
    expect(podeCancelar('SCHEDULED')).toBe(false);
    const r = criarSolicitacao(l, { subject: 'Outro' });
    cancelarSolicitacao(l, r);
    expect(l.porId(Col.requests, r.id)?.status).toBe('CANCELED');
    expect(l.porId(Col.requests, r.id)?.history).toHaveLength(2);
  });
  test('simular andamento: Nova → Agendada → A caminho → Concluída (com visita)', () => {
    const l = novaLoja();
    expect(proximaSituacao('IN_REVIEW')).toBe('SCHEDULED');
    expect(proximaSituacao('DONE')).toBe('DONE');
    const visitas = l.todos(Col.visits).length;
    const eventos = l.todos(Col.events).length;
    expect(simularAndamento(l)).toBe(2);
    expect(l.todos(Col.events).length).toBe(eventos + 1);
    simularAndamento(l);
    simularAndamento(l);
    expect(l.todos(Col.requests).every((r) => r.status === 'DONE')).toBe(true);
    expect(l.todos(Col.visits).length).toBe(visitas + 2);
    expect(simularAndamento(l)).toBe(0);
  });
});

describe('programas', () => {
  test('inscrição com documento faltando fica "Faltam documentos"; ao enviar, vai para análise', () => {
    const l = novaLoja();
    const p = l.todos(Col.programs).find((x) => x.name === 'Patrulha Agrícola')!;
    inscrever(l, p);
    const p2 = l.porId(Col.programs, p.id)!;
    expect(inscricaoDe(p2)).toBe('PENDING_DOCUMENTS');
    enviarDocPrograma(l, p2, 'Documento do terreno ou declaração de posse', 'file:///f.jpg');
    expect(inscricaoDe(l.porId(Col.programs, p.id)!)).toBe('ENROLLED');
    expect(l.todos(Col.documents).some((d) => d.name.includes('Patrulha Agrícola'))).toBe(true);
  });
  test('o envio do programa leva só a inscrição', () => {
    const l = novaLoja();
    const p = l.todos(Col.programs)[0];
    const op = operacaoPara(Col.programs, p);
    expect(op.entity).toBe('enrollment');
    expect(Object.keys(op.data!)).toEqual(['programId', 'producerId', 'status', 'requiredDocuments']);
  });
});

describe('caderno', () => {
  const l = [
    { date: '2026-12-01', type: 'income', amount: 0.1 },
    { date: '2026-12-02', type: 'income', amount: 0.2 },
    { date: '2026-12-03', type: 'expense', amount: 0.3 },
    { date: '2026-11-03', type: 'expense', amount: 50 },
    { date: '2026-12-04', type: 'expense', amount: 99, deletedAt: 'x' },
  ];
  test('soma em centavos, sem erro de arredondamento', () => {
    expect(resumoDoMes(l, 2026, 12)).toEqual({ ano: 2026, mes: 12, entrou: 0.3, saiu: 0.3, saldo: 0 });
  });
  test('últimos 3 meses, do mais antigo ao atual', () => {
    expect(ultimosMeses(l, 3, new Date(2026, 11, 13)).map((m) => [m.mes, m.saiu])).toEqual([[10, 0], [11, 50], [12, 0.3]]);
  });
  test('animais: nascimentos somam, vendas e mortes tiram, nunca fica negativo', () => {
    const ev = [
      { species: 'Bovinos', type: 'birth', quantity: 2 },
      { species: 'Bovinos', type: 'sale', quantity: 1 },
      { species: 'Aves', type: 'death', quantity: 100 },
      { species: 'Cabras', type: 'purchase', quantity: 3 },
      { species: 'Bovinos', type: 'vaccine', quantity: 20 },
    ];
    expect(contarAnimais({ Bovinos: 10, Aves: 5 }, ev)).toEqual({ Bovinos: 11, Aves: 0, Cabras: 3 });
  });
});

describe('terreno', () => {
  test('distância e área conferem com valores conhecidos', () => {
    expect(haversine([0, 0], [0, 1]) / 1000).toBeCloseTo(111.2, 0);
    // Quadrado de ~100 m × 100 m perto do equador = ~1 ha.
    const q: [number, number][] = [[0, 0], [0, 0.000898], [0.000898, 0.000898], [0.000898, 0]];
    expect(areaHa(q)).toBeCloseTo(1, 1);
    expect(perimetroM(q)).toBeCloseTo(400, -1);
    expect(areaHa([])).toBe(0);
  });
  test('sítio de exemplo tem área e contorno', () => {
    const p = novaLoja().todos(Col.properties)[0];
    expect(contornoDe(p)).toHaveLength(6);
    expect(areaHa(contornoDe(p))).toBeGreaterThan(5);
  });
});

describe('clima', () => {
  test('converte a resposta da Open-Meteo', () => {
    const d = converterClima({
      daily: {
        time: ['2026-12-13'],
        weather_code: [61],
        temperature_2m_max: [30.6],
        temperature_2m_min: [21.2],
        precipitation_sum: [6.04],
        precipitation_probability_max: [60],
        wind_speed_10m_max: [14.4],
      },
    });
    expect(d).toEqual([{ date: '2026-12-13', code: 61, max: 31, min: 21, rain: 6, chance: 60, wind: 14 }]);
  });
  test('frases simples e sem repetir', () => {
    expect(descricaoClima(0)).toBe('Céu limpo');
    expect(descricaoClima(95)).toBe('Tempestade');
    const forte = { date: '', code: 95, max: 29, min: 21, rain: 38, chance: 90, wind: 34 };
    expect(conselho(forte, 'amanhã')).toBe('Vai chover forte amanhã: proteja a colheita e recolha as ferramentas.');
    expect(conselhos([forte, forte], ['hoje', 'amanhã'])).toHaveLength(1);
    expect(mm(6)).toBe('6 mm');
    expect(mm(2.5)).toBe('2,5 mm');
  });
});

describe('envio', () => {
  test('sem internet guarda; com internet envia e marca como enviado', async () => {
    const l = novaLoja();
    criarSolicitacao(l, { subject: 'Outro' });
    l.setConfig('simOffline', true);
    expect(await enviarPendentes(l, { enviar: async () => [] })).toBe(0);
    l.setConfig('simOffline', false);
    const ops: any[] = [];
    const n = await enviarPendentes(l, {
      enviar: async (o) => {
        ops.push(...o);
        return o.map((_, index) => ({ index, status: 'applied' }));
      },
    });
    expect(n).toBe(1);
    expect(ops[0]).toMatchObject({ entity: 'request', op: 'upsert' });
    expect(ops[0].data.syncStatus).toBeUndefined();
    expect(contarPendentes(l)).toBe(0);
  });
  test('servidor fora do ar: continua aguardando', async () => {
    const l = novaLoja();
    criarSolicitacao(l, { subject: 'Outro' });
    expect(await enviarPendentes(l, { enviar: async () => { throw new SemInternet(); } })).toBe(0);
    expect(contarPendentes(l)).toBe(1);
  });
  test('o caderno nunca vai para o servidor', () => {
    const l = novaLoja();
    l.criar(Col.financeEntries, { type: 'income', amount: 1, date: '2026-12-13', category: 'x' });
    expect(contarPendentes(l)).toBe(0);
  });
  test('link do WhatsApp só com números', () => {
    expect(linkWhatsapp('+55 (66) 9999-0000', 'Olá, tudo?')).toBe('https://wa.me/556699990000?text=Ol%C3%A1%2C%20tudo%3F');
  });
});
