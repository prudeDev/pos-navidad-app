import { apiUrl } from '@/config'
import { session } from '@/security/session'

/** Error del API en formato Problem Details; `code` es estable y `detail` viene en español. */
export class ApiError extends Error {
  readonly status: number
  readonly code: string
  readonly body: Record<string, unknown>

  constructor(status: number, body: Record<string, unknown>) {
    super(typeof body.detail === 'string' ? body.detail : `Error ${status}`)
    this.status = status
    this.code = typeof body.code === 'string' ? body.code : `HTTP_${status}`
    this.body = body
  }
}

/** Sin respuesta del servidor (sin internet, servidor caído o tiempo agotado). */
export class OfflineError extends Error {
  constructor(cause?: unknown) {
    super('No hay conexión con el servidor.')
    this.cause = cause
  }
}

const TIMEOUT_MS = 20_000

export async function send(path: string, init: RequestInit = {}, token = session.accessToken()): Promise<Response> {
  const headers = new Headers(init.headers)
  if (token) headers.set('Authorization', `Bearer ${token}`)
  if (init.body && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json')
  const timeout = AbortSignal.timeout(TIMEOUT_MS)
  const signal = init.signal ? AbortSignal.any([init.signal, timeout]) : timeout
  try {
    return await fetch(`${await apiUrl()}${path}`, { ...init, headers, signal })
  } catch (e) {
    if (init.signal?.aborted) throw e
    throw new OfflineError(e)
  }
}

export async function parse<T>(response: Response): Promise<T> {
  const text = response.status === 204 ? '' : await response.text()
  const body = text ? (JSON.parse(text) as unknown) : undefined
  if (!response.ok) throw new ApiError(response.status, (body as Record<string, unknown>) ?? {})
  return body as T
}

/** Cliente que usa el código de Orval: agrega el token y, si expiró, lo renueva una vez. */
export async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  let response = await send(path, init)
  if (response.status === 401 && !path.includes('/auth/')) {
    if (await session.refresh()) response = await send(path, init)
    else session.expire()
  }
  return parse<T>(response)
}

export function errorMessage(error: unknown): string {
  if (error instanceof ApiError || error instanceof OfflineError) return error.message
  return 'Ocurrió un error inesperado.'
}

/**
 * Sube un archivo del celular (por ejemplo, la foto de un producto) como multipart en el campo `file`.
 * Va por XMLHttpRequest porque el fetch de Expo no acepta partes `{ uri }` en un FormData.
 */
export async function uploadFile(path: string, uri: string, type: string, method = 'PUT'): Promise<unknown> {
  const url = `${await apiUrl()}${path}`
  const attempt = (token: string | null) =>
    new Promise<{ status: number; text: string }>((resolve, reject) => {
      const form = new FormData()
      form.append('file', { uri, name: uri.split('/').pop() || 'archivo', type } as unknown as Blob)
      const xhr = new XMLHttpRequest()
      xhr.open(method, url)
      if (token) xhr.setRequestHeader('Authorization', `Bearer ${token}`)
      xhr.timeout = 60_000
      xhr.onload = () => resolve({ status: xhr.status, text: xhr.responseText })
      xhr.onerror = () => reject(new OfflineError())
      xhr.ontimeout = () => reject(new OfflineError())
      xhr.send(form)
    })
  let r = await attempt(session.accessToken())
  if (r.status === 401 && (await session.refresh())) r = await attempt(session.accessToken())
  const body = r.text ? (JSON.parse(r.text) as unknown) : undefined
  if (r.status < 200 || r.status >= 300) throw new ApiError(r.status, (body as Record<string, unknown>) ?? {})
  return body
}
