import { eq } from 'drizzle-orm'
import { PermissionsAndroid, Platform } from 'react-native'
import { EscposPrinter, type PairedDevice } from '../../modules/escpos-printer'
import { db } from '@/db/client'
import { getValue, KEYS, setValue } from '@/db/kv'
import { sales } from '@/db/schema'
import { encodeTicket, toBase64 } from './escpos'
import { DEFAULT_TICKET, type TicketLine, type TicketSettings } from './ticket'

export class PrintError extends Error {}

/** La impresora es Bluetooth clásico: solo Android con el módulo nativo (§8). */
export const printingAvailable = Platform.OS === 'android' && EscposPrinter != null

export const selectedPrinter = () => getValue<PairedDevice>(KEYS.printer)
export const selectPrinter = (device: PairedDevice | null) => setValue(KEYS.printer, device)

export async function ticketSettings(): Promise<TicketSettings> {
  const settings = await getValue<{ ticket?: TicketSettings }>(KEYS.settings)
  return settings?.ticket ?? DEFAULT_TICKET
}

/** Android 12+ pide permiso para conectarse a dispositivos Bluetooth ya emparejados. */
async function ensurePermission() {
  if (Platform.OS !== 'android' || Platform.Version < 31) return
  const result = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.BLUETOOTH_CONNECT)
  if (result !== PermissionsAndroid.RESULTS.GRANTED) throw new PrintError('Sin permiso de Bluetooth no se puede imprimir.')
}

export async function pairedPrinters(): Promise<PairedDevice[]> {
  if (!printingAvailable) throw new PrintError('La impresión solo está disponible en Android.')
  await ensurePermission()
  try {
    return await EscposPrinter!.pairedDevices()
  } catch (e) {
    throw new PrintError(e instanceof Error ? e.message : String(e))
  }
}

export async function printLines(lines: TicketLine[]) {
  if (!printingAvailable) throw new PrintError('La impresión solo está disponible en Android.')
  const printer = await selectedPrinter()
  if (!printer) throw new PrintError('Elige la impresora en Ajustes.')
  await ensurePermission()
  try {
    await EscposPrinter!.print(printer.address, toBase64(encodeTicket(lines)))
  } catch (e) {
    throw new PrintError(e instanceof Error ? e.message : String(e))
  }
}

/** Imprime el ticket de una venta ya guardada; se puede repetir sin repetir la venta. */
export async function printSale(saleId: string, lines: TicketLine[]) {
  await printLines(lines)
  await db().update(sales).set({ printedAt: new Date().toISOString() }).where(eq(sales.id, saleId))
}
