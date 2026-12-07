import * as Sentry from '@sentry/react-native'
import { APP_VERSION } from '@/config'
import { scrub, stripQuery } from './scrub'

/**
 * Errores de la app en Sentry (§17.10). Sin `EXPO_PUBLIC_SENTRY_DSN` no se envía nada, y en
 * desarrollo tampoco. No se guardan datos personales: solo el id del usuario y el código del celular.
 */
const dsn = process.env.EXPO_PUBLIC_SENTRY_DSN

export const monitoringEnabled = !!dsn && !__DEV__

export function initMonitoring() {
  if (!monitoringEnabled) return
  Sentry.init({
    dsn,
    release: `pos-navidad-app@${APP_VERSION}`,
    environment: process.env.EXPO_PUBLIC_SENTRY_ENVIRONMENT ?? 'production',
    sendDefaultPii: false,
    tracesSampleRate: 0.1,
    // Los console.* pueden llevar cualquier dato; no se mandan como breadcrumbs.
    integrations: (defaults) => defaults.filter((i) => i.name !== 'Console'),
    beforeSend(event) {
      if (event.request) {
        event.request.data = undefined
        event.request.cookies = undefined
        event.request.headers = undefined
        if (event.request.url) event.request.url = stripQuery(event.request.url)
      }
      if (event.user) event.user = { id: event.user.id }
      event.extra = scrub(event.extra)
      event.contexts = scrub(event.contexts)
      return event
    },
    beforeBreadcrumb(crumb) {
      if (crumb.data?.url && typeof crumb.data.url === 'string') crumb.data.url = stripQuery(crumb.data.url)
      crumb.data = scrub(crumb.data)
      return crumb
    },
  })
}

export function identify(user: { id?: string } | null, deviceCode?: string | null) {
  if (!monitoringEnabled) return
  Sentry.setUser(user?.id ? { id: user.id } : null)
  Sentry.setTag('device', deviceCode ?? 'sin-registrar')
}

export const wrap = Sentry.wrap
export const captureException = (e: unknown) => monitoringEnabled && Sentry.captureException(e)
