import { router } from 'expo-router'
import { useState } from 'react'
import { Pressable, ScrollView, Text, TextInput, View } from 'react-native'
import { Button, Card, Field, Notice, Screen, Title } from '@/components/ui'
import { dec, money, toAmount } from '@/domain/money'
import { calculateSale } from '@/domain/sale'
import { recordSale, SaleBlocked } from '@/sales/record'
import { type PaymentDraft, paymentProblem } from '@/sales/payments'
import { useOffline } from '@/sales/useOffline'
import { useSession } from '@/security/session'
import { quantityError, useCart } from '@/stores/cart'
import { syncNow, useSync } from '@/sync/engine'

type Mode = 'CASH' | 'TRANSFER' | 'MIXED'
const amountOk = (v: string) => /^\d+(\.\d{1,2})?$/.test(v)

/** Carrito y cobro: efectivo con cambio, transferencia o ambos. La venta se guarda aunque no haya red. */
export default function Carrito() {
  const user = useSession((s) => s.user)
  const cart = useCart()
  const offline = useOffline()
  const noNetwork = useSync((s) => s.status === 'offline')
  const [mode, setMode] = useState<Mode>('CASH')
  const [tendered, setTendered] = useState('')
  const [cashPart, setCashPart] = useState('')
  const [bankName, setBankName] = useState('')
  const [reference, setReference] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const invalid = cart.lines.find((l) => quantityError(l))
  const total = invalid || !cart.lines.length ? dec(0) : calculateSale(cart.lines.map((l) => ({ originalUnitPrice: l.unitPrice, finalUnitPrice: l.unitPrice, quantity: l.quantity })), null).total

  const payments: PaymentDraft[] = (() => {
    const transfer = (amount: string): PaymentDraft => ({ method: 'TRANSFER', amount, bankName, reference })
    if (mode === 'CASH') return [{ method: 'CASH', amount: toAmount(total), tendered: tendered || toAmount(total) }]
    if (mode === 'TRANSFER') return [transfer(toAmount(total))]
    if (!amountOk(cashPart) || dec(cashPart).lte(0) || dec(cashPart).gte(total)) return []
    return [{ method: 'CASH', amount: toAmount(cashPart), tendered: toAmount(cashPart) }, transfer(toAmount(total.minus(cashPart)))]
  })()
  const tenderedError = mode === 'CASH' && tendered && (!amountOk(tendered) || dec(tendered).lt(total)) ? 'Lo recibido no alcanza' : null
  const problem = invalid ? 'Revisa las cantidades' : mode === 'MIXED' && !payments.length ? 'Indica cuánto se paga en efectivo (menos que el total)' : paymentProblem(total, payments)
  const change = mode === 'CASH' && tendered && amountOk(tendered) && dec(tendered).gte(total) ? dec(tendered).minus(total) : null

  const charge = async () => {
    if (!user?.id) return
    setBusy(true)
    setError(null)
    try {
      const sale = await recordSale({ lines: cart.lines, payments, user: { id: user.id, fullName: user.fullName ?? user.username ?? '' } })
      cart.clear()
      void syncNow()
      router.replace({ pathname: '/(pos)/venta/[id]', params: { id: sale.id, nueva: '1' } })
    } catch (e) {
      setError(e instanceof SaleBlocked ? e.message : `No se pudo guardar la venta: ${e instanceof Error ? e.message : String(e)}`)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Screen>
      <ScrollView contentContainerClassName="gap-4 pb-8" keyboardShouldPersistTaps="handled">
        <Title subtitle={`${cart.lines.length} ${cart.lines.length === 1 ? 'producto' : 'productos'}`}>Cobrar</Title>
        <Card>
          {cart.lines.map((l) => {
            const err = quantityError(l)
            return (
              <View key={l.key} className="gap-1 border-b border-line pb-3">
                <View className="flex-row items-center justify-between gap-2">
                  <View className="flex-1">
                    <Text className="text-base font-bold text-ink">{l.productName}</Text>
                    <Text className="text-sm text-muted">
                      {l.presentationName} · {money(l.unitPrice)}
                    </Text>
                  </View>
                  <TextInput
                    accessibilityLabel={`Cantidad de ${l.productName}`}
                    keyboardType="decimal-pad"
                    value={l.quantity}
                    onChangeText={(q) => cart.setQuantity(l.key, q.replace(',', '.'))}
                    className={`h-12 w-20 rounded-xl border bg-frame text-center text-lg text-ink ${err ? 'border-red-ink' : 'border-line'}`}
                  />
                  <Pressable accessibilityRole="button" accessibilityLabel={`Quitar ${l.productName}`} onPress={() => cart.remove(l.key)} className="h-12 w-12 items-center justify-center rounded-xl active:bg-red-soft">
                    <Text className="text-xl font-bold text-red-ink">×</Text>
                  </Pressable>
                </View>
                {err ? <Text className="text-sm text-red-ink">{err}</Text> : null}
              </View>
            )
          })}
          <View className="flex-row items-baseline justify-between">
            <Text className="text-lg text-muted">Total</Text>
            <Text className="text-3xl font-bold text-ink">{money(total)}</Text>
          </View>
        </Card>

        <View className="flex-row gap-2">
          {(
            [
              ['CASH', 'Efectivo'],
              ['TRANSFER', 'Transferencia'],
              ['MIXED', 'Mixto'],
            ] as const
          ).map(([m, label]) => (
            <Pressable
              key={m}
              accessibilityRole="radio"
              accessibilityState={{ selected: mode === m, disabled: noNetwork && m !== 'CASH' }}
              disabled={noNetwork && m !== 'CASH'}
              onPress={() => setMode(m)}
              className={`h-12 flex-1 items-center justify-center rounded-full ${mode === m ? 'bg-ink' : 'bg-white'} ${noNetwork && m !== 'CASH' ? 'opacity-40' : ''}`}
            >
              <Text className={`font-bold ${mode === m ? 'text-white' : 'text-ink'}`}>{label}</Text>
            </Pressable>
          ))}
        </View>

        <Card>
          {mode === 'CASH' ? (
            <>
              <Field label="Recibido" keyboardType="decimal-pad" placeholder={toAmount(total)} value={tendered} onChangeText={(v) => setTendered(v.replace(',', '.'))} error={tenderedError} hint="Vacío si pagan exacto" />
              {change ? <Text className="text-2xl font-bold text-pine">Cambio: {money(change)}</Text> : null}
            </>
          ) : null}
          {mode === 'MIXED' ? <Field label="Parte en efectivo" keyboardType="decimal-pad" value={cashPart} onChangeText={(v) => setCashPart(v.replace(',', '.'))} hint={payments.length ? `Transferencia: ${money(total.minus(cashPart))}` : undefined} /> : null}
          {mode !== 'CASH' ? (
            <>
              <Field label="Banco (opcional)" value={bankName} onChangeText={setBankName} />
              <Field label="Referencia (opcional)" autoCapitalize="characters" value={reference} onChangeText={setReference} hint="La transferencia queda pendiente hasta que la confirme el supervisor" />
            </>
          ) : null}
        </Card>

        {noNetwork ? <Text className="text-center text-sm text-muted">Sin conexión solo se cobra en efectivo.</Text> : null}
        {offline?.level === 'blocked' ? <Notice>Pasó el tiempo máximo sin conexión: sincroniza antes de seguir vendiendo.</Notice> : null}
        {error ? <Notice>{error}</Notice> : null}
        <Button busy={busy} disabled={!!problem || !cart.lines.length || offline?.level === 'blocked'} onPress={() => void charge()}>
          {`Cobrar ${money(total)}`}
        </Button>
        {problem && cart.lines.length ? <Text className="text-center text-sm text-muted">{problem}</Text> : null}
        <Button variant="white" onPress={() => router.back()}>
          Seguir agregando
        </Button>
      </ScrollView>
    </Screen>
  )
}
