import { FEATURE_STYLES } from '@agrointegra/map-styles';
import { PropertyFeatureType } from '@prisma/client';
import { FEATURE_LABELS, NormalizedGeometry, Position } from '../geometry';

// KML 2.2 (OGC). Coordenadas "longitude,latitude", como no GeoJSON.

export interface KmlFeature {
  id: string;
  type: PropertyFeatureType;
  name: string | null;
  geometry: NormalizedGeometry;
  data: Record<string, string | number | null>;
}

// Cores: as mesmas do mapa, vindas de packages/map-styles (fonte única). Preenchimento com opacidade
// fixa 55 (~33%), para o contorno continuar visível no Google Earth.
const FILL_ALPHA = '55';

/** Converte #rrggbb (formato do map-styles) para aabbggrr (formato do KML). Único ponto de conversão. */
export function hexToKmlColor(hex: string, alpha = 'ff'): string {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
  if (!m) throw new Error(`Cor inválida "${hex}": use o formato #rrggbb.`);
  if (!/^[0-9a-f]{2}$/i.test(alpha)) throw new Error(`Opacidade inválida "${alpha}": use dois dígitos hexadecimais.`);
  const [, rr, gg, bb] = m;
  return `${alpha}${bb}${gg}${rr}`.toLowerCase();
}

export function escapeXml(text: string): string {
  return text.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[c]!);
}

const coords = (pts: Position[]) => pts.map(([x, y]) => `${x},${y}`).join(' ');

function polygonXml(polygon: Position[][]): string {
  const [outer, ...holes] = polygon;
  const inner = holes.map((h) => `<innerBoundaryIs><LinearRing><coordinates>${coords(h)}</coordinates></LinearRing></innerBoundaryIs>`).join('');
  return `<Polygon><outerBoundaryIs><LinearRing><coordinates>${coords(outer)}</coordinates></LinearRing></outerBoundaryIs>${inner}</Polygon>`;
}

function geometryXml(g: NormalizedGeometry): string {
  if (g.type === 'Point') return `<Point><coordinates>${g.coordinates[0]},${g.coordinates[1]}</coordinates></Point>`;
  const items =
    g.type === 'MultiPolygon'
      ? g.coordinates.map(polygonXml)
      : g.coordinates.map((line) => `<LineString><coordinates>${coords(line)}</coordinates></LineString>`);
  return items.length === 1 ? items[0] : `<MultiGeometry>${items.join('')}</MultiGeometry>`;
}

function style(type: PropertyFeatureType): string {
  const color = FEATURE_STYLES[type].color;
  return (
    `<Style id="${type}"><LineStyle><color>${hexToKmlColor(color)}</color><width>2</width></LineStyle>` +
    `<PolyStyle><color>${hexToKmlColor(color, FILL_ALPHA)}</color></PolyStyle>` +
    `<IconStyle><color>${hexToKmlColor(color)}</color></IconStyle></Style>`
  );
}

export function writeKml(documentName: string, features: KmlFeature[]): string {
  const types = [...new Set(features.map((f) => f.type))];
  const folders = types.map((type) => {
    const placemarks = features
      .filter((f) => f.type === type)
      .map((f) => {
        const data = Object.entries(f.data)
          .map(([k, v]) => `<Data name="${escapeXml(k)}"><value>${v === null ? '' : escapeXml(String(v))}</value></Data>`)
          .join('');
        const name = escapeXml(f.name ?? FEATURE_LABELS[f.type]);
        return `<Placemark id="${escapeXml(f.id)}"><name>${name}</name><styleUrl>#${type}</styleUrl><ExtendedData>${data}</ExtendedData>${geometryXml(f.geometry)}</Placemark>`;
      })
      .join('');
    return `<Folder><name>${escapeXml(FEATURE_LABELS[type])}</name>${placemarks}</Folder>`;
  });
  return (
    '<?xml version="1.0" encoding="UTF-8"?>\n' +
    `<kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>${escapeXml(documentName)}</name>` +
    `${types.map(style).join('')}${folders.join('')}</Document></kml>\n`
  );
}
