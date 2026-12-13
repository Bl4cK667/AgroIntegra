// Recursos do Android para o app do agricultor. Só é carregado no celular, nunca nos testes.
import NetInfo from '@react-native-community/netinfo';
import * as Crypto from 'expo-crypto';
import {
  AudioPlayer,
  createAudioPlayer,
  RecordingPresets,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
} from 'expo-audio';
// O gravador sem "hook" (o app grava a partir de um botão, fora do ciclo da tela).
import AudioModule from 'expo-audio/build/AudioModule';
import type { AudioRecorder } from 'expo-audio/build/AudioModule.types';
import { createRecordingOptions } from 'expo-audio/build/utils/options';
import { Directory, File, Paths } from 'expo-file-system';
import * as ImagePicker from 'expo-image-picker';
import * as LocalAuthentication from 'expo-local-authentication';
import * as Location from 'expo-location';
import * as Sharing from 'expo-sharing';
import * as Speech from 'expo-speech';
import { Linking, Share } from 'react-native';

import type { Aparelho, TipoBiometria } from './aparelho';
import { Arquivo } from './dados/loja';

const pasta = (nome: string) => {
  const d = new Directory(Paths.document, nome);
  if (!d.exists) d.create({ intermediates: true });
  return d;
};

/** Arquivo dos dados (o mesmo nome do app antigo), gravado de forma segura: primeiro numa cópia. */
export function arquivoDoCelular(): Arquivo {
  const final = new File(Paths.document, 'agrointegra-agricultor.json');
  return {
    async ler() {
      return final.exists ? await final.text() : null;
    },
    async gravar(texto) {
      const tmp = new File(Paths.document, 'agrointegra-agricultor.json.tmp');
      if (tmp.exists) tmp.delete();
      tmp.create();
      tmp.write(texto);
      if (final.exists) final.delete();
      tmp.move(final);
    },
  };
}

let gravador: AudioRecorder | null = null;
let tocador: AudioPlayer | null = null;

export const aparelhoCelular: Aparelho = {
  async tipoBiometria(): Promise<TipoBiometria> {
    try {
      if (!(await LocalAuthentication.hasHardwareAsync()) || !(await LocalAuthentication.isEnrolledAsync())) return 'none';
      const tipos = await LocalAuthentication.supportedAuthenticationTypesAsync();
      const digital = tipos.includes(LocalAuthentication.AuthenticationType.FINGERPRINT);
      const rosto = tipos.includes(LocalAuthentication.AuthenticationType.FACIAL_RECOGNITION);
      if (digital && rosto) return 'both';
      if (rosto) return 'face';
      if (digital) return 'fingerprint';
      return 'both';
    } catch {
      return 'none';
    }
  },

  async confirmar(motivo) {
    try {
      const r = await LocalAuthentication.authenticateAsync({ promptMessage: motivo, cancelLabel: 'Cancelar', disableDeviceFallback: true });
      return r.success;
    } catch {
      return false;
    }
  },

  async lerGps() {
    try {
      if (!(await Location.hasServicesEnabledAsync())) return null;
      let { status } = await Location.getForegroundPermissionsAsync();
      if (status !== 'granted') status = (await Location.requestForegroundPermissionsAsync()).status;
      if (status !== 'granted') return null;
      const p = await Promise.race([
        Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High }),
        new Promise<null>((r) => setTimeout(() => r(null), 20000)),
      ]);
      if (!p) return null;
      return { latitude: p.coords.latitude, longitude: p.coords.longitude, accuracy: p.coords.accuracy ?? 0 };
    } catch {
      return null;
    }
  },

  async escolherFoto(camera) {
    try {
      if (camera && !(await ImagePicker.requestCameraPermissionsAsync()).granted) return null;
      const op: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 0.75 };
      const r = camera ? await ImagePicker.launchCameraAsync(op) : await ImagePicker.launchImageLibraryAsync(op);
      if (r.canceled || !r.assets?.length) return null;
      const destino = new File(pasta('fotos'), `${Crypto.randomUUID()}.jpg`);
      new File(r.assets[0].uri).copy(destino);
      return destino.uri;
    } catch {
      return null;
    }
  },

  async comecarGravacao() {
    try {
      if (!(await requestRecordingPermissionsAsync()).granted) return false;
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      gravador = new AudioModule.AudioRecorder(createRecordingOptions(RecordingPresets.HIGH_QUALITY));
      await gravador.prepareToRecordAsync();
      gravador.record();
      return true;
    } catch {
      return false;
    }
  },

  async pararGravacao() {
    try {
      if (!gravador) return null;
      await gravador.stop();
      const origem = gravador.uri;
      gravador.release();
      gravador = null;
      await setAudioModeAsync({ allowsRecording: false });
      if (!origem) return null;
      const destino = new File(pasta('audios'), `${Crypto.randomUUID()}.m4a`);
      new File(origem).move(destino);
      return destino.uri;
    } catch {
      return null;
    }
  },

  async tocar(caminho) {
    try {
      tocador?.remove();
      tocador = createAudioPlayer(caminho);
      tocador.play();
    } catch {
      // Arquivo sumiu: nada a tocar.
    }
  },

  async pararDeTocar() {
    try {
      tocador?.pause();
    } catch {
      // nada
    }
  },

  async falar(texto) {
    try {
      await Speech.stop();
      Speech.speak(texto, { language: 'pt-BR', rate: 0.9 });
    } catch {
      // Celular sem voz em português.
    }
  },

  async pararDeFalar() {
    try {
      await Speech.stop();
    } catch {
      // nada
    }
  },

  async abrirLink(url) {
    try {
      await Linking.openURL(url);
      return true;
    } catch {
      return false;
    }
  },

  async compartilharTexto(assunto, texto) {
    await Share.share({ message: texto, title: assunto });
  },

  async compartilharArquivo(nome, conteudo) {
    const f = new File(Paths.cache, nome);
    if (f.exists) f.delete();
    f.create();
    f.write(conteudo);
    if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(f.uri, { mimeType: 'text/plain', dialogTitle: nome });
    else await Share.share({ message: conteudo, title: nome });
  },

  async temRede() {
    try {
      const s = await NetInfo.fetch();
      return s.isConnected !== false;
    } catch {
      return true;
    }
  },

  aoMudarRede(fn) {
    return NetInfo.addEventListener((s) => fn(s.isConnected !== false));
  },

  buscar: (...a) => fetch(...a),
  novoId: () => Crypto.randomUUID(),
};
