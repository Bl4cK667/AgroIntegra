// Propriedade: lista com o desenho do terreno, detalhe com mapa de satélite e histórico de visitas.
import {
  Botao,
  Caixa,
  Campo,
  Cartao,
  cores,
  decimal2,
  fData,
  fDiaMes,
  fLonga,
  Icone,
  LinhaInfo,
  LinhaLista,
  MapaSatelite,
  PainelLista,
  Tela,
  tamanhos,
  Texto,
  TituloSecao,
  useAvisos,
  useNavegador,
  Vazio,
} from '@agrointegra/mobile-comum';
import React, { useState } from 'react';
import { Pressable, View } from 'react-native';
import Svg, { Polygon } from 'react-native-svg';

import { Col, Registro } from '../dados/loja';
import { areaHa, contornoDe, criarSolicitacao, perimetroM, Pt } from '../dados/regras';
import { useApp, useLoja } from '../estado';
import { BotaoAvisos, BotaoOuvir, Janela, MenuPrincipal, Topo } from './partes';

const juntar = (v: unknown) => (Array.isArray(v) ? v.join(', ') : String(v ?? ''));

/** Contorno pequeno do terreno, desenhado sem internet (listas). */
export function DesenhoTerreno({ contorno, altura = 120 }: { contorno: Pt[]; altura?: number }) {
  const [largura, setLargura] = useState(0);
  let pontos = '';
  if (contorno.length >= 3 && largura > 0) {
    const lats = contorno.map((p) => p[0]);
    const lons = contorno.map((p) => p[1]);
    const [minLat, maxLat, minLon, maxLon] = [Math.min(...lats), Math.max(...lats), Math.min(...lons), Math.max(...lons)];
    const folga = 16;
    const w = largura - folga * 2;
    const h = altura - folga * 2;
    const s = Math.min(w / (maxLon - minLon || 1), h / (maxLat - minLat || 1));
    const ox = folga + (w - (maxLon - minLon) * s) / 2;
    const oy = folga + (h - (maxLat - minLat) * s) / 2;
    pontos = contorno.map((p) => `${ox + (p[1] - minLon) * s},${oy + (maxLat - p[0]) * s}`).join(' ');
  }
  return (
    <View style={{ height: altura, backgroundColor: '#F1F3F0' }} onLayout={(e) => setLargura(e.nativeEvent.layout.width)} importantForAccessibility="no-hide-descendants">
      {pontos ? (
        <Svg width={largura} height={altura}>
          <Polygon points={pontos} fill="rgba(31, 90, 61, 0.15)" stroke={cores.marca} strokeWidth={2} />
        </Svg>
      ) : null}
    </View>
  );
}

export function TelaPropriedades() {
  const loja = useLoja();
  const { abrir } = useNavegador();
  const props = loja.todos(Col.properties);
  return (
    <Tela cabecalho={<Topo titulo="Minha propriedade" acoes={<BotaoAvisos />} />} menu={<MenuPrincipal atual="propriedade" />}>
      <Texto cor={cores.textoSuave} style={{ marginBottom: 12 }}>{`${props.length} ${props.length === 1 ? 'propriedade' : 'propriedades'}`}</Texto>
      {props.map((p) => (
        <Pressable
          key={p.id}
          onPress={() => abrir(`/propriedade/${p.id}`)}
          accessibilityRole="button"
          testID={`propriedade-${p.id}`}
          style={({ pressed }) => ({
            backgroundColor: cores.superficie,
            borderWidth: 1,
            borderColor: cores.linha,
            borderRadius: tamanhos.raio,
            overflow: 'hidden',
            marginBottom: 12,
            opacity: pressed ? 0.75 : 1,
          })}
        >
          <DesenhoTerreno contorno={contornoDe(p)} />
          <LinhaLista titulo={p.name} subtitulo={`${p.locality} · ${decimal2(areaHa(contornoDe(p)))} ha`} direita={<Icone nome="chevron-right" />} />
        </Pressable>
      ))}
      <Botao tipo="contorno" texto="Histórico de visitas" onPress={() => abrir('/historico')} testID="historico" />
    </Tela>
  );
}

function Grande({ rotulo, valor }: { rotulo: string; valor: string }) {
  return (
    <Cartao style={{ flex: 1 }}>
      <Texto tamanho={tamanhos.textoPequeno} cor={cores.textoSuave}>{rotulo}</Texto>
      <Texto forte tamanho={20} cor={cores.marca}>{valor}</Texto>
    </Cartao>
  );
}

export function TelaPropriedade({ id }: { id: string }) {
  const loja = useLoja();
  const { abrir } = useNavegador();
  const { mostrar } = useAvisos();
  const [corrigindo, setCorrigindo] = useState(false);
  const [texto, setTexto] = useState('');
  const p = loja.porId(Col.properties, id);
  if (!p) {
    return (
      <Tela cabecalho={<Topo titulo="Propriedade" />}>
        <Vazio texto="Propriedade não encontrada." />
      </Tela>
    );
  }
  const contorno = contornoDe(p);
  const visitas = loja
    .todos(Col.visits)
    .filter((v) => v.propertyId === id)
    .sort((a, b) => b.visitedOn.localeCompare(a.visitedOn));
  const pontos = visitas
    .slice(0, 5)
    .filter((v) => v.location)
    .map((v) => ({ lat: Number(v.location.latitude), lon: Number(v.location.longitude), rotulo: fDiaMes(v.visitedOn) }));

  const enviarCorrecao = () => {
    setCorrigindo(false);
    const r = criarSolicitacao(loja, {
      subject: 'Documentos e programas',
      description: `Corrigir dados da propriedade "${p.name}": ${texto.trim()}`,
      propertyId: p.id,
    });
    setTexto('');
    mostrar('Correção enviada à secretaria.');
    abrir(`/solicitacoes/${r.id}`);
  };

  return (
    <Tela cabecalho={<Topo titulo="Propriedade" />}>
      <Texto forte tamanho={tamanhos.textoTitulo}>{p.name}</Texto>
      <Texto cor={cores.textoSuave}>{p.locality ?? ''}</Texto>
      <View style={{ flexDirection: 'row', gap: 8, marginTop: 12, marginBottom: 12 }}>
        <Grande rotulo="Área" valor={`${decimal2(areaHa(contorno))} ha`} />
        <Grande rotulo="Perímetro" valor={`${decimal2(perimetroM(contorno))} m`} />
      </View>
      {contorno.length >= 3 ? <MapaSatelite contorno={contorno} pontos={pontos} comImagem={loja.online()} /> : null}
      <Texto tamanho={tamanhos.textoPequeno} cor={cores.textoSuave} style={{ marginTop: 6 }}>
        Área calculada pelas coordenadas do terreno. Pontos marrons: últimas visitas.
      </Texto>
      <TituloSecao>Dados da propriedade</TituloSecao>
      <Cartao>
        <LinhaInfo rotulo="O que planta" valor={juntar(p.crops)} />
        <LinhaInfo rotulo="Criação" valor={juntar(p.livestock)} />
        <LinhaInfo rotulo="Água" valor={juntar(p.waterSource)} />
        <LinhaInfo rotulo="CAR" valor={juntar(p.carCode)} />
      </Cartao>
      {visitas.length ? (
        <>
          <TituloSecao>Últimas visitas aqui</TituloSecao>
          <PainelLista>
            {visitas.slice(0, 3).map((v) => (
              <LinhaLista
                key={v.id}
                titulo={v.subject ?? 'Visita técnica'}
                subtitulo={`${fData(v.visitedOn)} · ${v.technicianName ?? ''}`}
                direita={<Icone nome="chevron-right" />}
                onPress={() => abrir('/historico')}
              />
            ))}
          </PainelLista>
        </>
      ) : null}
      <Botao tipo="contorno" texto="Corrigir dados da propriedade" style={{ marginTop: 16 }} onPress={() => setCorrigindo(true)} testID="corrigir" />
      <Janela visivel={corrigindo} titulo="Corrigir dados" aoFechar={() => setCorrigindo(false)}>
        <Texto cor={cores.textoSuave} style={{ marginBottom: 12 }}>Diga o que está errado. A secretaria vai conferir e corrigir.</Texto>
        <Campo
          rotulo="O que está errado"
          semRotulo
          valor={texto}
          aoMudar={setTexto}
          dica="Ex.: A área certa é 20 hectares. Também crio cabras."
          linhas={3}
          testID="texto-correcao"
        />
        <Botao texto="Enviar para a secretaria" desativado={!texto.trim()} style={{ marginTop: 12 }} onPress={enviarCorrecao} testID="enviar-correcao" />
      </Janela>
    </Tela>
  );
}

function CartaoVisita({ v, nomeProp }: { v: Registro; nomeProp: string }) {
  const loja = useLoja();
  const { mostrar } = useAvisos();
  const recs: Registro[] = v.recommendations ?? [];
  const feitas = recs.filter((r) => r.done === true).length;
  const fala = `${v.subject}. ${v.diagnosis} O que fazer agora: ${recs.map((r) => r.text).join('. ')}.`;
  const alternar = (id: string) =>
    loja.atualizar(Col.visits, v.id, { recommendations: recs.map((r) => (r.id === id ? { ...r, done: r.done !== true } : r)) });
  return (
    <Cartao>
      <Texto forte tamanho={tamanhos.textoDestaque}>{v.subject ?? 'Visita técnica'}</Texto>
      <Texto cor={cores.textoSuave}>{`${v.technicianName ?? ''} · ${nomeProp}`}</Texto>
      <Texto style={{ marginTop: 8 }}>{v.diagnosis ?? ''}</Texto>
      <Texto forte cor={cores.marca} style={{ marginTop: 12 }}>{`O que fazer agora (${feitas} de ${recs.length} feito)`}</Texto>
      {recs.map((r) => (
        <Caixa key={r.id} marcado={r.done === true} aoMudar={() => alternar(r.id)} texto={r.text} />
      ))}
      {(v.attachments ?? []).map((a: Registro) => (
        <Botao
          key={a.name}
          tipo="contorno"
          icone="description"
          texto={a.name}
          style={{ marginTop: 4 }}
          onPress={() => mostrar('Na demonstração o laudo não tem arquivo. No app real, ele abre aqui.')}
        />
      ))}
      <BotaoOuvir texto={fala} />
    </Cartao>
  );
}

/** Visitas do técnico, com o que fazer agora (o agricultor marca o que já fez). */
export function TelaHistorico() {
  const loja = useLoja();
  useApp();
  const visitas = [...loja.todos(Col.visits)].sort((a, b) => b.visitedOn.localeCompare(a.visitedOn));
  return (
    <Tela cabecalho={<Topo titulo="Histórico de visitas" />}>
      <Texto cor={cores.textoSuave} style={{ marginBottom: 12 }}>{`${visitas.length} visitas do técnico`}</Texto>
      {visitas.length === 0 ? <Vazio texto="Nenhuma visita ainda." /> : null}
      {visitas.map((v) => (
        <View key={v.id} style={{ marginBottom: 16 }}>
          <Texto forte cor={cores.textoSuave} style={{ marginBottom: 6 }}>{fLonga(v.visitedOn)}</Texto>
          <CartaoVisita v={v} nomeProp={loja.porId(Col.properties, v.propertyId)?.name ?? ''} />
        </View>
      ))}
    </Tela>
  );
}
