// Visita: assistente em etapas curtas (o rascunho é salvo a cada mudança, então fechar o app
// à força não perde nada) e a ficha da visita salva (só leitura).
import {
  Botao,
  BotaoIcone,
  Cabecalho,
  Campo,
  Cartao,
  cores,
  FaixaStatus,
  Icone,
  LinhaInfo,
  NotaGps,
  Selo,
  Seletor,
  Tela,
  Texto,
  tamanhos,
  useAvisos,
  useNavegador,
} from '@agrointegra/mobile-comum';
import React, { useEffect, useRef, useState } from 'react';
import { Image, PanResponder, ScrollView, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { assinaturaEmPng, Traco } from '../dados/assinatura';
import { Registro } from '../dados/banco';
import { dia } from '../dados/escrita';
import { mostrarDia } from '../dados/texto';
import { acharPorId, useApp, useGravacao, useRegistros } from '../estado';
import { MAX_FOTOS } from '../plataforma';
import { T } from '../textos';
import { NaoEncontrado } from './produtores';

const ETAPAS = 7;
const TITULOS = [
  T.visitStepProducer,
  T.visitStepDiagnosis,
  T.visitStepImpact,
  T.visitStepPlan,
  T.visitStepPhotos,
  T.visitStepSignature,
  T.visitStepReview,
];

export function TelaNovaVisita({ produtorId, propriedadeId, solicitacaoId }: { produtorId: string; propriedadeId?: string; solicitacaoId?: string }) {
  const { banco, escrita, envio, plataforma } = useApp();
  const { voltar, ir } = useNavegador();
  const avisos = useAvisos();
  const chave = `visit:${produtorId}:${solicitacaoId ?? '-'}`;
  const [rascunho, setRascunho] = useState<Registro>(
    () =>
      banco.rascunho(chave) ?? {
        producerId: produtorId,
        propertyId: propriedadeId ?? null,
        requestId: solicitacaoId ?? null,
        visitedOn: dia(new Date()),
        photoPaths: [],
      },
  );
  const [etapa, setEtapa] = useState<number>(() => Math.min(Number(banco.rascunho(chave)?.step ?? 0), ETAPAS - 1));
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);
  const produtor = acharPorId(useRegistros('producer'), produtorId);
  const propriedades = useRegistros('property').filter((p) => p.producerId === produtorId);
  const fotos: string[] = rascunho.photoPaths ?? [];
  const atual = useRef(rascunho);
  atual.current = rascunho;

  const guardar = (novo: Registro, novaEtapa = etapa) => {
    const r = { ...novo, step: novaEtapa };
    setRascunho(r);
    banco.salvarRascunho(chave, r, new Date().toISOString());
  };
  const mudar = (parcial: Registro) => guardar({ ...atual.current, ...parcial });

  // O GPS é lido sozinho, se o rascunho ainda não tem uma leitura.
  useEffect(() => {
    if (atual.current.gps) return;
    let vivo = true;
    void plataforma.gps.ler().then((g) => {
      if (vivo && g) mudar({ gps: { latitude: g.latitude, longitude: g.longitude, accuracy: g.accuracy } });
    });
    return () => {
      vivo = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const lerGps = async () => {
    const g = await plataforma.gps.ler();
    if (!g) return setErro(T.propertyGpsFail);
    setErro(null);
    mudar({ gps: { latitude: g.latitude, longitude: g.longitude, accuracy: g.accuracy } });
  };

  const avancar = () => {
    if (etapa === 1 && !String(rascunho.diagnosis ?? '').trim()) return setErro(T.visitDiagnosisRequired);
    if (etapa === 3 && !String(rascunho.actionPlan ?? '').trim()) return setErro(T.visitPlanRequired);
    setErro(null);
    const n = Math.min(etapa + 1, ETAPAS - 1);
    setEtapa(n);
    guardar(rascunho, n);
  };

  const recuar = () => {
    setErro(null);
    const n = Math.max(etapa - 1, 0);
    setEtapa(n);
    guardar(rascunho, n);
  };

  const adicionarFoto = async (origem: 'galeria' | 'camera') => {
    if (fotos.length >= MAX_FOTOS) return setErro(T.visitPhotoLimit);
    const caminho = await plataforma.fotos.escolher(origem);
    if (!caminho) return;
    setErro(null);
    mudar({ photoPaths: [...(atual.current.photoPaths ?? []), caminho] });
  };

  const removerFoto = async (caminho: string) => {
    mudar({ photoPaths: (atual.current.photoPaths ?? []).filter((p: string) => p !== caminho) });
    await plataforma.fotos.apagar(caminho);
  };

  const descartar = async () => {
    const ok = await avisos.confirmar({ titulo: T.visitDiscardTitle, texto: T.visitDiscardBody, sim: T.visitDiscard, perigo: true });
    if (!ok) return;
    for (const f of fotos) await plataforma.fotos.apagar(f);
    banco.apagarRascunho(chave);
    voltar();
  };

  const gravar = useGravacao();
  const salvar = async () => {
    const ok = await avisos.confirmar({ titulo: T.visitWarningTitle, texto: T.visitWarning, sim: T.visitSaveConfirm });
    if (!ok) return;
    setSalvando(true);
    setErro(null);
    try {
      const g = rascunho.gps as { latitude: number; longitude: number; accuracy: number } | undefined;
      const falha = await gravar(() => {
        escrita.criarVisita({
          producerId: produtorId,
          propertyId: rascunho.propertyId,
          requestId: rascunho.requestId,
          visitedOn: rascunho.visitedOn,
          diagnosis: rascunho.diagnosis ?? '',
          actionPlan: rascunho.actionPlan ?? '',
          returnOn: rascunho.returnOn ?? null,
          impact: rascunho.impact,
          signature: rascunho.signature ?? null,
          latitude: g?.latitude,
          longitude: g?.longitude,
          accuracy: g?.accuracy,
          photoPaths: fotos,
        });
        // Junto com a visita (mesma gravação): o rascunho só some quando a visita estiver no disco.
        banco.apagarRascunho(chave);
      });
      if (falha) {
        setSalvando(false);
        setErro(falha);
        return;
      }
      void envio.enviarAgora();
      avisos.mostrar(T.visitSaved);
      // Vai para a ficha do produtor (com a lista de produtores embaixo, para o voltar).
      ir('/produtores', `/produtores/${produtorId}`);
    } catch {
      setSalvando(false);
      setErro(T.saveError);
    }
  };

  const escolherDia = async (inicial: Date, min: Date, max: Date) =>
    avisos.escolherData({ inicial, min, max });

  const ultima = etapa === ETAPAS - 1;
  const gps = rascunho.gps as { accuracy?: number } | undefined;

  let corpo: React.ReactNode;
  switch (etapa) {
    case 0:
      corpo = (
        <>
          <Cartao>
            <Texto tamanho={17}>{produtor?.name ?? ''}</Texto>
          </Cartao>
          <View style={{ height: 12 }} />
          <Seletor<string | null>
            rotulo={T.requestProperty}
            valor={rascunho.propertyId ?? null}
            opcoes={[{ valor: null, rotulo: T.noneOption }, ...propriedades.map((p) => ({ valor: p.id as string | null, rotulo: p.name ?? '' }))]}
            aoEscolher={(v) => mudar({ propertyId: v })}
          />
          <Botao
            tipo="contorno"
            texto={`${T.visitDate}: ${mostrarDia(rascunho.visitedOn)}`}
            style={{ marginTop: 12 }}
            testID="data-visita"
            onPress={async () => {
              const hoje = new Date();
              const d = await escolherDia(new Date(`${rascunho.visitedOn}T12:00:00`), new Date(hoje.getTime() - 365 * 86400000), hoje);
              if (d) mudar({ visitedOn: dia(d) });
            }}
          />
          <View style={{ height: 12 }} />
          <Cartao>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              {/* Ícone mantido: ajuda a reconhecer o GPS no campo. */}
              <Icone nome={rascunho.gps ? 'my-location' : 'location-off'} cor={rascunho.gps ? cores.sucesso : cores.atencao} />
              <Texto tamanho={15} style={{ flex: 1 }}>{rascunho.gps ? T.visitGpsOk : T.visitGpsMissing}</Texto>
              <Botao tipo="texto" texto={T.propertyGps} onPress={() => void lerGps()} />
            </View>
            <NotaGps precisao={gps?.accuracy} />
          </Cartao>
        </>
      );
      break;
    case 1:
      corpo = (
        <Campo rotulo={T.visitDiagnosisLabel} dica={T.visitDiagnosisHint} valor={rascunho.diagnosis ?? ''} aoMudar={(v) => mudar({ diagnosis: v })} linhas={6} max={2000} testID="diagnostico" />
      );
      break;
    case 2:
      corpo = (
        <Campo rotulo={T.visitImpactLabel} dica={T.visitImpactHint} valor={rascunho.impact ?? ''} aoMudar={(v) => mudar({ impact: v })} linhas={6} max={2000} testID="impacto" />
      );
      break;
    case 3:
      corpo = (
        <>
          <Campo rotulo={T.visitPlanLabel} valor={rascunho.actionPlan ?? ''} aoMudar={(v) => mudar({ actionPlan: v })} linhas={6} max={2000} testID="plano" />
          <Botao
            tipo="contorno"
            texto={rascunho.returnOn ? `${T.visitReturnOn}: ${mostrarDia(rascunho.returnOn)}` : T.visitReturnOn}
            style={{ marginTop: 12 }}
            onPress={async () => {
              const hoje = new Date();
              const d = await escolherDia(new Date(hoje.getTime() + 30 * 86400000), hoje, new Date(hoje.getTime() + 730 * 86400000));
              if (d) mudar({ returnOn: dia(d) });
            }}
          />
          {rascunho.returnOn ? (
            <Botao tipo="texto" texto={T.visitReturnClear} onPress={() => mudar({ returnOn: undefined })} />
          ) : null}
        </>
      );
      break;
    case 4:
      corpo = (
        <>
          <Texto cor={cores.textoSuave} style={{ marginBottom: 12 }}>{T.visitPhotosHint}</Texto>
          {fotos.map((f) => (
            <Cartao key={f} style={{ marginBottom: 8, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <Image source={{ uri: f }} style={{ width: 72, height: 72, borderRadius: 4 }} />
              <Texto style={{ flex: 1 }}>{T.visitPhotoAdded}</Texto>
              <BotaoIcone icone="close" rotulo={T.visitRemovePhoto} onPress={() => void removerFoto(f)} />
            </Cartao>
          ))}
          <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}>
            <Botao
              tipo="contorno"
              icone="photo-camera"
              texto={T.visitTakePhoto}
              desativado={fotos.length >= MAX_FOTOS}
              style={{ flex: 1 }}
              onPress={() => void adicionarFoto('camera')}
            />
            <Botao
              tipo="contorno"
              icone="add-a-photo"
              texto={`${T.visitAddPhoto} (${fotos.length}/${MAX_FOTOS})`}
              desativado={fotos.length >= MAX_FOTOS}
              style={{ flex: 1 }}
              onPress={() => void adicionarFoto('galeria')}
              testID="adicionar-foto"
            />
          </View>
        </>
      );
      break;
    case 5:
      corpo = (
        <AreaAssinatura
          assinada={!!rascunho.signature}
          aoConfirmar={(png) => {
            setErro(null);
            mudar({ signature: png });
          }}
          aoLimpar={() => mudar({ signature: undefined })}
        />
      );
      break;
    default:
      corpo = (
        <>
          <Cartao>
            <LinhaInfo rotulo={T.visitDate} valor={mostrarDia(rascunho.visitedOn)} />
            <LinhaInfo rotulo={T.visitStepDiagnosis} valor={rascunho.diagnosis} />
            <LinhaInfo rotulo={T.visitImpactLabel} valor={rascunho.impact} />
            <LinhaInfo rotulo={T.visitStepPlan} valor={rascunho.actionPlan} />
            <LinhaInfo rotulo={T.visitReturnOn} valor={mostrarDia(rascunho.returnOn)} />
            <LinhaInfo rotulo={T.visitStepPhotos} valor={String(fotos.length)} />
            <LinhaInfo rotulo={T.visitStepSignature} valor={rascunho.signature ? T.visitSigned : T.visitNotSigned} />
            <LinhaInfo rotulo={T.visitGps} valor={rascunho.gps ? T.visitGpsOk : T.visitGpsMissing} />
          </Cartao>
          <NotaGps precisao={gps?.accuracy} />
          <View style={{ height: 12 }} />
          <FaixaStatus tipo="info" detalhe={T.visitWarning} />
        </>
      );
  }

  return (
    <Tela
      cabecalho={
        <Cabecalho
          titulo={`${T.newVisit} · ${etapa + 1}/${ETAPAS}`}
          voltar={voltar}
          acoes={<Botao tipo="texto" texto={T.visitDiscard} cor={cores.erro} onPress={() => void descartar()} testID="descartar" />}
        />
      }
      rolar={false}
    >
      <View style={{ height: 4, backgroundColor: cores.linha }} accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: ETAPAS, now: etapa + 1 }}>
        <View style={{ height: 4, width: `${((etapa + 1) / ETAPAS) * 100}%`, backgroundColor: cores.marca }} />
      </View>
      <View style={{ flex: 1 }}>
        <TelaRolavel>
          <Texto forte tamanho={20} style={{ marginBottom: 12 }} accessibilityRole="header">{TITULOS[etapa]}</Texto>
          {corpo}
          {erro ? <Texto cor={cores.erro} style={{ marginTop: 12 }}>{erro}</Texto> : null}
        </TelaRolavel>
      </View>
      <View style={{ flexDirection: 'row', gap: 8, padding: 16, backgroundColor: cores.fundo }}>
        {etapa > 0 ? <Botao tipo="contorno" texto={T.visitBack} desativado={salvando} onPress={recuar} style={{ flex: 1 }} testID="anterior" /> : null}
        <Botao
          texto={ultima ? T.visitSave : T.visitNext}
          desativado={salvando}
          onPress={ultima ? () => void salvar() : avancar}
          style={{ flex: 2 }}
          testID={ultima ? 'salvar-visita' : 'proximo'}
        />
      </View>
    </Tela>
  );
}

function TelaRolavel({ children }: { children: React.ReactNode }) {
  return (
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, paddingBottom: 32 }}>
      {children}
    </ScrollView>
  );
}

/** Área para o produtor assinar com o dedo. "Confirmar" transforma os traços em imagem. */
function AreaAssinatura({ assinada, aoConfirmar, aoLimpar }: { assinada: boolean; aoConfirmar: (png: string) => void; aoLimpar: () => void }) {
  const [tracos, setTracos] = useState<Traco[]>([]);
  const [largura, setLargura] = useState(0);
  const altura = 220;
  const desenho = useRef<Traco[]>([]);
  const responder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (e) => {
        const { locationX: x, locationY: y } = e.nativeEvent;
        desenho.current = [...desenho.current, [{ x, y }]];
        setTracos(desenho.current);
      },
      onPanResponderMove: (e) => {
        const { locationX: x, locationY: y } = e.nativeEvent;
        const t = desenho.current;
        if (!t.length) return;
        const ultimo = [...t[t.length - 1], { x, y }];
        desenho.current = [...t.slice(0, -1), ultimo];
        setTracos(desenho.current);
      },
    }),
  ).current;

  const caminho = (t: Traco) => t.map((p, i) => `${i ? 'L' : 'M'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');

  return (
    <>
      <Texto cor={cores.textoSuave} style={{ marginBottom: 12 }}>{T.visitSignatureHint}</Texto>
      <View
        style={{ height: altura, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: cores.linha, borderRadius: tamanhos.raio }}
        onLayout={(e) => setLargura(e.nativeEvent.layout.width)}
        accessibilityLabel={T.visitSignatureHint}
        {...responder.panHandlers}
      >
        <Svg width="100%" height={altura}>
          {tracos.map((t, i) =>
            t.length === 1 ? (
              <Path key={i} d={`M ${t[0].x} ${t[0].y} l 0.1 0`} stroke={cores.texto} strokeWidth={3} strokeLinecap="round" />
            ) : (
              <Path key={i} d={caminho(t)} stroke={cores.texto} strokeWidth={3} fill="none" strokeLinecap="round" strokeLinejoin="round" />
            ),
          )}
        </Svg>
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 8 }}>
        <Botao
          tipo="texto"
          texto={T.visitClearSignature}
          onPress={() => {
            desenho.current = [];
            setTracos([]);
            aoLimpar();
          }}
          testID="limpar-assinatura"
        />
        <View style={{ flex: 1 }} />
        <Botao
          texto={T.visitConfirmSignature}
          onPress={() => {
            const png = assinaturaEmPng(tracos, largura, altura);
            if (png) aoConfirmar(png);
          }}
          testID="confirmar-assinatura"
        />
      </View>
      {assinada ? (
        <View style={{ marginTop: 8 }}>
          <Selo texto={T.visitSigned} cor={cores.sucesso} />
        </View>
      ) : null}
    </>
  );
}

/** Visita salva: só leitura (a visita não muda depois de criada). */
export function TelaVisita({ id }: { id: string }) {
  const { voltar } = useNavegador();
  const v = acharPorId(useRegistros('visit'), id);
  if (!v) return <NaoEncontrado />;
  const fotos = v.photoCount ?? (Array.isArray(v.photos) ? v.photos.length : 0);
  return (
    <Tela cabecalho={<Cabecalho titulo={T.visitDetail} voltar={voltar} />}>
      {v._created ? (
        <View style={{ marginBottom: 12 }}>
          <Selo texto={T.waitingSend} cor={cores.atencao} />
        </View>
      ) : null}
      <Cartao>
        <LinhaInfo rotulo={T.visitDate} valor={mostrarDia(v.visitedOn)} />
        <LinhaInfo rotulo={T.visitStepDiagnosis} valor={v.diagnosis} />
        <LinhaInfo rotulo={T.visitImpactLabel} valor={v.impact} />
        <LinhaInfo rotulo={T.visitStepPlan} valor={v.actionPlan} />
        <LinhaInfo rotulo={T.visitReturnOn} valor={mostrarDia(v.returnOn)} />
        <LinhaInfo rotulo={T.visitStepPhotos} valor={String(fotos)} />
        <LinhaInfo rotulo={T.visitGps} valor={v.location ? T.visitGpsOk : T.visitGpsMissing} />
      </Cartao>
      <Texto tamanho={15} cor={cores.textoSuave} style={{ marginTop: 12 }}>{T.visitReadOnly}</Texto>
    </Tela>
  );
}
