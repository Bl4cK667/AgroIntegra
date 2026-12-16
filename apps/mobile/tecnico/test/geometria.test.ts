// Geometria do contorno, sem internet: área em hectares, linhas cruzadas, GeoJSON e o editor.
import {
  areaHectares,
  cruzamentos,
  deGeoJson,
  editorContorno,
  EstadoEditor,
  paraGeoJson,
  interpretarToque,
  Ponto,
  problemaParaFechar,
} from '@agrointegra/mobile-comum';

// Áreas de referência calculadas no PostGIS (ST_Area(geography), elipsoide WGS 84, o mesmo do QGIS),
// em 2026-12-16, no banco local. Coordenadas em [latitude, longitude].
const REFERENCIA: { nome: string; pontos: Ponto[]; ha: number }[] = [
  {
    nome: 'quadrado de ~1 ha no MT',
    pontos: [[-10.53, -55.22], [-10.53, -55.2191], [-10.5291, -55.2191], [-10.5291, -55.22]],
    ha: 0.980684,
  },
  {
    nome: 'sítio irregular no MT',
    pontos: [[-10.55, -55.25], [-10.548, -55.225], [-10.565, -55.222], [-10.572, -55.235], [-10.566, -55.252]],
    ha: 669.462786,
  },
  {
    nome: 'faixa comprida no RS',
    pontos: [[-30.0, -51.2], [-30.0005, -51.1], [-30.0015, -51.1], [-30.001, -51.2]],
    ha: 106.956613,
  },
  {
    nome: 'quadra em RR (hemisfério norte)',
    pontos: [[2.8, -60.7], [2.8, -60.68], [2.82, -60.68], [2.82, -60.7]],
    ha: 491.786691,
  },
];

describe('área em hectares (bate com PostGIS/QGIS)', () => {
  test.each(REFERENCIA)('$nome: diferença menor que 1%', ({ pontos, ha }) => {
    const calculada = areaHectares(pontos);
    const diferenca = Math.abs(calculada - ha) / ha;
    expect(diferenca).toBeLessThan(0.01);
  });
  test('na prática, bem abaixo de 0,1% nos quatro casos', () => {
    for (const { pontos, ha } of REFERENCIA) expect(Math.abs(areaHectares(pontos) - ha) / ha).toBeLessThan(0.001);
  });
  test('sentido do desenho não importa', () => {
    const { pontos, ha } = REFERENCIA[1];
    expect(areaHectares([...pontos].reverse())).toBeCloseTo(areaHectares(pontos), 6);
    expect(areaHectares(pontos)).toBeGreaterThan(ha * 0.99);
  });
  test('menos de 3 pontos não tem área', () => {
    expect(areaHectares([])).toBe(0);
    expect(areaHectares([[-10, -55], [-10.001, -55]])).toBe(0);
  });
});

describe('linhas cruzadas', () => {
  test('contorno normal não cruza', () => {
    expect(cruzamentos(REFERENCIA[1].pontos)).toEqual([]);
  });
  test('formato de "8" cruza e diz quais lados', () => {
    const oito: Ponto[] = [[0, 0], [0, 1], [1, 0], [1, 1]];
    expect(cruzamentos(oito)).toEqual([[1, 3]]); // as duas diagonais
  });
});

describe('o que impede de fechar o contorno', () => {
  test('menos de 3 pontos diferentes', () => {
    expect(problemaParaFechar([[-10, -55], [-10, -55], [-10.001, -55]])).toBe('poucos');
  });
  test('linhas cruzadas', () => {
    expect(problemaParaFechar([[0, 0], [0, 1], [1, 0], [1, 1]])).toBe('cruzado');
  });
  test('tudo certo', () => {
    expect(problemaParaFechar(REFERENCIA[0].pontos)).toBeNull();
  });
});

describe('GeoJSON (o formato que vai ao servidor e abre no QGIS)', () => {
  test('Polygon com [longitude, latitude] e anel fechado', () => {
    const g = paraGeoJson(REFERENCIA[0].pontos);
    expect(g.type).toBe('Polygon');
    expect(g.coordinates[0][0]).toEqual([-55.22, -10.53]);
    expect(g.coordinates[0]).toHaveLength(5);
    expect(g.coordinates[0][4]).toEqual(g.coordinates[0][0]);
  });
  test('ida e volta: Polygon e MultiPolygon do servidor viram os mesmos pontos', () => {
    const pts = REFERENCIA[1].pontos;
    expect(deGeoJson(paraGeoJson(pts))).toEqual(pts);
    expect(deGeoJson({ type: 'MultiPolygon', coordinates: [paraGeoJson(pts).coordinates] })).toEqual(pts);
    expect(deGeoJson(null)).toEqual([]);
  });
});

describe('toque no mapa ao demarcar', () => {
  const vertices = [{ x: 100, y: 100 }, { x: 200, y: 100 }, { x: 200, y: 200 }];
  test('toque rápido longe dos pontos cria um ponto ali', () => {
    expect(interpretarToque({ x: 50, y: 60 }, { x: 52, y: 61 }, vertices)).toEqual({ tipo: 'tocar' });
  });
  test('arrastar longe dos pontos move o mapa', () => {
    expect(interpretarToque({ x: 50, y: 60 }, { x: 120, y: 61 }, vertices)).toEqual({ tipo: 'mapa' });
  });
  test('arrastar começando num ponto move o ponto (o mais perto)', () => {
    expect(interpretarToque({ x: 205, y: 104 }, { x: 260, y: 140 }, vertices)).toEqual({ tipo: 'moverPonto', indice: 1 });
  });
  test('toque num ponto, sem arrastar, é toque no ponto', () => {
    expect(interpretarToque({ x: 98, y: 102 }, { x: 99, y: 103 }, vertices)).toEqual({ tipo: 'tocarPonto', indice: 0 });
  });
});

describe('editor do contorno', () => {
  const inicio: EstadoEditor = editorContorno.inicial();
  const a: Ponto = [-10.53, -55.22];
  const b: Ponto = [-10.53, -55.2191];
  const c: Ponto = [-10.5291, -55.2191];
  test('adiciona, move e desfaz na ordem certa', () => {
    let e = editorContorno.adicionar(inicio, a);
    e = editorContorno.adicionar(e, b);
    e = editorContorno.adicionar(e, c);
    expect(e.pontos).toEqual([a, b, c]);
    e = editorContorno.mover(e, 1, [-10.531, -55.2191]);
    expect(e.pontos[1]).toEqual([-10.531, -55.2191]);
    e = editorContorno.desfazer(e);
    expect(e.pontos).toEqual([a, b, c]); // desfez o movimento
    e = editorContorno.desfazer(e);
    expect(e.pontos).toEqual([a, b]); // desfez o último ponto
  });
  test('fechar só com contorno válido; fechado não aceita ponto novo, mas aceita mover', () => {
    let e = editorContorno.adicionar(editorContorno.adicionar(inicio, a), b);
    expect(editorContorno.fechar(e).fechado).toBe(false);
    e = editorContorno.fechar(editorContorno.adicionar(e, c));
    expect(e.fechado).toBe(true);
    expect(editorContorno.adicionar(e, [-10.52, -55.2]).pontos).toHaveLength(3);
    expect(editorContorno.mover(e, 0, [-10.5301, -55.22]).pontos[0]).toEqual([-10.5301, -55.22]);
  });
  test('desfazer depois de fechar reabre o desenho', () => {
    const e = editorContorno.fechar(editorContorno.adicionar(editorContorno.adicionar(editorContorno.adicionar(inicio, a), b), c));
    const d = editorContorno.desfazer(e);
    expect(d.fechado).toBe(false);
    expect(d.pontos).toEqual([a, b, c]);
  });
  test('editar um contorno salvo começa fechado e pode ser reaberto para mais pontos', () => {
    const e = editorContorno.deContorno([a, b, c]);
    expect(e).toMatchObject({ pontos: [a, b, c], fechado: true });
    const r = editorContorno.reabrir(e);
    expect(r.fechado).toBe(false);
    expect(editorContorno.adicionar(r, [-10.5291, -55.22]).pontos).toHaveLength(4);
    expect(editorContorno.desfazer(r).fechado).toBe(true);
  });
});
