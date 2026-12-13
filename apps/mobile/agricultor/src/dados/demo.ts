// Dados de exemplo da demonstração (os mesmos do app antigo em Flutter):
// José da Silva, 2 propriedades, 5 visitas, 2 solicitações, 6 programas, avisos, agenda e caderno.
import { diaIso, Inscricao, Prioridade, RequestStatus, somarDias } from '@agrointegra/mobile-comum';

import { Col, Registro } from './loja';

export const DemoProducer = {
  id: 'demo-prod-jose-silva',
  name: 'José da Silva',
  nickname: 'José',
  community: 'Comunidade Vila Nova',
  city: 'Terra Nova do Norte',
  phone: '(66) 99876-5432',
  cpf: '***.456.789-**',
};

export const DemoCity = { name: 'Terra Nova do Norte', lat: -10.52, lon: -55.23, timezone: 'America/Cuiaba' };

export const Secretaria = {
  name: 'Secretaria Municipal de Agricultura de Terra Nova do Norte',
  phone: '556635000000',
  phoneShown: '(66) 3500-0000',
  whatsapp: '5566999990000',
  address: 'Av. das Palmeiras, 100 - Centro',
  hours: 'Segunda a sexta, das 7h às 13h',
  lat: -10.5205,
  lon: -55.2318,
};

export const DemoTechnicians = { ana: 'Ana Paula Ribeiro', marcos: 'Marcos Vinícius Lima', carla: 'Carla Mendes' };

export function montarDemo(novoId: () => string, hoje: Date = new Date()): Record<string, Registro[]> {
  const dia = (n: number) => diaIso(somarDias(n, hoje));
  const as = (n: number, hora = 9) => {
    const d = somarDias(n, hoje);
    return new Date(d.getFullYear(), d.getMonth(), d.getDate(), hora).toISOString();
  };
  const base = (dados: Registro, criadoHaDias = 30): Registro => {
    const t = as(-criadoHaDias, 8);
    return { id: novoId(), createdAt: t, updatedAt: t, deletedAt: null, syncStatus: 'sent', ...dados };
  };
  const rec = (text: string, done: boolean) => ({ id: novoId(), text, done });
  const me = DemoProducer.id;

  const producer = base(
    { id: me, name: DemoProducer.name, cpf: DemoProducer.cpf, phone: DemoProducer.phone, community: DemoProducer.community, city: DemoProducer.city, consentAt: null },
    400,
  );
  const sitio = base(
    {
      producerId: me,
      name: 'Sítio Boa Esperança',
      locality: 'Comunidade Vila Nova',
      city: 'Terra Nova do Norte',
      state: 'MT',
      mainActivity: 'Leite e roça',
      boundary: [
        [-10.5312, -55.2286], [-10.530942, -55.224483], [-10.528616, -55.224045],
        [-10.527497, -55.225972], [-10.527927, -55.228775], [-10.529822, -55.229126],
      ],
      crops: ['Milho', 'Feijão', 'Mandioca', 'Horta'],
      livestock: ['24 bovinos de leite', '60 galinhas caipiras', '8 porcos'],
      waterSource: 'Poço semiartesiano e córrego',
      carCode: 'MT-5108956-XXXX (exemplo)',
    },
    400,
  );
  const chacara = base(
    {
      producerId: me,
      name: 'Chácara Recanto do Sol',
      locality: 'Linha Seis',
      city: 'Terra Nova do Norte',
      state: 'MT',
      mainActivity: 'Fruticultura',
      boundary: [[-10.5468, -55.2051], [-10.54689, -55.202351], [-10.544908, -55.202168], [-10.544638, -55.204734]],
      crops: ['Banana', 'Maracujá', 'Café'],
      livestock: ['Abelhas (6 caixas)'],
      waterSource: 'Represa pequena',
      carCode: 'MT-5108956-YYYY (exemplo)',
    },
    300,
  );

  const visita = (o: {
    haDias: number;
    tecnico: string;
    prop: Registro;
    ponto: [number, number];
    assunto: string;
    diagnostico: string;
    recs: Registro[];
    anexos?: Registro[];
  }) =>
    base(
      {
        producerId: me,
        propertyId: o.prop.id,
        requestId: null,
        technicianName: o.tecnico,
        visitedOn: dia(-o.haDias),
        subject: o.assunto,
        diagnosis: o.diagnostico,
        actionPlan: o.recs.map((r) => r.text).join('\n'),
        recommendations: o.recs,
        returnOn: null,
        location: { latitude: o.ponto[0], longitude: o.ponto[1], accuracy: 8 },
        attachments: o.anexos ?? [],
      },
      o.haDias,
    );

  const visits = [
    visita({
      haDias: 12, tecnico: DemoTechnicians.ana, prop: sitio, ponto: [-10.5295, -55.2262], assunto: 'Lagarta no milho',
      diagnostico: 'Encontramos lagarta-do-cartucho em cerca de 30% das plantas do milho. Ainda dá para controlar sem perder a roça.',
      recs: [
        rec('Olhar 20 plantas em pontos diferentes da roça toda semana', true),
        rec('Aplicar o produto biológico indicado no fim da tarde', false),
        rec('Não plantar milho de novo na mesma área na próxima safra', false),
      ],
      anexos: [{ type: 'report', name: 'Laudo de vistoria da lavoura.pdf' }],
    }),
    visita({
      haDias: 35, tecnico: DemoTechnicians.marcos, prop: sitio, ponto: [-10.5288, -55.2275], assunto: 'Vacinação e leite',
      diagnostico: 'Rebanho com boa saúde. Duas vacas com início de mastite (inflamação no úbere). Vacinação contra aftosa em dia.',
      recs: [
        rec('Lavar e secar os tetos antes de cada ordenha', true),
        rec('Separar o leite das duas vacas tratadas por 5 dias', true),
        rec('Trocar o sal mineral por um com fósforo', false),
      ],
      anexos: [{ type: 'report', name: 'Exame do leite (CMT).pdf' }],
    }),
    visita({
      haDias: 60, tecnico: DemoTechnicians.carla, prop: sitio, ponto: [-10.5302, -55.225], assunto: 'Análise de solo',
      diagnostico: 'O solo está ácido. Precisa de calcário antes do próximo plantio. A prefeitura tem programa de calcário.',
      recs: [rec('Aplicar 2 toneladas de calcário por hectare', false), rec('Pedir o calcário no programa da prefeitura', true)],
      anexos: [{ type: 'report', name: 'Resultado da análise de solo.pdf' }],
    }),
    visita({
      haDias: 95, tecnico: DemoTechnicians.ana, prop: chacara, ponto: [-10.5458, -55.2038], assunto: 'Bananal',
      diagnostico: 'Bananal bonito, mas com muitas folhas secas e mal-da-sigatoka começando.',
      recs: [rec('Cortar as folhas secas e doentes e deixar no chão', true), rec('Desbastar: deixar só mãe, filha e neta em cada touceira', true)],
    }),
    visita({
      haDias: 140, tecnico: DemoTechnicians.carla, prop: chacara, ponto: [-10.5455, -55.2045], assunto: 'Água para irrigação',
      diagnostico: 'A represa segura água até agosto. Dá para irrigar o maracujá com gotejamento simples.',
      recs: [rec('Fazer cerca em volta da represa para o gado não pisotear', true), rec('Procurar a secretaria para o kit de gotejamento', false)],
    }),
  ];

  const bezerra = base(
    {
      producerId: me,
      propertyId: sitio.id,
      subject: 'Animal doente',
      description: 'Uma bezerra está sem comer faz dois dias e com a barriga inchada.',
      priority: Prioridade.alta,
      status: RequestStatus.scheduled,
      scheduledFor: dia(2),
      scheduledTime: '08:30',
      technicianName: DemoTechnicians.marcos,
      technicianMessage: 'Bom dia, seu José. Passo aí depois de amanhã de manhã. Deixe a bezerra separada e com água. — Marcos',
      completedAt: null,
      protocol: 'AT-2026-0418',
      photos: [],
      audio: null,
      location: { latitude: -10.5291, longitude: -55.2268, accuracy: 12 },
      history: [
        { status: RequestStatus.newRequest, at: as(-2, 7) },
        { status: RequestStatus.scheduled, at: as(-1, 10) },
      ],
      rating: null,
    },
    2,
  );
  const requests = [
    bezerra,
    base(
      {
        producerId: me,
        propertyId: sitio.id,
        subject: 'Dúvida de plantio',
        description: 'Quero plantar feijão depois do milho. Qual a melhor época e semente?',
        priority: Prioridade.baixa,
        status: RequestStatus.newRequest,
        scheduledFor: null,
        scheduledTime: null,
        technicianName: null,
        technicianMessage: null,
        completedAt: null,
        protocol: 'AT-2026-0431',
        photos: [],
        audio: null,
        location: null,
        history: [{ status: RequestStatus.newRequest, at: as(-1, 15) }],
        rating: null,
      },
      1,
    ),
  ];

  const programa = (name: string, icon: string, description: string, eligibility: string, status: string | null, docs: [string, boolean][]) =>
    base({
      name,
      icon,
      description,
      eligibility,
      enrollment: status == null ? null : { producerId: me, status },
      requiredDocuments: docs.map(([n, s]) => ({ name: n, sent: s })),
    });
  const programs = [
    programa('Sementes do Campo', 'seed', 'Entrega de sementes de milho, feijão e hortaliças para o plantio da safra.',
      'Agricultor familiar com CAF/DAP ativa e cadastro na secretaria.', Inscricao.approved,
      [['Documento com foto (RG ou CNH)', true], ['CAF ou DAP', true], ['Comprovante de endereço', true]]),
    programa('Calcário para Todos', 'soil', 'A prefeitura entrega calcário para corrigir o solo ácido, conforme a análise de solo.',
      'Produtor com análise de solo feita nos últimos 2 anos.', Inscricao.enrolled, [['Análise de solo', true], ['CAF ou DAP', true]]),
    programa('Patrulha Agrícola', 'tractor', 'Trator e implementos da prefeitura para gradear, plantar e abrir estradas internas.',
      'Propriedades de até 4 módulos fiscais.', null,
      [['Documento com foto (RG ou CNH)', true], ['Documento do terreno ou declaração de posse', false]]),
    programa('Curso de Manejo do Gado de Leite', 'course', 'Curso gratuito de 3 dias sobre ordenha limpa, pasto e saúde das vacas.',
      'Qualquer produtor do município.', Inscricao.approved, [['Documento com foto (RG ou CNH)', true]]),
    programa('Assistência Técnica Contínua', 'technician', 'Visitas técnicas regulares, planejamento da produção e acompanhamento por um ano.',
      'Agricultor familiar com CAF/DAP.', Inscricao.pendingDocuments,
      [['CAF ou DAP', true], ['Documento do terreno ou declaração de posse', false], ['Foto da propriedade', false]]),
    programa('Kit Irrigação Familiar', 'water', 'Kit de gotejamento para hortas e pomares de até meio hectare.',
      'Produtor com fonte de água na propriedade.', null, [['Documento com foto (RG ou CNH)', true], ['Foto da fonte de água', false]]),
  ];

  const aviso = (title: string, body: string, haDias: number, hora: number, type: string, lido: boolean) =>
    base({ type, title, body, readAt: lido ? as(-haDias, hora + 1) : null, createdAt: as(-haDias, hora) }, haDias);
  const notifications = [
    aviso('Vacinação contra brucelose', 'Bezerras de 3 a 8 meses devem ser vacinadas até o fim do mês. Procure a secretaria para agendar a vacinação na sua comunidade.', 0, 7, 'vaccine', false),
    aviso('Previsão de chuva forte', 'A Defesa Civil avisa: chuva forte com vento nas próximas 48 horas. Proteja a colheita, recolha ferramentas e evite atravessar córregos cheios.', 1, 16, 'weather', false),
    aviso('Reunião na Comunidade Vila Nova', 'Reunião com a equipe técnica no salão da igreja, sábado às 9h. Assunto: programa de calcário e patrulha agrícola.', 2, 10, 'meeting', false),
    aviso('Prazo do cadastro rural', 'Atualize seu cadastro na secretaria até o dia 15 do próximo mês para continuar nos programas.', 4, 9, 'deadline', true),
    aviso('Feira do Produtor', 'Inscrições abertas para vender na Feira do Produtor aos domingos na praça central. Vagas limitadas.', 6, 11, 'market', true),
    aviso('Entrega de sementes', 'As sementes do programa Sementes do Campo serão entregues na secretaria a partir de segunda-feira. Leve seu documento.', 9, 8, 'program', true),
    aviso('Estrada da Linha Seis', 'A patrulha vai arrumar a estrada da Linha Seis nesta semana. Evite deixar animais soltos na estrada.', 13, 14, 'works', true),
    aviso('Cuidado com a raiva dos herbívoros', 'Foram vistos morcegos atacando gado na região. Se encontrar animal com mordida, avise a secretaria.', 20, 9, 'health', true),
  ];

  const events = [
    base({ title: 'Visita técnica: bezerra doente', date: dia(2), time: '08:30', type: 'visit', place: 'Sítio Boa Esperança', technicianName: DemoTechnicians.marcos, reminder: true, requestId: bezerra.id }, 1),
    base({ title: 'Reunião na comunidade', date: dia(4), time: '09:00', type: 'meeting', place: 'Salão da igreja, Vila Nova', reminder: false }, 2),
    base({ title: 'Vacinação contra brucelose', date: dia(9), time: '07:30', type: 'deadline', place: 'Curral comunitário', reminder: false }, 3),
    base({ title: 'Curso de manejo do gado de leite', date: dia(15), time: '08:00', type: 'meeting', place: 'Sede da secretaria', reminder: true }, 5),
    base({ title: 'Último dia do cadastro rural', date: dia(22), time: '13:00', type: 'deadline', place: 'Secretaria de Agricultura', reminder: false }, 4),
  ];

  const finance: Registro[] = [];
  const lanc = (haDias: number, type: string, amount: number, category: string, note: string) =>
    finance.push(base({ date: dia(-haDias), type, amount, category, note }, haDias));
  lanc(1, 'income', 820, 'Venda de leite', 'Laticínio, quinzena');
  lanc(3, 'expense', 180, 'Ração e sal mineral', '');
  lanc(5, 'income', 375, 'Venda de queijo', '15 peças na feira');
  lanc(8, 'expense', 95, 'Remédio para animais', 'Vermífugo');
  lanc(12, 'expense', 240, 'Combustível', 'Diesel para a roçadeira');
  lanc(16, 'income', 820, 'Venda de leite', 'Laticínio, quinzena');
  lanc(28, 'income', 180, 'Venda de mandioca', '40 kg');
  lanc(31, 'income', 790, 'Venda de leite', '');
  lanc(34, 'expense', 650, 'Sementes e adubo', 'Feijão e esterco');
  lanc(38, 'expense', 180, 'Ração e sal mineral', '');
  lanc(45, 'income', 790, 'Venda de leite', '');
  lanc(50, 'expense', 120, 'Energia elétrica', '');
  lanc(58, 'income', 300, 'Venda de queijo', '');
  lanc(62, 'income', 760, 'Venda de leite', '');
  lanc(66, 'expense', 1400, 'Conserto de cerca', 'Arame e mão de obra');
  lanc(71, 'expense', 180, 'Ração e sal mineral', '');
  lanc(77, 'income', 760, 'Venda de leite', '');
  lanc(83, 'income', 1200, 'Venda de bezerro', '1 bezerro macho');

  const animals = [
    base({ species: 'Bovinos', initialCount: 22 }),
    base({ species: 'Aves', initialCount: 55 }),
    base({ species: 'Suínos', initialCount: 8 }),
    base({ species: 'Caprinos', initialCount: 0 }),
  ];
  const animalEvents = [
    base({ date: dia(-6), species: 'Bovinos', type: 'birth', quantity: 1, note: 'Bezerra da vaca Mimosa' }, 6),
    base({ date: dia(-20), species: 'Aves', type: 'birth', quantity: 12, note: 'Ninhada' }, 20),
    base({ date: dia(-26), species: 'Bovinos', type: 'vaccine', quantity: 23, note: 'Aftosa' }, 26),
    base({ date: dia(-40), species: 'Aves', type: 'sale', quantity: 7, note: 'Frangos na feira' }, 40),
    base({ date: dia(-83), species: 'Bovinos', type: 'birth', quantity: 2, note: '' }, 83),
    base({ date: dia(-83), species: 'Bovinos', type: 'sale', quantity: 1, note: 'Bezerro macho' }, 83),
  ];
  const cropNotes = [
    base({ date: dia(-4), area: 'Roça de milho (fundos)', activity: 'Controle de praga', note: 'Apliquei o biológico em metade da roça.', photo: null }, 4),
    base({ date: dia(-18), area: 'Horta', activity: 'Plantio', note: 'Plantei alface, couve e cebolinha.', photo: null }, 18),
    base({ date: dia(-33), area: 'Roça de milho (fundos)', activity: 'Adubação', note: 'Adubo de cobertura com ureia.', photo: null }, 33),
    base({ date: dia(-52), area: 'Mandiocal', activity: 'Colheita', note: 'Colhi 6 linhas, umas 300 kg.', photo: null }, 52),
    base({ date: dia(-75), area: 'Roça de milho (fundos)', activity: 'Plantio', note: 'Milho variedade crioula, 3 sacos.', photo: null }, 75),
  ];
  const documents = [
    base({ name: 'Documento pessoal (RG)', category: 'Pessoal', status: 'APPROVED', reason: '', photo: null }, 90),
    base({ name: 'Declaração de posse do sítio', category: 'Terreno', status: 'REDO', reason: 'A foto ficou cortada embaixo. Fotografe a folha inteira, com boa luz.', photo: null }, 20),
    base({ name: 'Inscrição no curso de manejo', category: 'Programas', status: 'SENT', reason: '', photo: null }, 5),
  ];

  return {
    [Col.producer]: [producer],
    [Col.properties]: [sitio, chacara],
    [Col.visits]: visits,
    [Col.requests]: requests,
    [Col.programs]: programs,
    [Col.notifications]: notifications,
    [Col.events]: events,
    [Col.financeEntries]: finance,
    [Col.animals]: animals,
    [Col.animalEvents]: animalEvents,
    [Col.cropNotes]: cropNotes,
    [Col.documents]: documents,
  };
}
