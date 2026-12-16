// Recursos do Android para o app do técnico (Keystore, SQLite criptografado, digital/rosto,
// GPS, câmera e galeria, internet). Só é carregado no celular, nunca nos testes.
import NetInfo from '@react-native-community/netinfo';
import * as Crypto from 'expo-crypto';
import { Directory, File, Paths } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import * as LocalAuthentication from 'expo-local-authentication';
import * as Location from 'expo-location';
import * as SecureStore from 'expo-secure-store';
import * as SQLite from 'expo-sqlite';

import { paraHex } from '@agrointegra/mobile-comum';
import type { Disco } from './dados/banco';
import type { Cofre, Plataforma, TipoBiometria } from './plataforma';
import { MAX_BYTES_FOTO } from './plataforma';

const cofre: Cofre = {
  ler: (k) => SecureStore.getItemAsync(k),
  gravar: (k, v) => SecureStore.setItemAsync(k, v),
  apagar: (k) => SecureStore.deleteItemAsync(k),
};

const CHAVE_BANCO = 'agrointegra.db_key.v1';

/** Banco criptografado (SQLCipher). A chave fica só no Keystore e é aplicada logo ao abrir. */
async function abrirDisco(c: Cofre): Promise<Disco> {
  let chave = await c.ler(CHAVE_BANCO);
  if (!chave || chave.length !== 64) {
    chave = paraHex(Crypto.getRandomBytes(32));
    await c.gravar(CHAVE_BANCO, chave);
  }
  const db = await SQLite.openDatabaseAsync('agrointegra.db');
  await db.execAsync(`PRAGMA key = "x'${chave}'";`);
  await db.execAsync('CREATE TABLE IF NOT EXISTS tabelas (chave TEXT PRIMARY KEY NOT NULL, valor TEXT NOT NULL);');
  return {
    async ler(k) {
      const linha = await db.getFirstAsync<{ valor: string }>('SELECT valor FROM tabelas WHERE chave = ?', k);
      return linha?.valor ?? null;
    },
    // Transação na mesma conexão (a "exclusiva" abriria outra conexão, sem a chave do SQLCipher).
    // Não há gravação concorrente: o Banco grava uma vez por vez, em fila.
    async gravarJuntos(pares) {
      await db.withTransactionAsync(async () => {
        for (const [k, v] of pares) await db.runAsync('INSERT OR REPLACE INTO tabelas (chave, valor) VALUES (?, ?)', k, v);
      });
    },
  };
}

const biometria = {
  async tipo(): Promise<TipoBiometria> {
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
  async confirmar(motivo: string) {
    try {
      const r = await LocalAuthentication.authenticateAsync({
        promptMessage: motivo,
        cancelLabel: 'Cancelar',
        disableDeviceFallback: true,
        biometricsSecurityLevel: 'strong',
      });
      return r.success;
    } catch {
      return false;
    }
  },
};

const gps = {
  async ler() {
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
};

const pastaFotos = () => {
  const d = new Directory(Paths.document, 'visit_photos');
  if (!d.exists) d.create({ intermediates: true });
  return d;
};

const fotos = {
  /** Escolhe, reduz para no máximo 1600 px e comprime até caber em 2 MB. */
  async escolher(origem: 'galeria' | 'camera') {
    try {
      if (origem === 'camera') {
        const p = await ImagePicker.requestCameraPermissionsAsync();
        if (!p.granted) return null;
      }
      const r =
        origem === 'camera'
          ? await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 1 })
          : await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1 });
      if (r.canceled || !r.assets?.length) return null;
      const a = r.assets[0];
      const maior = Math.max(a.width ?? 0, a.height ?? 0);
      let qualidade = 0.75;
      let destino: File | null = null;
      while (qualidade >= 0.4) {
        const ctx = ImageManipulator.manipulate(a.uri);
        if (maior > 1600) ctx.resize((a.width ?? 0) >= (a.height ?? 0) ? { width: 1600 } : { height: 1600 });
        const img = await ctx.renderAsync();
        const salvo = await img.saveAsync({ compress: qualidade, format: SaveFormat.JPEG });
        destino = new File(salvo.uri);
        if ((destino.size ?? 0) <= MAX_BYTES_FOTO) break;
        qualidade -= 0.15;
      }
      if (!destino) return null;
      const final = new File(pastaFotos(), `${Crypto.randomUUID()}.jpg`);
      destino.move(final);
      return final.uri;
    } catch {
      return null;
    }
  },
  async apagar(caminho: string) {
    try {
      const f = new File(caminho);
      if (f.exists) f.delete();
    } catch {
      // Já não existe.
    }
  },
  async lerDataUrl(caminho: string) {
    const f = new File(caminho);
    if (!f.exists) throw new Error('A foto não está mais no aparelho.');
    return `data:image/jpeg;base64,${await f.base64()}`;
  },
};

export const plataformaCelular: Plataforma = {
  cofre,
  abrirDisco,
  biometria,
  gps,
  fotos,
  buscar: (...args) => fetch(...args),
  novoId: () => Crypto.randomUUID(),
  bytesAleatorios: (n) => Crypto.getRandomBytes(n),
  aoVoltarInternet(fn) {
    let conectado: boolean | null = null;
    return NetInfo.addEventListener((s) => {
      const agora = !!s.isConnected;
      if (agora && conectado === false) fn();
      conectado = agora;
    });
  },
};
