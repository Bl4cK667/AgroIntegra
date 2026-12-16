// Demarcação do contorno da propriedade, sem internet: tocar no mapa ou usar o GPS para marcar
// os cantos, arrastar para ajustar, desfazer, fechar e salvar. O desenho vira rascunho a cada
// mudança (se o app fechar no meio, continua de onde parou).
import {
  areaHectares,
  Botao,
  Cabecalho,
  cores,
  cruzamentos,
  decimal2,
  deGeoJson,
  editorContorno,
  EstadoEditor,
  gpsBaixo,
  MapaSatelite,
  NotaGps,
  Ponto,
  problemaParaFechar,
  Tela,
  Texto,
  useAvisos,
  useNavegador,
} from '@agrointegra/mobile-comum';
import React, { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';

import { ErroDeRegra } from '../dados/escrita';
import { acharPorId, useApp, useGravacao, useRegistros } from '../estado';
import { T } from '../textos';
import { NaoEncontrado } from './produtores';

const chaveRascunho = (propertyId: string) => `contorno:${propertyId}`;

export function TelaDemarcar({ id }: { id: string }) {
  const { banco, escrita, envio, plataforma } = useApp();
  const { voltar } = useNavegador();
  const avisos = useAvisos();
  const gravar = useGravacao();
  const propriedade = acharPorId(useRegistros('property'), id);

  // Começa pelo rascunho (app fechado no meio), senão pelo contorno já salvo, senão vazio.
  const [inicio] = useState(() => {
    const r = banco.rascunho(chaveRascunho(id)) as { pontos?: Ponto[]; fechado?: boolean } | null;
    if (r?.pontos?.length) return { estado: { pontos: r.pontos, fechado: !!r.fechado, historico: [] } as EstadoEditor, recuperado: true };
    const salvo = escrita.contornoDe(id);
    return { estado: salvo ? editorContorno.deContorno(deGeoJson(salvo.geometry)) : editorContorno.inicial(), recuperado: false };
  });
  const [estado, setEstado] = useState<EstadoEditor>(inicio.estado);
  const [erro, setErro] = useState<string | null>(null);
  const [precisao, setPrecisao] = useState<number | null>(null);
  const [lendoGps, setLendoGps] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const mexeu = useRef(false);

  // Rascunho a cada mudança feita pelo técnico.
  useEffect(() => {
    if (!mexeu.current) return;
    banco.salvarRascunho(chaveRascunho(id), { pontos: estado.pontos, fechado: estado.fechado }, new Date().toISOString());
  }, [banco, id, estado]);

  if (!propriedade) return <NaoEncontrado />;

  const mudar = (f: (e: EstadoEditor) => EstadoEditor) => {
    mexeu.current = true;
    setErro(null);
    setEstado(f);
  };

  const fechar = () => {
    const problema = problemaParaFechar(estado.pontos);
    if (problema) {
      setErro(problema === 'poucos' ? T.demarcarPoucos : T.demarcarCruzado);
      return;
    }
    mudar((e) => editorContorno.fechar(e));
  };

  const usarGps = async () => {
    setLendoGps(true);
    const leitura = await plataforma.gps.ler();
    setLendoGps(false);
    if (!leitura) {
      setErro(T.demarcarGpsFalhou);
      return;
    }
    setPrecisao(leitura.accuracy);
    if (gpsBaixo(leitura.accuracy)) {
      const ok = await avisos.confirmar({
        titulo: T.demarcarGpsImprecisoTitulo,
        texto: T.demarcarGpsImpreciso(String(Math.round(leitura.accuracy))),
        sim: T.demarcarAdicionar,
      });
      if (!ok) return;
    }
    mudar((e) => editorContorno.adicionar(e, [leitura.latitude, leitura.longitude]));
  };

  const salvar = async () => {
    setSalvando(true);
    setErro(null);
    try {
      const falha = await gravar(() => {
        escrita.salvarContorno(propriedade, estado.pontos);
        // Na mesma gravação: o rascunho só some quando o contorno estiver no disco.
        banco.apagarRascunho(chaveRascunho(id));
      });
      if (falha) {
        setSalvando(false);
        setErro(falha);
        return;
      }
      void envio.enviarAgora();
      voltar();
    } catch (e) {
      setSalvando(false);
      setErro(e instanceof ErroDeRegra ? e.message : T.saveError);
    }
  };

  const area = areaHectares(estado.pontos);
  const cruzado = cruzamentos(estado.pontos).length > 0;
  const c = propriedade.coordinates as { latitude: number; longitude: number } | null | undefined;

  return (
    <Tela cabecalho={<Cabecalho titulo={T.demarcarTitulo} voltar={voltar} />}>
      <Texto forte>{propriedade.name}</Texto>
      <Texto tamanho={14} cor={cores.textoSuave} style={{ marginTop: 4, marginBottom: 10 }}>
        {T.demarcarAjuda}
      </Texto>
      {inicio.recuperado && !mexeu.current ? (
        <Texto tamanho={14} cor={cores.marca} style={{ marginBottom: 8 }}>
          {T.demarcarRecuperado}
        </Texto>
      ) : null}
      <MapaSatelite
        altura={360}
        zoomInicial={17}
        textoAtribuicao={T.mapAttribution}
        centroInicial={c ? { lat: c.latitude, lon: c.longitude } : undefined}
        edicao={{
          pontos: estado.pontos,
          fechado: estado.fechado,
          comErro: cruzado,
          aoTocar: (p) => mudar((e) => editorContorno.adicionar(e, p)),
          aoTocarPonto: (i) => {
            if (i === 0 && !estado.fechado && estado.pontos.length >= 3) fechar();
          },
          aoMoverPonto: (i, p) => mudar((e) => editorContorno.mover(e, i, p)),
        }}
      />
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 10 }}>
        <Texto>{T.demarcarPontos(estado.pontos.length)}</Texto>
        {area > 0 ? <Texto forte>{`${decimal2(area)} ha`}</Texto> : null}
      </View>
      <NotaGps precisao={precisao} />
      {cruzado ? <Texto cor={cores.erro} style={{ marginTop: 8 }}>{T.demarcarCruzado}</Texto> : null}
      {erro ? <Texto cor={cores.erro} style={{ marginTop: 8 }}>{erro}</Texto> : null}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 14 }}>
        <Botao
          tipo="contorno"
          icone="my-location"
          texto={lendoGps ? T.loading : T.demarcarUsarGps}
          desativado={lendoGps || estado.fechado}
          onPress={() => void usarGps()}
          testID="usar-gps"
        />
        <Botao
          tipo="contorno"
          texto={T.demarcarDesfazer}
          desativado={!estado.historico.length}
          onPress={() => mudar((e) => editorContorno.desfazer(e))}
          testID="desfazer"
        />
      </View>
      {estado.fechado ? (
        <Botao
          tipo="texto"
          texto={T.demarcarReabrir}
          onPress={() => mudar((e) => editorContorno.reabrir(e))}
          style={{ marginTop: 8 }}
          testID="reabrir-contorno"
        />
      ) : null}
      {estado.fechado ? (
        <Botao texto={T.demarcarSalvar} desativado={salvando} onPress={() => void salvar()} style={{ marginTop: 16 }} testID="salvar-contorno" />
      ) : (
        <Botao tipo="contorno" texto={T.demarcarFechar} onPress={fechar} style={{ marginTop: 16 }} testID="fechar-contorno" />
      )}
    </Tela>
  );
}
