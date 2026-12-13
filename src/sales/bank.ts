import { getValue, KEYS } from '@/db/kv'

/** Cuenta a la que transfieren los clientes; viene del panel en los parámetros de la sincronización. */
export type BankAccount = { bank: string; holder: string; clabe: string; accountNumber: string; cardNumber: string }

export async function bankAccount(): Promise<BankAccount | null> {
  const settings = await getValue<{ bankAccount?: Partial<BankAccount> }>(KEYS.settings)
  const a = settings?.bankAccount
  if (!a) return null
  const account = { bank: a.bank ?? '', holder: a.holder ?? '', clabe: a.clabe ?? '', accountNumber: a.accountNumber ?? '', cardNumber: a.cardNumber ?? '' }
  return account.clabe || account.accountNumber || account.cardNumber ? account : null
}

/** Agrupa de cuatro en cuatro para leerlo y dictarlo más fácil. */
export const groupDigits = (value: string) => value.replace(/(\d{4})(?=\d)/g, '$1 ')

/** Texto del QR: el cliente lo escanea con la cámara y copia la CLABE. Igual al del panel. */
export function bankQrText(a: BankAccount): string {
  return [a.bank && `Banco: ${a.bank}`, a.holder && `Titular: ${a.holder}`, a.clabe && `CLABE: ${a.clabe}`, a.accountNumber && `Cuenta: ${a.accountNumber}`, a.cardNumber && `Tarjeta: ${a.cardNumber}`]
    .filter(Boolean)
    .join('\n')
}
