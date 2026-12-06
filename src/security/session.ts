import * as SecureStore from 'expo-secure-store'
import { create } from 'zustand'
import type { UserProfile } from '@/api/generated/model'
import { ApiError, OfflineError, parse, send } from '@/api/http'
import { deviceHeaders } from './device'

/**
 * Sesión del vendedor (§17.3). El access token (15 min) vive solo en memoria; el refresh token
 * rota en cada uso y se guarda en el almacenamiento seguro. Sin internet se conserva el último
 * perfil para seguir vendiendo; el servidor vuelve a validar todo al sincronizar.
 */
type SessionResponse = { accessToken: string; accessTokenExpiresAt: string; refreshToken: string; sessionExpiresAt: string; user: UserProfile }

type State = {
  status: 'loading' | 'signed-out' | 'online' | 'offline'
  user: UserProfile | null
}

const REFRESH_KEY = 'refresh-token'
const USER_KEY = 'session-user'

let accessToken: string | null = null
let expiresAt = 0
let refreshing: Promise<boolean> | null = null
let renewTimer: ReturnType<typeof setTimeout> | undefined

export const useSession = create<State>(() => ({ status: 'loading', user: null }))

async function accept(r: SessionResponse, response: Response) {
  // El vencimiento se pasa a la hora del celular con la del servidor: el reloj local puede estar mal.
  const serverNow = Date.parse(response.headers.get('Date') ?? '')
  const ttl = Date.parse(r.accessTokenExpiresAt) - (Number.isNaN(serverNow) ? Date.now() : serverNow)
  accessToken = r.accessToken
  expiresAt = Date.now() + ttl
  await SecureStore.setItemAsync(REFRESH_KEY, r.refreshToken)
  await SecureStore.setItemAsync(USER_KEY, JSON.stringify(r.user))
  clearTimeout(renewTimer)
  renewTimer = setTimeout(() => void session.refresh(), Math.max(ttl - 60_000, 5_000))
  useSession.setState({ status: 'online', user: r.user })
}

async function clear() {
  accessToken = null
  expiresAt = 0
  clearTimeout(renewTimer)
  await SecureStore.deleteItemAsync(REFRESH_KEY)
  await SecureStore.deleteItemAsync(USER_KEY)
  useSession.setState({ status: 'signed-out', user: null })
}

export const session = {
  accessToken: () => (accessToken && Date.now() < expiresAt ? accessToken : null),

  /** Devuelve el error del API si no se pudo entrar. */
  async login(username: string, password: string): Promise<ApiError | null> {
    const response = await send('/api/v1/auth/login', { method: 'POST', body: JSON.stringify({ username, password }), headers: await deviceHeaders() }, null)
    if (!response.ok) return new ApiError(response.status, (await response.json().catch(() => ({}))) as Record<string, unknown>)
    await accept(await parse<SessionResponse>(response.clone()), response)
    return null
  },

  /** Renueva con el refresh token; varias llamadas a la vez comparten una sola petición. */
  refresh(): Promise<boolean> {
    refreshing ??= (async () => {
      const refreshToken = await SecureStore.getItemAsync(REFRESH_KEY)
      if (!refreshToken) return false
      try {
        const response = await send('/api/v1/auth/refresh', { method: 'POST', body: JSON.stringify({ refreshToken }), headers: await deviceHeaders() }, null)
        if (!response.ok) {
          await clear()
          return false
        }
        await accept(await parse<SessionResponse>(response.clone()), response)
        return true
      } catch (e) {
        // Sin conexión la sesión sigue: se vende offline y se renueva al volver la red.
        if (e instanceof OfflineError) useSession.setState({ status: 'offline' })
        return false
      }
    })().finally(() => {
      refreshing = null
    })
    return refreshing
  },

  /** Al abrir la app: renueva si hay conexión; si no, entra con el último perfil guardado. */
  async restore() {
    const refreshToken = await SecureStore.getItemAsync(REFRESH_KEY)
    if (!refreshToken) return useSession.setState({ status: 'signed-out', user: null })
    if (await session.refresh()) return
    const user = await SecureStore.getItemAsync(USER_KEY)
    if (useSession.getState().status === 'offline' && user) useSession.setState({ user: JSON.parse(user) as UserProfile })
    else await clear()
  },

  async logout() {
    const refreshToken = await SecureStore.getItemAsync(REFRESH_KEY)
    if (refreshToken) await send('/api/v1/auth/logout', { method: 'POST', body: JSON.stringify({ refreshToken }) }, null).catch(() => undefined)
    await clear()
  },

  /** El servidor rechazó la sesión (revocada, usuario desactivado o celular bloqueado). */
  expire() {
    void clear()
  },

  can(permission: string) {
    return useSession.getState().user?.permissions?.includes(permission) ?? false
  },
}
