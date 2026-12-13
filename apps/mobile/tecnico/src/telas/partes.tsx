// Peças usadas por várias telas do técnico: menu de baixo e botão da biometria.
import { Botao, cores, Icone, MenuDeBaixo, useNavegador } from '@agrointegra/mobile-comum';
import React from 'react';
import { Pressable, View } from 'react-native';

import { useFila } from '../estado';
import type { TipoBiometria } from '../plataforma';
import { T } from '../textos';
import { Texto } from '@agrointegra/mobile-comum';

export type Aba = 'agenda' | 'produtores' | 'solicitacoes' | 'pendencias';

export const ROTA_DA_ABA: Record<Aba, string> = {
  agenda: '/',
  produtores: '/produtores',
  solicitacoes: '/solicitacoes',
  pendencias: '/pendencias',
};

/** As quatro áreas principais, sempre no menu de baixo. Pendências mostra quantos registros não subiram. */
export function MenuPrincipal({ atual }: { atual: Aba }) {
  const { ir } = useNavegador();
  const pendentes = useFila().length;
  return (
    <MenuDeBaixo
      atual={atual}
      aoEscolher={(c) => ir(ROTA_DA_ABA[c as Aba])}
      itens={[
        { chave: 'agenda', rotulo: T.agendaTitle, icone: 'event-note' },
        { chave: 'produtores', rotulo: T.producersTitle, icone: 'people-alt' },
        { chave: 'solicitacoes', rotulo: T.requestsTitle, icone: 'assignment' },
        { chave: 'pendencias', rotulo: T.pendingTitle, icone: 'cloud-upload', selo: pendentes || undefined },
      ]}
    />
  );
}

export const textoBiometria = (t: TipoBiometria) =>
  T.biometricButton(t === 'fingerprint' || t === 'both', t === 'face' || t === 'both');

export function IconeBiometria({ tipo, tamanho = 24 }: { tipo: TipoBiometria; tamanho?: number }) {
  if (tipo === 'fingerprint') return <Icone nome="fingerprint" tamanho={tamanho} cor={cores.marca} />;
  if (tipo === 'face') return <Icone nome="face" tamanho={tamanho} cor={cores.marca} />;
  return (
    <View style={{ flexDirection: 'row', gap: 4 }}>
      <Icone nome="fingerprint" tamanho={tamanho} cor={cores.marca} />
      <Icone nome="face" tamanho={tamanho} cor={cores.marca} />
    </View>
  );
}

/** Botão "Entrar com a digital / o rosto". */
export function BotaoBiometria({ tipo, onPress, desativado }: { tipo: TipoBiometria; onPress: () => void; desativado?: boolean }) {
  return (
    <Pressable
      onPress={desativado ? undefined : onPress}
      accessibilityRole="button"
      accessibilityLabel={textoBiometria(tipo)}
      accessibilityState={{ disabled: !!desativado }}
      style={({ pressed }) => ({
        minHeight: 56,
        borderWidth: 1,
        borderColor: cores.linhaForte,
        borderRadius: 4,
        backgroundColor: cores.superficie,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 12,
        opacity: pressed || desativado ? 0.6 : 1,
      })}
    >
      <IconeBiometria tipo={tipo} />
      <Texto forte cor={cores.marca}>{textoBiometria(tipo)}</Texto>
    </Pressable>
  );
}

export { Botao };
