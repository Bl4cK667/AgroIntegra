// Propriedade: ficha com mapa de satélite (só leitura) e formulário com GPS.
import {
  Botao,
  Cabecalho,
  Campo,
  Cartao,
  cores,
  decimal2,
  deGeoJson,
  LinhaInfo,
  lerNumero,
  MapaSatelite,
  NotaGps,
  Seletor,
  Tela,
  Texto,
  TituloSecao,
  Vazio,
  useNavegador,
} from '@agrointegra/mobile-comum';
import React, { useState } from 'react';
import { View } from 'react-native';

import { acharPorId, useApp, useGravacao, useRegistros } from '../estado';
import type { LeituraGps } from '../plataforma';
import { T } from '../textos';
import { NaoEncontrado } from './produtores';

/** UFs aceitas pela API. */
export const UFS = ['AC', 'AL', 'AP', 'AM', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MT', 'MS', 'MG', 'PA', 'PB', 'PR', 'PE', 'PI', 'RJ', 'RN', 'RS', 'RO', 'RR', 'SC', 'SP', 'SE', 'TO'];

export function TelaPropriedade({ id }: { id: string }) {
  const { abrir, voltar } = useNavegador();
  const p = acharPorId(useRegistros('property'), id);
  const feicoes = useRegistros('feature');
  if (!p) return <NaoEncontrado />;
  const c = p.coordinates as { latitude: number; longitude: number } | null | undefined;
  const perimetro = feicoes.find((f) => f.propertyId === id && f.type === 'PERIMETER' && !f.deletedAt);
  const contorno = perimetro ? deGeoJson(perimetro.geometry) : [];
  return (
    <Tela
      cabecalho={
        <Cabecalho
          titulo={p.name ?? T.propertyTitle}
          voltar={voltar}
          acoes={<Botao tipo="texto" texto={T.edit} onPress={() => abrir(`/propriedades/${id}/editar`)} testID="editar" />}
        />
      }
    >
      <Cartao>
        <LinhaInfo rotulo={T.propertyLocality} valor={p.locality} />
        <LinhaInfo rotulo={T.propertyArea} valor={p.areaHa == null ? null : `${p.areaHa} ha`} />
        <LinhaInfo rotulo={T.propertyActivity} valor={p.mainActivity} />
        <LinhaInfo rotulo={T.propertyAddress} valor={p.address} />
        <LinhaInfo rotulo={T.propertyCity} valor={p.city} />
        <LinhaInfo rotulo={T.propertyState} valor={p.state} />
      </Cartao>
      <TituloSecao>{T.propertyMap}</TituloSecao>
      {!c && !contorno.length ? (
        <Vazio texto={T.propertyNoCoords} />
      ) : (
        <>
          <MapaSatelite
            altura={280}
            contorno={contorno}
            marcador={c && !contorno.length ? { lat: c.latitude, lon: c.longitude } : undefined}
            zoomInicial={15}
            textoAtribuicao={T.mapAttribution}
          />
          <Texto tamanho={12} cor={cores.textoSuave} style={{ marginTop: 6 }}>{T.mapAttribution}</Texto>
        </>
      )}
      {perimetro?.areaHa != null ? (
        <Texto forte style={{ marginTop: 8 }}>{T.demarcadaArea(decimal2(Number(perimetro.areaHa)))}</Texto>
      ) : null}
      <Botao
        tipo="contorno"
        texto={perimetro ? T.demarcarEditar : T.demarcar}
        onPress={() => abrir(`/propriedades/${id}/demarcar`)}
        style={{ marginTop: 12 }}
        testID="demarcar"
      />
    </Tela>
  );
}

/** Cadastro (com produtor) ou edição (com id) de propriedade. */
export function TelaFormPropriedade({ id, produtorId }: { id?: string; produtorId?: string }) {
  const { escrita, envio, plataforma } = useApp();
  const { voltar } = useNavegador();
  const atual = acharPorId(useRegistros('property'), id);
  const novo = id == null;
  const coords = atual?.coordinates as { latitude: number; longitude: number } | undefined;
  const [nome, setNome] = useState<string>(atual?.name ?? '');
  const [area, setArea] = useState<string>(atual?.areaHa != null ? String(atual.areaHa) : '');
  const [localidade, setLocalidade] = useState<string>(atual?.locality ?? '');
  const [atividade, setAtividade] = useState<string>(atual?.mainActivity ?? '');
  const [endereco, setEndereco] = useState<string>(atual?.address ?? '');
  const [cidade, setCidade] = useState<string>(atual?.city ?? '');
  const [uf, setUf] = useState<string | null>(atual?.state ?? null);
  const [gps, setGps] = useState<LeituraGps | null>(coords ? { ...coords, accuracy: 0 } : null);
  const [lendoGps, setLendoGps] = useState(false);
  const [erros, setErros] = useState<Record<string, string | undefined>>({});
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);

  const lerGps = async () => {
    setLendoGps(true);
    const leitura = await plataforma.gps.ler();
    setLendoGps(false);
    if (leitura) {
      setGps(leitura);
      setErro(null);
    } else setErro(T.propertyGpsFail);
  };

  const gravar = useGravacao();
  const salvar = async () => {
    const n = lerNumero(area);
    const e = {
      nome: nome.trim() ? undefined : T.propertyNameRequired,
      area: n == null || n <= 0 ? T.propertyAreaInvalid : undefined,
      localidade: localidade.trim() ? undefined : T.propertyLocalityRequired,
    };
    setErros(e);
    if (e.nome || e.area || e.localidade) return;
    setSalvando(true);
    setErro(null);
    const dados = {
      name: nome,
      areaHa: n!,
      locality: localidade,
      mainActivity: atividade,
      address: endereco,
      city: cidade,
      state: uf,
      latitude: gps?.latitude ?? null,
      longitude: gps?.longitude ?? null,
    };
    try {
      const falha = await gravar(() => {
        if (novo) escrita.criarPropriedade({ producerId: produtorId!, ...dados });
        else if (atual) escrita.editarPropriedade(atual, dados);
      });
      if (falha) {
        setSalvando(false);
        setErro(falha);
        return;
      }
      void envio.enviarAgora();
      voltar();
    } catch {
      setSalvando(false);
      setErro(T.saveError);
    }
  };

  return (
    <Tela cabecalho={<Cabecalho titulo={novo ? T.propertyNew : T.propertyEdit} voltar={voltar} />}>
      <Campo rotulo={T.propertyName} valor={nome} aoMudar={setNome} max={120} erro={erros.nome} testID="nome" />
      <View style={{ height: 12 }} />
      <Campo rotulo={T.propertyArea} valor={area} aoMudar={setArea} teclado="decimal-pad" erro={erros.area} testID="area" />
      <View style={{ height: 12 }} />
      <Campo rotulo={T.propertyLocality} valor={localidade} aoMudar={setLocalidade} max={120} erro={erros.localidade} testID="localidade" />
      <View style={{ height: 12 }} />
      <Campo rotulo={T.propertyActivity} valor={atividade} aoMudar={setAtividade} max={120} />
      <View style={{ height: 12 }} />
      <Campo rotulo={T.propertyAddress} valor={endereco} aoMudar={setEndereco} max={160} />
      <View style={{ height: 12 }} />
      <Campo rotulo={T.propertyCity} valor={cidade} aoMudar={setCidade} max={80} />
      <View style={{ height: 12 }} />
      <Seletor<string | null>
        rotulo={T.propertyState}
        valor={uf}
        opcoes={[{ valor: null, rotulo: '—' }, ...UFS.map((u) => ({ valor: u, rotulo: u }))]}
        aoEscolher={setUf}
      />
      <Cartao style={{ marginTop: 16 }}>
        <Texto forte>{T.propertyCoords}</Texto>
        <Texto tamanho={15} cor={cores.textoSuave} style={{ marginTop: 6 }}>
          {gps ? `${gps.latitude.toFixed(6)}, ${gps.longitude.toFixed(6)}` : T.propertyNoCoords}
        </Texto>
        <NotaGps precisao={gps?.accuracy} />
        <Botao tipo="contorno" icone="my-location" texto={lendoGps ? T.loading : T.propertyGps} desativado={lendoGps} onPress={() => void lerGps()} style={{ marginTop: 10 }} testID="gps" />
      </Cartao>
      {erro ? <Texto cor={cores.erro} style={{ marginTop: 12 }}>{erro}</Texto> : null}
      <Botao texto={T.save} onPress={() => void salvar()} desativado={salvando || (!novo && !atual)} style={{ marginTop: 20 }} testID="salvar" />
    </Tela>
  );
}
