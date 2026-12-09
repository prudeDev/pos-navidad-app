import { dec, type DecInput, toAmount } from '@/domain/money'

/**
 * Importes rápidos para "¿Con cuánto paga?": lo que falta redondeado hacia arriba a 50 y a 100, cien más,
 * a 500, quinientos más y el siguiente millar. Sin repetir, de menor a mayor y sin el importe exacto (ese tiene su propio botón).
 */
export function cashSuggestions(due: DecInput, count = 3): string[] {
  const amount = dec(due)
  if (amount.lte(0)) return []
  const up = (step: number) => amount.div(step).ceil().times(step)
  const candidates = [up(50), up(100), up(100).plus(100), up(500), up(500).plus(500), amount.div(1000).floor().plus(1).times(1000)]
  const values = [...new Set(candidates.filter((c) => c.gt(amount)).map((c) => toAmount(c)))]
  return values.sort((a, b) => Number(a) - Number(b)).slice(0, count)
}
