// Esqueleto de tela: cabeçalho, conteúdo (com rolagem ou não), menu de baixo e botão flutuante.
import React, { ReactNode } from 'react';
import { KeyboardAvoidingView, RefreshControl, ScrollView, StyleProp, View, ViewStyle } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { cores } from './tema';

export function Tela({
  cabecalho,
  menu,
  flutuante,
  children,
  rolar = true,
  fundo = cores.fundo,
  aoPuxar,
  puxando = false,
  conteudo,
  testID,
}: {
  cabecalho?: ReactNode;
  menu?: ReactNode;
  flutuante?: ReactNode;
  children: ReactNode;
  /** false: o conteúdo cuida da própria rolagem (listas longas). */
  rolar?: boolean;
  fundo?: string;
  /** Puxar a tela para baixo para atualizar. */
  aoPuxar?: () => void;
  puxando?: boolean;
  conteudo?: StyleProp<ViewStyle>;
  testID?: string;
}) {
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: cores.superficie }} edges={['top', 'bottom', 'left', 'right']} testID={testID}>
      {cabecalho}
      <KeyboardAvoidingView style={{ flex: 1, backgroundColor: fundo }} behavior="height">
        {rolar ? (
          <ScrollView
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={[{ padding: 16, paddingBottom: flutuante ? 96 : 32 }, conteudo]}
            refreshControl={
              aoPuxar ? <RefreshControl refreshing={puxando} onRefresh={aoPuxar} colors={[cores.marca]} /> : undefined
            }
          >
            {children}
          </ScrollView>
        ) : (
          <View style={{ flex: 1 }}>{children}</View>
        )}
        {flutuante}
      </KeyboardAvoidingView>
      {menu}
    </SafeAreaView>
  );
}
