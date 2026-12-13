// Mapa de satélite simples (imagens Esri World Imagery), sem biblioteca de mapa:
// monta os quadradinhos da imagem, arrasta com o dedo e aproxima pelos botões + e −.
// Desenha o contorno do terreno, pontos com nome e um marcador.
import React, { useMemo, useRef, useState } from 'react';
import { Image, LayoutChangeEvent, PanResponder, StyleSheet, View } from 'react-native';
import Svg, { Circle, Path, Polygon } from 'react-native-svg';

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
}: {
  altura?: number;
  contorno?: Ponto[];
  pontos?: PontoComNome[];
  marcador?: { lat: number; lon: number };
  zoomInicial?: number;
  /** Sem internet ou desligado nas configurações: só o desenho, sem a foto de satélite. */
  comImagem?: boolean;
  textoAtribuicao?: string;
}) {
  const [largura, setLargura] = useState(0);
  const tudo: Ponto[] = useMemo(
    () => [...contorno, ...pontos.map((p) => [p.lat, p.lon] as Ponto), ...(marcador ? [[marcador.lat, marcador.lon] as Ponto] : [])],
    [contorno, pontos, marcador],
  );
  const [vista, setVista] = useState<{ lat: number; lon: number; z: number } | null>(null);
  const [arrasto, setArrasto] = useState({ dx: 0, dy: 0 });
  const vistaRef = useRef(vista);
  vistaRef.current = vista;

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
        onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) + Math.abs(g.dy) > 4,
        onPanResponderTerminationRequest: () => false,
        onPanResponderMove: (_, g) => setArrasto({ dx: g.dx, dy: g.dy }),
        onPanResponderRelease: (_, g) => {
          const v = vistaRef.current;
          if (v) {
            const c = paraPixel(v.lat, v.lon, v.z);
            const novo = dePixel(c.x - g.dx, c.y - g.dy, v.z);
            setVista({ ...v, ...novo });
          }
          setArrasto({ dx: 0, dy: 0 });
        },
      }),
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
    conteudo = (
      <>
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
      </>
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
