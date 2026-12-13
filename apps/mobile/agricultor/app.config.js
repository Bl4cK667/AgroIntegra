// Configuração do app no celular (nome, ícone, permissões). Nada de senha ou chave aqui.
// EXPO_PUBLIC_TESTE_HTTP=true libera endereço sem cadeado (http://), só para testar com a API do PC no Wi-Fi.
const testeHttp = process.env.EXPO_PUBLIC_TESTE_HTTP === 'true';

module.exports = {
  expo: {
    name: 'AgroIntegra Produtor',
    slug: 'agrointegra-agricultor',
    version: '2.0.0',
    orientation: 'portrait',
    icon: './assets/icone.png',
    android: {
      package: 'br.com.integratech.agrointegra.produtor',
      versionCode: 200,
      adaptiveIcon: { foregroundImage: './assets/icone-frente.png', backgroundColor: '#FFFFFF' },
      allowBackup: false,
      blockedPermissions: ['android.permission.READ_EXTERNAL_STORAGE', 'android.permission.WRITE_EXTERNAL_STORAGE', 'android.permission.SYSTEM_ALERT_WINDOW'],
    },
    plugins: [
      ['expo-splash-screen', { image: './assets/logo.png', imageWidth: 220, backgroundColor: '#FFFFFF' }],
      ['expo-location', { locationWhenInUsePermission: 'Para marcar onde fica a propriedade.' }],
      ['expo-image-picker', { cameraPermission: 'Para tirar fotos da visita e dos documentos.', photosPermission: 'Para escolher fotos da galeria.', microphonePermission: false }],
      ['expo-local-authentication', { faceIDPermission: 'Para entrar com o rosto.' }],
      'expo-secure-store',
      'expo-font',
      ['expo-audio', { microphonePermission: 'Para gravar áudio explicando o problema.' }],
      [
        'expo-build-properties',
        {
          android: {
            buildArchs: ['armeabi-v7a', 'arm64-v8a'],
            enableMinifyInReleaseBuilds: true,
            enableShrinkResourcesInReleaseBuilds: true,
            usesCleartextTraffic: testeHttp,
          },
        },
      ],
    ],
  },
};
