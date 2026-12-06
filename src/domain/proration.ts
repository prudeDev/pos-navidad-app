import { type Dec, type DecInput, D, dec, requireAmount } from './money'

/**
 * Prorrateo del descuento general por mayor residuo (§12.1.1), en centavos enteros:
 * cada partida recibe su parte truncada y los centavos que faltan van, uno a uno, a los mayores
 * residuos; si empatan, primero la partida anterior. La suma es exactamente el descuento.
 */
export function largestRemainder(amount: DecInput, lineTotals: DecInput[]): Dec[] {
  if (lineTotals.length === 0) throw new RangeError('No hay partidas entre las cuales prorratear')
  const cents = (v: DecInput) => BigInt(requireAmount(v).times(100).toFixed(0))
  const amountCents = cents(amount)
  const weights = lineTotals.map(cents)
  if (amountCents < 0n || weights.some((w) => w < 0n)) throw new RangeError('El importe y las partidas no pueden ser negativos')
  const total = weights.reduce((a, b) => a + b, 0n)
  if (amountCents > total) throw new RangeError(`El importe a prorratear (${dec(amount).toFixed(2)}) excede la suma de las partidas`)
  if (amountCents === 0n) return weights.map(() => new D(0))

  const shares = weights.map((w) => (amountCents * w) / total)
  const remainders = weights.map((w) => (amountCents * w) % total)
  let missing = amountCents - shares.reduce((a, b) => a + b, 0n)
  const order = weights.map((_, i) => i).sort((a, b) => (remainders[b]! > remainders[a]! ? 1 : remainders[b]! < remainders[a]! ? -1 : a - b))
  for (const i of order) {
    if (missing === 0n) break
    shares[i] = shares[i]! + 1n
    missing -= 1n
  }
  return shares.map((c) => new D(c.toString()).div(100))
}
