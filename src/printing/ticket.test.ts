import { describe, expect, test } from '@jest/globals'
import { encodeText, encodeTicket, qrCommands } from './escpos'
import { columns, previewText, returnTicket, shareText, saleTicket, WIDTH, wrap } from './ticket'

describe('ticket de 58 mm', () => {
  test('los nombres largos se cortan sin perder texto', () => {
    const name = 'Esfera navideña de vidrio soplado con escarcha dorada edición especial'
    const lines = wrap(name)
    expect(lines.every((l) => l.length <= WIDTH)).toBe(true)
    expect(lines.join(' ')).toBe(name)
    expect(wrap('X'.repeat(70)).join('')).toBe('X'.repeat(70))
  })

  test('columnas alineadas a la derecha', () => {
    expect(columns('TOTAL', '$150.00')).toEqual([`TOTAL${' '.repeat(WIDTH - 12)}$150.00`])
    expect(columns('3 Caja con 12 esferas grandes x $1,250.00', '$3,750.00').every((l) => l.length <= WIDTH)).toBe(true)
  })

  const sale = {
    folio: 'A01-V000042',
    createdAt: '2026-12-20T18:30:00Z',
    sellerName: 'María Peña',
    items: [{ quantity: '2.000', presentationName: 'Pieza', productName: 'Guirnalda', unitPrice: '75.00', lineTotal: '150.00', discount: '0.00' }],
    saleDiscount: '0.00',
    total: '150.00',
    payments: [{ method: 'CASH' as const, amount: '150.00', tenderedAmount: '200.00', changeAmount: '50.00' }],
  }

  test('contenido del ticket de venta (§8)', () => {
    const text = saleTicket(sale, { businessName: 'Tienda de Navidad', returnPolicy: 'Cambios con ticket.' }).map(previewText).join('\n')
    for (const part of ['Ticket de venta', 'A01-V000042', 'Vendedor: María Peña', 'Guirnalda', '2 Pieza x $75.00', '$150.00', 'Recibido', '$200.00', 'Cambio', '$50.00', 'no es un comprobante', 'Cambios con ticket.']) {
      expect(text).toContain(part)
    }
    expect(text.split('\n').every((l) => l.length <= WIDTH)).toBe(true)
  })

  test('acentos y ñ en PC850', () => {
    expect(encodeText('ñÑáé¿¡')).toEqual([0xa4, 0xa5, 0xa0, 0x82, 0xa8, 0xad])
    expect(encodeText('ç€')).toEqual([0x63, 0x3f])
    // es-MX separa "p.m." con espacios duros que la impresora no conoce.
    expect(encodeText('12:30 p. m.')).toEqual(encodeText('12:30 p. m.'))
  })

  test('inicia con página de códigos y termina con corte', () => {
    const bytes = Array.from(encodeTicket([{ text: 'Hola' }]))
    expect(bytes.slice(0, 5)).toEqual([0x1b, 0x40, 0x1b, 0x74, 2])
    expect(bytes.slice(-4)).toEqual([0x1d, 0x56, 66, 0])
  })
})

describe('ticket de devolución', () => {
  const r = {
    folio: 'A01-D000003',
    saleFolio: 'A01-V000042',
    createdAt: '2026-12-21T18:30:00Z',
    sellerName: 'Ana',
    lines: [{ productName: 'Esfera navideña', presentationName: 'Pieza', quantity: '1.000', amount: '96.67' }],
    cashAmount: '0.00',
    creditAmount: '96.67',
    voucher: { folio: 'A01-Q000002', token: 'tok_abc', expiresAt: '2026-12-25T05:59:59Z', pendingActivation: true },
  }

  test('contenido del vale (§8)', () => {
    const lines = returnTicket(r, { businessName: 'Tienda', returnPolicy: '' })
    const text = lines.map(previewText).join('\n')
    for (const part of ['A01-D000003', 'A01-V000042', 'Saldo en vale', '$96.67', 'Vale A01-Q000002', 'Vence el', 'pendiente de activación', 'requiere conexión']) expect(text).toContain(part)
    expect(lines).toContainEqual({ qr: 'tok_abc' })
    expect(text).not.toContain('tok_abc')
  })

  test('el QR se manda con los comandos nativos', () => {
    const bytes = qrCommands('tok_abc')
    expect(bytes.slice(-9, -1)).toEqual([0x1d, 0x28, 0x6b, 3, 0, 0x31, 0x51, 0x30])
    // Longitud del dato + 3 en el comando de almacenar.
    expect(bytes.slice(28, 36)).toEqual([0x1d, 0x28, 0x6b, 10, 0, 0x31, 0x50, 0x30])
  })
})

describe('ticket para compartir', () => {
  test('el QR va como código y no hay saltos de papel', () => {
    const text = shareText([{ text: 'Hola', align: 'center' }, { feed: 2 }, { qr: 'abc_DEF-123' }, { rule: true }])
    expect(text.split('\n')).toEqual([expect.stringContaining('Hola'), 'Código del vale: abc_DEF-123', '-'.repeat(32)])
  })
})
