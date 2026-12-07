import { previewText, type TicketLine, WIDTH } from './ticket'

/**
 * Comandos ESC/POS. El texto va en la página de códigos PC850, que trae los acentos, la ñ y
 * los signos ¿ ¡ del español; lo que no exista ahí se imprime sin acento.
 */
const ESC = 0x1b
const GS = 0x1d

const CP850: Record<string, number> = {
  á: 0xa0, é: 0x82, í: 0xa1, ó: 0xa2, ú: 0xa3, Á: 0xb5, É: 0x90, Í: 0xd6, Ó: 0xe0, Ú: 0xe9,
  ñ: 0xa4, Ñ: 0xa5, ü: 0x81, Ü: 0x9a, '¿': 0xa8, '¡': 0xad, '°': 0xf8,
}

export function encodeText(text: string): number[] {
  const bytes: number[] = []
  for (const ch of text.replace(/[   ]/g, ' ')) {
    const code = ch.charCodeAt(0)
    if (code >= 0x20 && code < 0x7f) bytes.push(code)
    else if (CP850[ch] !== undefined) bytes.push(CP850[ch])
    else {
      const bare = ch.normalize('NFD').replace(/[̀-ͯ]/g, '')
      bytes.push(bare.length === 1 && bare.charCodeAt(0) < 0x7f ? bare.charCodeAt(0) : 0x3f)
    }
  }
  return bytes
}

export function encodeTicket(lines: TicketLine[]): Uint8Array {
  const out: number[] = [ESC, 0x40, ESC, 0x74, 2] // iniciar, página de códigos PC850
  for (const line of lines) {
    if ('rule' in line) {
      out.push(...encodeText('-'.repeat(WIDTH)), 0x0a)
      continue
    }
    if ('feed' in line) {
      out.push(ESC, 0x64, line.feed)
      continue
    }
    if ('qr' in line) {
      out.push(...qrCommands(line.qr))
      continue
    }
    out.push(ESC, 0x61, line.align === 'center' ? 1 : 0)
    out.push(ESC, 0x45, line.bold ? 1 : 0)
    out.push(GS, 0x21, line.big ? 0x11 : 0x00)
    out.push(...encodeText(line.align === 'center' ? line.text : previewText(line)), 0x0a)
  }
  out.push(ESC, 0x61, 0, ESC, 0x45, 0, GS, 0x21, 0)
  out.push(ESC, 0x64, 4, GS, 0x56, 66, 0) // avanzar y cortar
  return Uint8Array.from(out)
}

/** QR nativo de la impresora (modelo 2, corrección M), centrado. */
export function qrCommands(data: string): number[] {
  const bytes = encodeText(data)
  const len = bytes.length + 3
  return [
    ESC, 0x61, 1,
    GS, 0x28, 0x6b, 4, 0, 0x31, 0x41, 0x32, 0,
    GS, 0x28, 0x6b, 3, 0, 0x31, 0x43, 6,
    GS, 0x28, 0x6b, 3, 0, 0x31, 0x45, 0x31,
    GS, 0x28, 0x6b, len & 0xff, len >> 8, 0x31, 0x50, 0x30, ...bytes,
    GS, 0x28, 0x6b, 3, 0, 0x31, 0x51, 0x30,
    0x0a,
  ]
}

export function toBase64(bytes: Uint8Array): string {
  let binary = ''
  for (const b of bytes) binary += String.fromCharCode(b)
  return btoa(binary)
}
