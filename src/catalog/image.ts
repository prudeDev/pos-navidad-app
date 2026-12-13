import { useQuery } from '@tanstack/react-query'
import { apiUrl } from '@/config'

/** Dirección completa de la foto del producto; la URL cambia con cada foto, así la caché nunca queda vieja. */
export function useImageUri(path: string | null | undefined): string | null {
  const base = useQuery({ queryKey: ['api-url'], queryFn: apiUrl, staleTime: Infinity })
  if (!path || !base.data) return null
  return /^https?:\/\//.test(path) ? path : `${base.data}${path}`
}
