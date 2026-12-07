import { money } from '@/domain/money'

/**
 * Ticket de 58 mm (§8): 32 caracteres por renglón con la fuente estándar. El mismo arreglo de
 * renglones sirve para la vista previa en pantalla y para los comandos ESC/POS, así lo que se ve
 * es lo que sale impreso.
 */
export const WIDTH = 32

export type TicketLine = { text: string; align?: 'left' | 'center'; bold?: boolean; big?: boolean } | { rule: true } | { feed: number } | { qr: string }

export type TicketSale = {
  folio: string
  createdAt: string
  sellerName: string
  items: { quantity: string; presentationName: string; productName: string; unitPrice: string; lineTotal: string; discount: string }[]
  saleDiscount: string
  total: string
  payments: { method: 'CASH' | 'TRANSFER' | 'STORE_CREDIT'; amount: string; tenderedAmount: string | null; changeAmount: string | null }[]
}

export type TicketSettings = { businessName: string; returnPolicy: string }
export const DEFAULT_TICKET: TicketSettings = { businessName: 'Tienda de Navidad', returnPolicy: '' }

/** Corta en palabras; una palabra más larga que el renglón se parte, nunca se pierde texto. */
export function wrap(text: string, width = WIDTH): string[] {
  const lines: string[] = []
  let current = ''
  const flush = () => {
    if (current) lines.push(current)
    current = ''
  }
  for (const word of text.trim().split(/\s+/).filter(Boolean)) {
    let w = word
    while (w.length > width) {
      flush()
      lines.push(w.slice(0, width))
      w = w.slice(width)
    }
    if (current && current.length + 1 + w.length > width) flush()
    current = current ? `${current} ${w}` : w
  }
  flush()
  return lines
}

/** Texto a la izquierda y a la derecha en el mismo renglón; si no caben, la derecha baja. */
export function columns(left: string, right: string, width = WIDTH): string[] {
  if (left.length + 1 + right.length <= width) return [left + ' '.repeat(width - left.length - right.length) + right]
  const wrapped = wrap(left, width)
  const last = wrapped[wrapped.length - 1]!
  if (last.length + 1 + right.length <= width) return [...wrapped.slice(0, -1), last + ' '.repeat(width - last.length - right.length) + right]
  return [...wrapped, right.padStart(width)]
}

const quantity = (q: string) => q.replace(/\.0+$|(\.\d*?)0+$/, '$1')
const plain = (text: string) => ({ text })

export function saleTicket(sale: TicketSale, settings: TicketSettings): TicketLine[] {
  const date = new Date(sale.createdAt)
  const out: TicketLine[] = []
  for (const l of wrap(settings.businessName)) out.push({ text: l, align: 'center', bold: true, big: true })
  out.push({ text: 'Ticket de venta', align: 'center' }, { rule: true })
  out.push(...columns('Folio', sale.folio).map(plain))
  out.push(...columns(date.toLocaleDateString('es-MX', { day: '2-digit', month: '2-digit', year: 'numeric' }), date.toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' })).map(plain))
  out.push(...wrap(`Vendedor: ${sale.sellerName}`).map(plain), { rule: true })
  for (const item of sale.items) {
    out.push(...wrap(item.productName).map((t) => ({ text: t, bold: true })))
    out.push(...columns(`${quantity(item.quantity)} ${item.presentationName} x ${money(item.unitPrice)}`, money(item.lineTotal)).map(plain))
    if (Number(item.discount) > 0) out.push(...columns('  Descuento', `-${money(item.discount)}`).map(plain))
  }
  out.push({ rule: true })
  if (Number(sale.saleDiscount) > 0) out.push(...columns('Descuento general', `-${money(sale.saleDiscount)}`).map(plain))
  out.push(...columns('TOTAL', money(sale.total)).map((t) => ({ text: t, bold: true })))
  for (const p of sale.payments) {
    if (p.method === 'CASH') {
      out.push(...columns('Efectivo', money(p.amount)).map(plain))
      if (p.tenderedAmount && p.tenderedAmount !== p.amount) out.push(...columns('  Recibido', money(p.tenderedAmount)).map(plain))
      if (p.changeAmount && Number(p.changeAmount) > 0) out.push(...columns('  Cambio', money(p.changeAmount)).map((t) => ({ text: t, bold: true })))
    } else {
      out.push(...columns(p.method === 'STORE_CREDIT' ? 'Vale' : 'Transferencia', money(p.amount)).map(plain))
    }
  }
  out.push({ rule: true })
  out.push(...wrap('Este ticket no es un comprobante fiscal.').map((t) => ({ text: t, align: 'center' as const })))
  if (settings.returnPolicy.trim()) out.push({ feed: 1 }, ...wrap(settings.returnPolicy).map((t) => ({ text: t, align: 'center' as const })))
  out.push({ text: '¡Feliz Navidad!', align: 'center', bold: true })
  return out
}

/** Ticket para probar la impresora: acentos, ñ y signos de apertura (§8, prueba de la Fase 0). */
export function testTicket(settings: TicketSettings): TicketLine[] {
  return [
    ...wrap(settings.businessName).map((t) => ({ text: t, align: 'center' as const, bold: true, big: true })),
    { text: 'Prueba de impresión', align: 'center' },
    { rule: true },
    { text: 'Acentos: á é í ó ú Á É Í Ó Ú' },
    { text: 'Eñe: ñ Ñ  Diéresis: ü Ü' },
    { text: '¿Pregunta? ¡Exclamación!' },
    ...columns('Importe', money('1234.5')).map(plain),
    { rule: true },
    { text: '¡Feliz Navidad!', align: 'center', bold: true },
  ]
}

/** Texto para compartir el ticket (WhatsApp, mensaje…) donde no hay impresora, como en iPhone. */
export function shareText(lines: TicketLine[]): string {
  return lines
    .filter((l) => !('feed' in l))
    .map((l) => ('qr' in l ? `Código del vale: ${l.qr}` : previewText(l)))
    .join('\n')
}

/** Renglones tal como se verán, para la vista previa. Los `big` ocupan el doble de ancho. */
export function previewText(line: TicketLine): string {
  if ('rule' in line) return '-'.repeat(WIDTH)
  if ('feed' in line || 'qr' in line) return ''
  if (line.align !== 'center') return line.text
  const width = line.big ? WIDTH / 2 : WIDTH
  return ' '.repeat(Math.max(0, Math.floor((width - line.text.length) / 2))) + line.text
}

export type TicketReturn = {
  folio: string
  saleFolio: string
  createdAt: string
  sellerName: string
  lines: { productName: string; presentationName: string; quantity: string; amount: string }[]
  cashAmount: string
  creditAmount: string
  voucher: { folio: string; token: string | null; expiresAt: string | null; pendingActivation: boolean } | null
}

/** Ticket de devolución y vale (§8): el QR lleva solo el token, nunca el importe (§10.2). */
export function returnTicket(r: TicketReturn, settings: TicketSettings): TicketLine[] {
  const date = new Date(r.createdAt)
  const out: TicketLine[] = []
  for (const l of wrap(settings.businessName)) out.push({ text: l, align: 'center', bold: true, big: true })
  out.push({ text: r.voucher ? 'Devolución y vale' : 'Devolución', align: 'center' }, { rule: true })
  out.push(...columns('Devolución', r.folio).map(plain), ...columns('Venta', r.saleFolio).map(plain))
  out.push(...columns(date.toLocaleDateString('es-MX', { day: '2-digit', month: '2-digit', year: 'numeric' }), date.toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' })).map(plain))
  out.push(...wrap(`Atendió: ${r.sellerName}`).map(plain), { rule: true })
  for (const l of r.lines) {
    out.push(...wrap(l.productName).map((t) => ({ text: t, bold: true })))
    out.push(...columns(`${quantity(l.quantity)} ${l.presentationName}`, money(l.amount)).map(plain))
  }
  out.push({ rule: true })
  if (Number(r.cashAmount) > 0) out.push(...columns('Devuelto en efectivo', money(r.cashAmount)).map((t) => ({ text: t, bold: true })))
  if (r.voucher) {
    out.push(...columns('Saldo en vale', money(r.creditAmount)).map((t) => ({ text: t, bold: true })))
    out.push({ rule: true }, { text: `Vale ${r.voucher.folio}`, align: 'center', bold: true })
    if (r.voucher.token) out.push({ qr: r.voucher.token })
    if (r.voucher.expiresAt) {
      const exp = new Date(r.voucher.expiresAt)
      out.push(...wrap(`Vence el ${exp.toLocaleDateString('es-MX', { day: 'numeric', month: 'long', year: 'numeric' })} a las ${exp.toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' })}`).map((t) => ({ text: t, align: 'center' as const })))
    }
    if (r.voucher.pendingActivation) out.push(...wrap('Vale pendiente de activación').map((t) => ({ text: t, align: 'center' as const, bold: true })))
    out.push(...wrap('Se canjea en compras de la tienda y requiere conexión a internet. No se cambia por efectivo.').map((t) => ({ text: t, align: 'center' as const })))
  }
  out.push({ rule: true }, ...wrap('Este ticket no es un comprobante fiscal.').map((t) => ({ text: t, align: 'center' as const })))
  return out
}
