// Início: saudação, faixa de envio, lembretes, resumo, próxima visita, atalhos e avisos.
import {
  Botao,
  Cartao,
  cores,
  diaIso,
  FaixaStatus,
  fCurta,
  fLonga,
  LinhaInfo,
  LinhaLista,
  PainelLista,
  relativo,
  saudacao,
  Selo,
  solicitacaoFechada,
  somarDias,
  Tela,
  tamanhos,
  Texto,
  TituloSecao,
  Icone,
  useNavegador,
} from '@agrointegra/mobile-comum';
import React from 'react';
import { View } from 'react-native';

import { Col, primeiroNome } from '../dados/loja';
import { contarPendentes, eu } from '../dados/regras';
import { useApp, useLoja } from '../estado';
import { BotaoAvisos, MenuPrincipal, Topo } from './partes';

/** Faixa de envio, igual à do técnico: Sem conexão, Aguardando envio ou Enviado. */
export function FaixaEnvio() {
  const loja = useLoja();
  const { enviar } = useApp();
  const n = contarPendentes(loja);
  if (!loja.online()) {
    return (
      <FaixaStatus
        tipo="offline"
        detalhe={`Tudo fica salvo no celular e é enviado quando a internet voltar.${n > 0 ? ` ${n} aguardando envio.` : ''}`}
      />
    );
  }
  if (n > 0) {
    return (
      <FaixaStatus
        tipo="waiting"
        detalhe={`${n} ${n === 1 ? 'item sendo enviado' : 'itens sendo enviados'}.`}
        acao={<Botao tipo="texto" texto="Enviar agora" onPress={() => void enviar()} testID="enviar-agora" />}
      />
    );
  }
  return <FaixaStatus tipo="sent" detalhe="Tudo o que você fez já chegou à secretaria." />;
}

function Numero({ valor, rotulo, cor, onPress }: { valor: number; rotulo: string; cor: string; onPress: () => void }) {
  return (
    <Cartao onPress={onPress} style={{ flex: 1 }} rotuloAcessivel={`${rotulo}: ${valor}`}>
      <Texto forte tamanho={28} cor={cor}>{String(valor)}</Texto>
      <Texto tamanho={tamanhos.textoPequeno} cor={cores.textoSuave}>{rotulo}</Texto>
    </Cartao>
  );
}

export function TelaInicio() {
  const loja = useLoja();
  const { abrir, ir } = useNavegador();
  const hoje = diaIso();
  const amanha = diaIso(somarDias(1));
  const eventos = loja.todos(Col.events);
  const visitas = eventos
    .filter((e) => e.type === 'visit' && e.date >= hoje)
    .sort((a, b) => `${a.date}${a.time}`.localeCompare(`${b.date}${b.time}`));
  const proxima = visitas[0] ?? null;
  const lembretes = eventos.filter((e) => e.reminder === true && (e.date === hoje || e.date === amanha));
  const avisos = [...loja.todos(Col.notifications)].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const naoLidos = avisos.filter((n) => n.readAt == null).length;
  const abertas = loja.todos(Col.requests).filter((r) => !solicitacaoFechada(r.status));
  const apelido = primeiroNome(eu(loja).name);

  return (
    <Tela cabecalho={<Topo titulo="Início" acoes={<BotaoAvisos />} />} menu={<MenuPrincipal atual="inicio" />}>
      <Texto tamanho={tamanhos.textoTituloTela}>{`${saudacao()}, ${apelido}`}</Texto>
      <Texto cor={cores.textoSuave} style={{ marginTop: 2, marginBottom: 16 }}>{fLonga(new Date())}</Texto>
      <FaixaEnvio />
      {lembretes.map((r) => (
        <View key={r.id} style={{ marginTop: 8 }}>
          <FaixaStatus
            tipo="info"
            detalhe={`Lembrete ${relativo(r.date)}: ${r.title}, às ${r.time}`}
            acao={<Botao tipo="texto" texto="Ver" onPress={() => abrir('/agenda')} />}
          />
        </View>
      ))}
      <View style={{ flexDirection: 'row', gap: 8, marginTop: 12 }}>
        <Numero valor={abertas.length} rotulo="Solicitações abertas" cor={cores.marca} onPress={() => ir('/solicitacoes')} />
        <Numero valor={naoLidos} rotulo="Avisos novos" cor={cores.atencao} onPress={() => abrir('/avisos')} />
      </View>
      <TituloSecao>Próxima visita</TituloSecao>
      <Cartao>
        {proxima == null ? (
          <View style={{ gap: 8 }}>
            <Texto forte>Nenhuma visita agendada</Texto>
            <Botao tipo="contorno" texto="Pedir visita" onPress={() => abrir('/solicitacoes/nova')} />
          </View>
        ) : (
          <View style={{ gap: 4 }}>
            <Texto forte tamanho={tamanhos.textoDestaque}>{`${fLonga(proxima.date)} · ${proxima.time}`}</Texto>
            <LinhaInfo rotulo="Quando" valor={relativo(proxima.date)} />
            <LinhaInfo rotulo="Técnico" valor={proxima.technicianName ?? 'a definir'} />
            <LinhaInfo rotulo="Assunto" valor={String(proxima.title).replace('Visita técnica: ', '')} />
            <Botao
              tipo="contorno"
              texto="Ver detalhes"
              testID="ver-detalhes-visita"
              onPress={() => {
                const rid = proxima.requestId;
                abrir(rid && loja.porId(Col.requests, rid) ? `/solicitacoes/${rid}` : '/agenda');
              }}
            />
          </View>
        )}
      </Cartao>
      <Botao texto="Pedir visita técnica" style={{ marginTop: 16 }} onPress={() => abrir('/solicitacoes/nova')} testID="pedir-visita" />
      <TituloSecao>Atalhos</TituloSecao>
      <PainelLista>
        <LinhaLista titulo="Programas e benefícios" direita={<Icone nome="chevron-right" />} onPress={() => abrir('/programas')} testID="atalho-programas" />
        <LinhaLista titulo="Agenda" direita={<Icone nome="chevron-right" />} onPress={() => abrir('/agenda')} testID="atalho-agenda" />
        <LinhaLista titulo="Caderno do produtor" direita={<Icone nome="chevron-right" />} onPress={() => abrir('/caderno')} testID="atalho-caderno" />
        <LinhaLista titulo="Clima" direita={<Icone nome="chevron-right" />} onPress={() => abrir('/clima')} testID="atalho-clima" />
      </PainelLista>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <View style={{ flex: 1 }}>
          <TituloSecao>Avisos da secretaria</TituloSecao>
        </View>
        <Botao tipo="texto" texto="Ver todos" onPress={() => abrir('/avisos')} />
      </View>
      <PainelLista>
        {avisos.slice(0, 2).map((n) => (
          <LinhaLista
            key={n.id}
            titulo={n.title}
            subtitulo={`${fCurta(n.createdAt)} · ${n.body}`}
            direita={n.readAt == null ? <Selo texto="Novo" cor={cores.marca} /> : null}
            onPress={() => abrir('/avisos')}
          />
        ))}
      </PainelLista>
    </Tela>
  );
}
