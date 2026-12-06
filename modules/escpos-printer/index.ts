import { requireOptionalNativeModule } from 'expo'

export type PairedDevice = { address: string; name: string }

type Native = {
  isEnabled(): boolean
  pairedDevices(): Promise<PairedDevice[]>
  print(address: string, base64: string): Promise<void>
}

/** Null en iOS y en las pruebas: la impresión Bluetooth clásica solo existe en Android (§8). */
export const EscposPrinter = requireOptionalNativeModule<Native>('EscposPrinter')
