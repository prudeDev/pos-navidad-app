import { eq } from 'drizzle-orm'
import { Platform } from 'react-native'
import { create } from 'zustand'
import { PinHash } from '../../modules/pin-hash'
import { db } from '@/db/client'
import { getValue, KEYS, setValue } from '@/db/kv'
import { offlineUsers } from '@/db/schema'
import { verifyPin } from './pin'
import { session, useSession } from './session'

/**
 * Bloqueo de la app (§17.6 y §11.8): al abrirla con una sesión guardada, tras unos minutos sin
 * uso y al volver de segundo plano. Se desbloquea con el PIN personal, que se verifica en el
 * celular contra su hash Argon2id, o con la contraseña si hay conexión. Tras 5 PIN incorrectos
 * solo se acepta la contraseña.
 */
export const MAX_PIN_FAILURES = 5
/** Margen para no bloquear por abrir un momento las notificaciones o la cámara del sistema. */
export const BACKGROUND_GRACE_MS = 30_000

/** El PIN se verifica en nativo: en JavaScript Argon2id con 64 MB tardaría demasiado. */
export const pinAvailable = Platform.OS === 'android' && PinHash != null

type LockState = { locked: boolean; failures: number }

// Empieza bloqueada: si `restore` recupera una sesión, se pide el PIN antes de mostrar nada.
export const useLock = create<LockState>(() => ({ locked: true, failures: 0 }))

export class UnlockError extends Error {}

async function loadFailures() {
  const failures = (await getValue<number>(KEYS.pinFailures)) ?? 0
  useLock.setState({ failures })
  return failures
}

async function setFailures(failures: number) {
  await setValue(KEYS.pinFailures, failures)
  useLock.setState({ failures })
}

export const lock = {
  lock() {
    if (useSession.getState().user) useLock.setState({ locked: true })
  },

  /** Tras entrar con contraseña no se pide el PIN. */
  async unlocked() {
    await setFailures(0)
    useLock.setState({ locked: false })
  },

  /** Hash del PIN del usuario actual, de los usuarios que el servidor vinculó al celular. */
  async pinHash(): Promise<string | null> {
    const id = useSession.getState().user?.id
    if (!id) return null
    const row = await db().select({ pinHash: offlineUsers.pinHash }).from(offlineUsers).where(eq(offlineUsers.id, id)).get()
    return row?.pinHash ?? null
  },

  async unlockWithPin(pin: string) {
    if (!pinAvailable) throw new UnlockError('En este celular se desbloquea con la contraseña.')
    if ((await loadFailures()) >= MAX_PIN_FAILURES) throw new UnlockError('Demasiados intentos: entra con tu contraseña.')
    const hash = await lock.pinHash()
    if (!hash) throw new UnlockError('Todavía no tienes PIN en este celular: entra con tu contraseña.')
    if (await verifyPin(pin, hash, PinHash!.argon2id)) return lock.unlocked()
    const failures = useLock.getState().failures + 1
    await setFailures(failures)
    throw new UnlockError(failures >= MAX_PIN_FAILURES ? 'Demasiados intentos: entra con tu contraseña.' : `PIN incorrecto. Te quedan ${MAX_PIN_FAILURES - failures} intentos.`)
  },

  /** Con conexión: vuelve a iniciar sesión, lo que además renueva la sesión de 24 horas. */
  async unlockWithPassword(password: string) {
    const username = useSession.getState().user?.username
    if (!username) throw new UnlockError('No hay sesión.')
    const failure = await session.login(username, password)
    if (failure) throw new UnlockError(failure.code === 'INVALID_CREDENTIALS' ? 'Contraseña incorrecta.' : failure.message)
    await lock.unlocked()
  },
}
