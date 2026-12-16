// Mapa de satélite simples (imagens Esri World Imagery), sem biblioteca de mapa:
// monta os quadradinhos da imagem, arrasta com o dedo e aproxima pelos botões + e −.
// Desenha o contorno do terreno, pontos com nome e um marcador.
// No modo de edição (demarcação): tocar cria ponto, arrastar um ponto move o ponto, arrastar
// fora dos pontos move o mapa.
import React, { useMemo, useRef, useState } from 'react';
import { GestureResponderEvent, Image, LayoutChangeEvent, PanResponder, StyleSheet, View } from 'react-native';
import Svg, { Circle, Path, Polygon, Polyline } from 'react-native-svg';

import { cores, tamanhos } from './tema';
import { BotaoIcone, Texto } from './ui';

export const URL_SATELITE =
  'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}';
const TILE = 256;
const ZOOM_MAX = 18;
const ZOOM_MIN = 3;

export type Ponto = [number, number]; // [latitude, longitude]

export interface PontoComNome {
  lat: number;
  lon: number;
  rotulo: string;
}

/** Posição em pixels do "mundo" no zoom z (projeção de Mercator da web). */
export function paraPixel(lat: number, lon: number, z: number): { x: number; y: number } {
  const escala = TILE * 2 ** z;
  const s = Math.sin((Math.max(-85, Math.min(85, lat)) * Math.PI) / 180);
  return {
    x: ((lon + 180) / 360) * escala,
    y: (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * escala,
  };
}

export function dePixel(x: number, y: number, z: number): { lat: number; lon: number } {
  const escala = TILE * 2 ** z;
  const lon = (x / escala) * 360 - 180;
  const n = Math.PI - (2 * Math.PI * y) / escala;
  const lat = (180 / Math.PI) * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n)));
  return { lat, lon };
}

export interface PontoTela {
  x: number;
  y: number;
}

export type AcaoToque = { tipo: 'tocar' } | { tipo: 'mapa' } | { tipo: 'moverPonto'; indice: number } | { tipo: 'tocarPonto'; indice: number };

/** Dedo a até RAIO_PONTO px de um ponto "pega" o ponto (alvo de toque confortável). */
export const RAIO_PONTO = 28;
/** Movimento até isto (px) ainda é um toque, não um arrasto. */
const LIMITE_TOQUE = 8;

/** O que um gesto quis dizer, a partir de onde começou, onde terminou e onde estão os pontos na tela. */
export function interpretarToque(inicio: PontoTela, fim: PontoTela, vertices: PontoTela[], raio = RAIO_PONTO): AcaoToque {
  let indice = -1;
  let melhor = raio;
  vertices.forEach((v, i) => {
    const d = Math.hypot(v.x - inicio.x, v.y - inicio.y);
    if (d <= melhor) {
      melhor = d;
      indice = i;
    }
  });
  const arrastou = Math.hypot(fim.x - inicio.x, fim.y - inicio.y) > LIMITE_TOQUE;
  if (indice >= 0) return arrastou ? { tipo: 'moverPonto', indice } : { tipo: 'tocarPonto', indice };
  return arrastou ? { tipo: 'mapa' } : { tipo: 'tocar' };
}

export interface EdicaoMapa {
  pontos: Ponto[];
  fechado: boolean;
  /** Contorno com problema (ex.: linhas cruzadas): desenha em vermelho. */
  comErro?: boolean;
  aoTocar: (p: Ponto) => void;
  aoTocarPonto: (indice: number) => void;
  aoMoverPonto: (indice: number, p: Ponto) => void;
}

/** Maior zoom em que todos os pontos cabem na área, com folga. */
export function zoomQueCabe(pontos: Ponto[], largura: number, altura: number, folga = 28): number {
  for (let z = ZOOM_MAX; z > ZOOM_MIN; z--) {
    const px = pontos.map(([la, lo]) => paraPixel(la, lo, z));
    const w = Math.max(...px.map((p) => p.x)) - Math.min(...px.map((p) => p.x));
    const h = Math.max(...px.map((p) => p.y)) - Math.min(...px.map((p) => p.y));
    if (w <= largura - folga * 2 && h <= altura - folga * 2) return z;
  }
  return ZOOM_MIN;
}

export function MapaSatelite({
  altura = 260,
  contorno = [],
  pontos = [],
  marcador,
  zoomInicial = 15,
  comImagem = true,
  textoAtribuicao = 'Imagem © Esri',
  centroInicial,
  edicao,
}: {
  altura?: number;
  contorno?: Ponto[];
  pontos?: PontoComNome[];
  marcador?: { lat: number; lon: number };
  zoomInicial?: number;
  /** Sem internet ou desligado nas configurações: só o desenho, sem a foto de satélite. */
  comImagem?: boolean;
  textoAtribuicao?: string;
  /** Onde abrir quando ainda não há nada para mostrar (ex.: começar a demarcar). */
  centroInicial?: { lat: number; lon: number };
  /** Liga o modo de edição do contorno. */
  edicao?: EdicaoMapa;
}) {
  const [largura, setLargura] = useState(0);
  const tudo: Ponto[] = useMemo(() => {
    const lista = [
      ...contorno,
      ...(edicao?.pontos ?? []),
      ...pontos.map((p) => [p.lat, p.lon] as Ponto),
      ...(marcador ? [[marcador.lat, marcador.lon] as Ponto] : []),
    ];
    return lista.length || !centroInicial ? lista : [[centroInicial.lat, centroInicial.lon] as Ponto];
  }, [contorno, edicao?.pontos, pontos, marcador, centroInicial]);
  const [vista, setVista] = useState<{ lat: number; lon: number; z: number } | null>(null);
  const [arrasto, setArrasto] = useState({ dx: 0, dy: 0 });
  /** Ponto sendo arrastado agora (posição na tela), antes de soltar. */
  const [pegando, setPegando] = useState<{ indice: number; x: number; y: number } | null>(null);
  const vistaRef = useRef(vista);
  vistaRef.current = vista;
  const larguraRef = useRef(largura);
  larguraRef.current = largura;
  const edicaoRef = useRef(edicao);
  edicaoRef.current = edicao;
  const toque = useRef<{ inicio: PontoTela; indice: number | null } | null>(null);

  /** Conversões entre lat/lon e a tela, com a vista atual (sem arrasto em andamento). */
  const telaDe = (lat: number, lon: number): PontoTela | null => {
    const v = vistaRef.current;
    if (!v) return null;
    const c = paraPixel(v.lat, v.lon, v.z);
    const p = paraPixel(lat, lon, v.z);
    return { x: p.x - (c.x - larguraRef.current / 2), y: p.y - (c.y - altura / 2) };
  };
  const latLonDe = (x: number, y: number): Ponto | null => {
    const v = vistaRef.current;
    if (!v) return null;
    const c = paraPixel(v.lat, v.lon, v.z);
    const r = dePixel(c.x - larguraRef.current / 2 + x, c.y - altura / 2 + y, v.z);
    return [r.lat, r.lon];
  };

  const aoMedir = (e: LayoutChangeEvent) => {
    const w = e.nativeEvent.layout.width;
    setLargura(w);
    if (!vistaRef.current && tudo.length) {
      const lat = tudo.reduce((s, p) => s + p[0], 0) / tudo.length;
      const lon = tudo.reduce((s, p) => s + p[1], 0) / tudo.length;
      const z = tudo.length > 1 ? zoomQueCabe(tudo, w, altura) : zoomInicial;
      setVista({ lat, lon, z });
    }
  };

  const arrastar = useMemo(
    () =>
      PanResponder.create({
        // Editando, o mapa responde também ao toque parado (para criar ponto).
        onStartShouldSetPanResponder: () => !!edicaoRef.current,
        onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) + Math.abs(g.dy) > 4,
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: (e: GestureResponderEvent) => {
          const inicio = { x: e.nativeEvent.locationX, y: e.nativeEvent.locationY };
          const ed = edicaoRef.current;
          let indice: number | null = null;
          if (ed) {
            const vertices = ed.pontos.map(([la, lo]) => telaDe(la, lo) ?? { x: -1e9, y: -1e9 });
            const a = interpretarToque(inicio, inicio, vertices);
            if (a.tipo === 'tocarPonto') indice = a.indice;
          }
          toque.current = { inicio, indice };
        },
        onPanResponderMove: (_, g) => {
          const t = toque.current;
          if (t && t.indice != null) setPegando({ indice: t.indice, x: t.inicio.x + g.dx, y: t.inicio.y + g.dy });
          else setArrasto({ dx: g.dx, dy: g.dy });
        },
        onPanResponderRelease: (_, g) => {
          const t = toque.current;
          toque.current = null;
          setPegando(null);
          setArrasto({ dx: 0, dy: 0 });
          const ed = edicaoRef.current;
          if (ed && t) {
            const fim = { x: t.inicio.x + g.dx, y: t.inicio.y + g.dy };
            const vertices = ed.pontos.map(([la, lo]) => telaDe(la, lo) ?? { x: -1e9, y: -1e9 });
            const acao = interpretarToque(t.inicio, fim, vertices);
            if (acao.tipo === 'tocar') {
              const p = latLonDe(fim.x, fim.y);
              if (p) ed.aoTocar(p);
              return;
            }
            if (acao.tipo === 'tocarPonto') {
              ed.aoTocarPonto(acao.indice);
              return;
            }
            if (acao.tipo === 'moverPonto') {
              const p = latLonDe(fim.x, fim.y);
              if (p) ed.aoMoverPonto(acao.indice, p);
              return;
            }
          }
          const v = vistaRef.current;
          if (v) {
            const c = paraPixel(v.lat, v.lon, v.z);
            const novo = dePixel(c.x - g.dx, c.y - g.dy, v.z);
            setVista({ ...v, ...novo });
          }
        },
        onPanResponderTerminate: () => {
          toque.current = null;
          setPegando(null);
          setArrasto({ dx: 0, dy: 0 });
        },
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  if (!tudo.length) return null;

  const mudarZoom = (d: number) => {
    if (vista) setVista({ ...vista, z: Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, vista.z + d)) });
  };

  let conteudo: React.ReactNode = null;
  if (vista && largura > 0) {
    const c = paraPixel(vista.lat, vista.lon, vista.z);
    const origemX = c.x - largura / 2 - arrasto.dx;
    const origemY = c.y - altura / 2 - arrasto.dy;
    const tela = (lat: number, lon: number) => {
      const p = paraPixel(lat, lon, vista.z);
      return { x: p.x - origemX, y: p.y - origemY };
    };
    const quadros: React.ReactNode[] = [];
    if (comImagem) {
      const n = 2 ** vista.z;
      for (let ty = Math.floor(origemY / TILE); ty <= Math.floor((origemY + altura) / TILE); ty++) {
        if (ty < 0 || ty >= n) continue;
        for (let tx = Math.floor(origemX / TILE); tx <= Math.floor((origemX + largura) / TILE); tx++) {
          const x = ((tx % n) + n) % n;
          quadros.push(
            <Image
              key={`${vista.z}-${tx}-${ty}`}
              source={{ uri: URL_SATELITE.replace('{z}', String(vista.z)).replace('{y}', String(ty)).replace('{x}', String(x)) }}
              style={{ position: 'absolute', left: tx * TILE - origemX, top: ty * TILE - origemY, width: TILE, height: TILE }}
            />,
          );
        }
      }
    }
    const contornoTela = contorno.map(([la, lo]) => tela(la, lo));
    // Pontos da edição na tela; o que está sendo arrastado segue o dedo.
    const edTela = (edicao?.pontos ?? []).map(([la, lo], i) => (pegando && pegando.indice === i ? { x: pegando.x, y: pegando.y } : tela(la, lo)));
    const corEd = edicao?.comErro ? cores.erro : comImagem ? '#FFFFFF' : cores.marca;
    conteudo = (
      <View pointerEvents="none" style={StyleSheet.absoluteFill}>
        {quadros}
        <Svg width={largura} height={altura} style={StyleSheet.absoluteFill}>
          {contornoTela.length >= 3 ? (
            <Polygon
              points={contornoTela.map((p) => `${p.x},${p.y}`).join(' ')}
              fill="rgba(31, 90, 61, 0.18)"
              stroke={comImagem ? '#FFFFFF' : cores.marca}
              strokeWidth={2.5}
            />
          ) : null}
          {edicao && edTela.length >= 3 && edicao.fechado ? (
            <Polygon points={edTela.map((p) => `${p.x},${p.y}`).join(' ')} fill="rgba(31, 90, 61, 0.25)" stroke={corEd} strokeWidth={3} />
          ) : null}
          {edicao && edTela.length >= 2 && !edicao.fechado ? (
            <Polyline points={edTela.map((p) => `${p.x},${p.y}`).join(' ')} fill="none" stroke={corEd} strokeWidth={3} />
          ) : null}
          {edTela.map((p, i) => (
            <Circle
              key={`v${i}`}
              cx={p.x}
              cy={p.y}
              // O primeiro ponto fica maior: tocar nele fecha o contorno.
              r={i === 0 && !edicao?.fechado && edTela.length >= 3 ? 11 : pegando?.indice === i ? 10 : 7}
              fill={i === 0 ? cores.marca : cores.atencao}
              stroke="#FFFFFF"
              strokeWidth={2.5}
            />
          ))}
          {pontos.map((p, i) => {
            const t = tela(p.lat, p.lon);
            return <Circle key={i} cx={t.x} cy={t.y} r={6} fill={cores.atencao} stroke="#FFFFFF" strokeWidth={2} />;
          })}
          {marcador
            ? (() => {
                const t = tela(marcador.lat, marcador.lon);
                return (
                  <Path
                    d={`M ${t.x} ${t.y} c -4 -10 -12 -14 -12 -22 a 12 12 0 1 1 24 0 c 0 8 -8 12 -12 22 z`}
                    fill={cores.erro}
                    stroke="#FFFFFF"
                    strokeWidth={2}
                  />
                );
              })()
            : null}
        </Svg>
        {pontos.map((p, i) => {
          const t = tela(p.lat, p.lon);
          return (
            <View key={i} pointerEvents="none" style={[est.etiqueta, { left: t.x - 40, top: t.y - 30 }]}>
              <Texto forte tamanho={11} numberOfLines={1}>{p.rotulo}</Texto>
            </View>
          );
        })}
      </View>
    );
  }

  return (
    <View
      style={[est.caixa, { height: altura }]}
      onLayout={aoMedir}
      accessible
      accessibilityLabel="Mapa da propriedade"
      {...arrastar.panHandlers}
    >
      {conteudo}
      <View style={est.zoom}>
        <BotaoIcone icone="add" rotulo="Aproximar" onPress={() => mudarZoom(1)} cor={cores.texto} />
        <View style={{ height: 1, backgroundColor: cores.linha }} />
        <BotaoIcone icone="remove" rotulo="Afastar" onPress={() => mudarZoom(-1)} cor={cores.texto} />
      </View>
      {comImagem ? (
        <View style={est.atribuicao} pointerEvents="none">
          <Texto tamanho={10}>{textoAtribuicao}</Texto>
        </View>
      ) : null}
    </View>
  );
}

const est = StyleSheet.create({
  caixa: {
    borderWidth: 1,
    borderColor: cores.linha,
    borderRadius: tamanhos.raio,
    backgroundColor: '#E9ECE8',
    overflow: 'hidden',
  },
  zoom: {
    position: 'absolute',
    top: 8,
    right: 8,
    backgroundColor: cores.superficie,
    borderRadius: tamanhos.raio,
    borderWidth: 1,
    borderColor: cores.linha,
  },
  atribuicao: { position: 'absolute', right: 0, bottom: 0, backgroundColor: 'rgba(255,255,255,0.7)', paddingHorizontal: 4, paddingVertical: 2 },
  etiqueta: { position: 'absolute', width: 80, alignItems: 'center', backgroundColor: '#FFFFFF', paddingHorizontal: 4 },
});
