import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ExternalSourceError } from '../src/common/external-http';
import { brasiliaTime, parseInmetAlerts, polygonGeoJson } from '../src/clima/inmet-alerts';

// Leitura da lista de avisos do INMET (/avisos/ativos). Fixture: resposta real de 16/12/2026,
// sem os campos não usados (ícone em base64 e nomes de municípios/regiões).
const real = JSON.parse(readFileSync(join(__dirname, 'fixtures', 'clima', 'inmet-avisos-ativos.json'), 'utf8'));

const square = JSON.stringify({ type: 'Polygon', coordinates: [[[-50, -6], [-49, -6], [-49, -7], [-50, -7], [-50, -6]]] });
const aviso = (over: Record<string, unknown> = {}) => ({
  id_aviso: 1, id_sequencia: 1, codigo: 'urn:oid:teste.1', descricao: 'Tempestade', severidade: 'Perigo', id_severidade: 7,
  inicio: '2026-12-16 12:00', fim: '2026-12-16 23:59', poligono: square, geocodes: '1502152,1505536',
  estados: 'Pará', riscos: ['Chuva entre 30 e 60 mm/h.'], instrucoes: ['Evite áreas abertas.'], aviso_cor: '#ffb84d', ...over,
});

describe('Avisos do INMET: leitura da lista', () => {
  it('lê a resposta real: grau, horário de Brasília, municípios e polígono', () => {
    const { alerts, skipped } = parseInmetAlerts(real);
    expect(skipped).toBe(0);
    expect(alerts).toHaveLength(8);

    const severities = new Map(alerts.map((a) => [a.externalId, a.severity]));
    expect(severities.get('28895')).toBe('POTENTIAL_DANGER'); // Baixa Umidade, "Perigo Potencial"
    expect(severities.get('28900')).toBe('DANGER'); // Tempestade, "Perigo"
    expect(severities.get('28863')).toBe('GREAT_DANGER'); // Onda de Calor, "Grande Perigo"

    const storm = alerts.find((a) => a.externalId === '28900')!;
    expect(storm.event).toBe('Tempestade');
    expect(storm.startsAt.toISOString()).toBe('2026-12-16T15:00:00.000Z'); // 12:00 em Brasília
    expect(storm.endsAt.toISOString()).toBe('2026-12-17T02:59:00.000Z'); // 23:59 em Brasília
    expect(storm.color).toMatch(/^#[0-9A-F]{6}$/);
    expect(storm.risks.length).toBeGreaterThan(0);
    expect(storm.instructions.length).toBeGreaterThan(0);

    // O aviso de 17/12 inclui Canaã dos Carajás (1502152); o de 16/12 no Pará, não.
    expect(alerts.find((a) => a.externalId === '28897')!.geocodes).toContain('1502152');
    expect(alerts.find((a) => a.externalId === '28896')!.geocodes).not.toContain('1502152');
    expect(JSON.parse(storm.geometry).type).toBe('Polygon');

    // Reemissão: a Onda de Calor está na sequência 2.
    expect(alerts.find((a) => a.externalId === '28863')!.sequence).toBe(2);
  });

  it('mesmo aviso repetido: fica a reemissão mais recente', () => {
    const { alerts } = parseInmetAlerts({
      hoje: [aviso({ id_sequencia: 1, severidade: 'Perigo' }), aviso({ id_sequencia: 3, severidade: 'Grande Perigo' })],
      futuro: [aviso({ id_sequencia: 2, severidade: 'Perigo Potencial' })],
    });
    expect(alerts).toHaveLength(1);
    expect(alerts[0]).toMatchObject({ sequence: 3, severity: 'GREAT_DANGER' });
  });

  it('aviso fora do formato é ignorado (e contado); encerrado não conta como erro', () => {
    const { alerts, skipped } = parseInmetAlerts({
      hoje: [
        aviso({ id_aviso: 1 }),
        aviso({ id_aviso: 2, poligono: '{"type":"Point","coordinates":[-49,-6]}' }),
        aviso({ id_aviso: 3, inicio: 'amanhã', data_inicio: null }),
        aviso({ id_aviso: 4, severidade: 'Atenção', id_severidade: 99 }),
        aviso({ id_aviso: 5, fim: '2026-12-15 10:00' }), // termina antes de começar
        aviso({ id_aviso: 6, encerrado: true }),
      ],
      futuro: [],
    });
    expect(alerts.map((a) => a.externalId)).toEqual(['1']);
    expect(skipped).toBe(4);
  });

  it('grau pelo número quando o texto vier diferente; cor inválida vira nula', () => {
    const { alerts } = parseInmetAlerts({ hoje: [aviso({ severidade: 'PERIGO!', id_severidade: 8, aviso_cor: 'laranja' })] });
    expect(alerts[0]).toMatchObject({ severity: 'GREAT_DANGER', color: null });
  });

  it('lista vazia é "nenhum aviso"; formato diferente é erro da fonte', () => {
    expect(parseInmetAlerts({ hoje: [], futuro: [] }).alerts).toEqual([]);
    expect(() => parseInmetAlerts([])).toThrow(ExternalSourceError);
    expect(() => parseInmetAlerts({ avisos: [] })).toThrow('A lista de avisos do INMET veio num formato inesperado.');
    // Havia avisos e nenhum foi entendido: o formato mudou.
    expect(() => parseInmetAlerts({ hoje: [{ id: 1 }, { id: 2 }] })).toThrow(ExternalSourceError);
  });

  it('horário de Brasília, com reserva em data_inicio + hora_inicio', () => {
    expect(brasiliaTime('2026-12-09 10:55')!.toISOString()).toBe('2026-12-09T13:55:00.000Z');
    expect(brasiliaTime(undefined, '2026-12-15T00:00:00.000Z', '10:00')!.toISOString()).toBe('2026-12-15T13:00:00.000Z');
    expect(brasiliaTime('16/12/2026 10:00')).toBeNull();
    expect(brasiliaTime(null)).toBeNull();
  });

  it('polígono: aceita Polygon e MultiPolygon em texto ou objeto; recusa o resto', () => {
    expect(polygonGeoJson(square)).toBe(square);
    const multi = { type: 'MultiPolygon', coordinates: [JSON.parse(square).coordinates] };
    expect(JSON.parse(polygonGeoJson(multi)!).type).toBe('MultiPolygon');
    expect(polygonGeoJson('{não é json')).toBeNull();
    expect(polygonGeoJson({ type: 'Polygon', coordinates: [[[-50, -6], [-49, -6], [-50, -6]]] })).toBeNull(); // anel com 3 pontos
    expect(polygonGeoJson({ type: 'Polygon', coordinates: [[[-500, -6], [-49, -6], [-49, -7], [-500, -6]]] })).toBeNull(); // fora do intervalo
  });
});
