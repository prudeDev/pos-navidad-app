import * as SecureStore from 'expo-secure-store'

/**
 * URL del API. La fija el build (EXPO_PUBLIC_API_URL). En los builds de desarrollo se puede
 * cambiar en la pantalla de registro para apuntar a la computadora de desarrollo.
 */
const BUILT_IN = process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:8080'
const OVERRIDE_KEY = 'api-url'
let cached: string | null = null

export async function apiUrl(): Promise<string> {
  if (cached) return cached
  cached = (__DEV__ ? await SecureStore.getItemAsync(OVERRIDE_KEY) : null) ?? BUILT_IN
  return cached
}

export async function setApiUrl(url: string) {
  const clean = url.trim().replace(/\/+$/, '')
  await SecureStore.setItemAsync(OVERRIDE_KEY, clean)
  cached = clean
}

export const canChangeApiUrl = __DEV__

export const APP_VERSION = '0.1.0'
