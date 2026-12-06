import * as Crypto from 'expo-crypto'
import * as SecureStore from 'expo-secure-store'
import { Platform } from 'react-native'
import { parse, send } from '@/api/http'
import type { Registration } from '@/api/generated/model'
import { APP_VERSION } from '@/config'

/**
 * Identidad del celular (§17.3): se registra una sola vez con el código QR que genera el panel.
 * El secreto solo vive en el almacenamiento seguro del sistema y acompaña el inicio de sesión
 * y la renovación, así un token robado no sirve desde otro aparato.
 */
export type DeviceIdentity = { deviceId: string; deviceSecret: string; folioPrefix: string; deviceCode: string }

const KEY = 'device-identity'
let cached: DeviceIdentity | null | undefined

export async function deviceIdentity(): Promise<DeviceIdentity | null> {
  if (cached !== undefined) return cached
  const raw = await SecureStore.getItemAsync(KEY)
  cached = raw ? (JSON.parse(raw) as DeviceIdentity) : null
  return cached
}

export async function deviceHeaders(): Promise<Record<string, string>> {
  const d = await deviceIdentity()
  return d ? { 'X-Device-Id': d.deviceId, 'X-Device-Secret': d.deviceSecret } : {}
}

/** Registra el celular con el código de un solo uso. El QR del panel trae solo el código. */
export async function registerDevice(code: string): Promise<DeviceIdentity> {
  const deviceId = Crypto.randomUUID()
  const response = await send(
    '/api/v1/devices/register',
    {
      method: 'POST',
      body: JSON.stringify({ code: code.trim(), deviceId, platform: Platform.OS === 'ios' ? 'IOS' : 'ANDROID', appVersion: APP_VERSION }),
    },
    null,
  )
  const r = await parse<Registration>(response)
  const identity: DeviceIdentity = { deviceId: r.deviceId ?? deviceId, deviceSecret: r.deviceSecret!, folioPrefix: r.folioPrefix!, deviceCode: r.deviceCode ?? '' }
  await SecureStore.setItemAsync(KEY, JSON.stringify(identity))
  cached = identity
  return identity
}

/** Olvida el registro (el panel bloqueó o retiró el celular). */
export async function forgetDevice() {
  await SecureStore.deleteItemAsync(KEY)
  cached = null
}
