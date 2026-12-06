import { drizzle } from 'drizzle-orm/expo-sqlite'
import * as Crypto from 'expo-crypto'
import * as SecureStore from 'expo-secure-store'
import { openDatabaseSync, type SQLiteDatabase } from 'expo-sqlite'
import * as schema from './schema'

/**
 * Abre la base local cifrada (§17.6). La llave es aleatoria, se crea la primera vez y solo vive
 * en el almacenamiento seguro del sistema. Si el build no trae SQLCipher, `PRAGMA key` no hace
 * nada y los datos quedarían en claro: en ese caso la app se niega a abrir la base.
 */
const KEY_NAME = 'db-key'
const FILE = 'pos-navidad.db'

async function databaseKey(): Promise<string> {
  const existing = await SecureStore.getItemAsync(KEY_NAME)
  if (existing) return existing
  const bytes = Crypto.getRandomBytes(32)
  const key = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
  await SecureStore.setItemAsync(KEY_NAME, key, { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY })
  return key
}

function open(key: string): SQLiteDatabase {
  const sqlite = openDatabaseSync(FILE, { enableChangeListener: true })
  // La llave en hexadecimal ("x'…'") evita la derivación PBKDF2 en cada apertura.
  sqlite.execSync(`PRAGMA key = "x'${key}'"`)
  const cipher = sqlite.getFirstSync<{ cipher_version: string }>('PRAGMA cipher_version')
  if (!cipher?.cipher_version) {
    sqlite.closeSync()
    throw new Error('Este build no incluye SQLCipher: la base local no estaría cifrada.')
  }
  sqlite.execSync('PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL;')
  return sqlite
}

export type Database = ReturnType<typeof drizzle<typeof schema>>
let instance: Database | null = null

export async function openDatabase(): Promise<Database> {
  instance ??= drizzle(open(await databaseKey()), { schema })
  return instance
}

/** La base ya abierta (después de que el layout raíz terminó de prepararla). */
export function db(): Database {
  if (!instance) throw new Error('La base local todavía no está abierta')
  return instance
}
