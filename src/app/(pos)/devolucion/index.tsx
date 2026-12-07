import { router, useLocalSearchParams } from 'expo-router'
import { useEffect, useState } from 'react'
import { Pressable, ScrollView, Switch, Text, TextInput, View } from 'react-native'
import { ApiError, errorMessage, OfflineError } from '@/api/http'
import { AuthorizeSheet } from '@/components/Authorize'
import { Button, Card, Field, Notice, Screen, Title } from '@/components/ui'
import { dec, money, toAmount } from '@/domain/money'
import { newId } from '@/lib/id'
import { available, lineAmount, quantityProblem, type ReturnableSale, returnTotal, saleProblem } from '@/returns/calc'
import { fetchReturnable, localReturnable } from '@/returns/lookup'
import { recordReturn, ReturnBlocked } from '@/returns/record'
import { authorize } from '@/sales/authorize'
import { isOnline } from '@/sales/record'
import { useSession } from '@/security/session'
import { syncNow } from '@/sync/engine'

/** Devolución (§9): buscar la venta, elegir qué regresa y en qué estado, y emitir el vale. */
export default function Devolucion() {
  const params = useLocalSearchParams<{ folio?: string }>()
  const user = useSession((s) => s.user)
  const [folio, setFolio] = useState(params.folio ?? '')
  const [sale, setSale] = useState<ReturnableSale | null>(null)
  const [searching, setSearching] = useState(false)
  const [quantities, setQuantities] = useState<Record<string, string>>({})
  const [restock, setRestock] = useState<Record<string, boolean>>({})
  const [reason, setReason] = useState('')
  const [cashOpen, setCashOpen] = useState(false)
  const [cashAmount, setCashAmount] = useState('')
  const [cash, setCash] = useState<{ amount: string; authorizationId: string } | null>(null)
  const [returnId, setReturnId] = useState(newId)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const search = async (value = folio) => {
    if (!value.trim()) return
    setSearching(true)
    setError(null)
    setSale(null)
    setQuantities({})
    setRestock({})
    setCash(null)
    setReturnId(newId())
    try {
      let found: ReturnableSale | null = null
      if (await isOnline()) {
        try {
          found = await fetchReturnable(value)
        } catch (e) {
          if (!(e instanceof OfflineError)) throw e
        }
      }
      // Sin conexión solo se devuelven ventas de este celular (§9.3).
      found ??= await localReturnable(value)
      if (!found) setError('No se encontró la venta. Sin conexión solo se pueden devolver ventas hechas en este celular.')
      setSale(found)
    } catch (e) {
      setError(e instanceof ApiError && e.status === 404 ? 'No existe una venta con ese folio.' : errorMessage(e))
    } finally {
      setSearching(false)
    }
  }

  useEffect(() => {
    if (params.folio) void search(params.folio)
    // Solo al abrir con un folio.
  }, [params.folio])

  const total = sale ? returnTotal(sale, quantities) : dec(0)
  const blocked = sale ? saleProblem(sale) : null
  const invalid = sale?.items.some((i) => quantityProblem(i, quantities[i.saleItemId] ?? ''))
  const cashLimit = sale ? dec(sale.cashRefundLimit).lt(total) ? dec(sale.cashRefundLimit) : total : dec(0)
  const cashProblem = cashAmount && (!/^\d+(\.\d{1,2})?$/.test(cashAmount) || dec(cashAmount).lte(0) || dec(cashAmount).gt(cashLimit)) ? `Entre $0.01 y ${money(cashLimit)}` : null
  const cashTooHigh = cash && dec(cash.amount).gt(total)

  const submit = async () => {
    if (!sale || !user?.id) return
    setBusy(true)
    setError(null)
    try {
      const id = await recordReturn({ returnId, sale, quantities, restock, reason, cash, user: { id: user.id, fullName: user.fullName ?? user.username ?? '' } })
      void syncNow()
      router.replace({ pathname: '/(pos)/devolucion/[id]', params: { id } })
    } catch (e) {
      setError(e instanceof ReturnBlocked ? e.message : errorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Screen>
      <ScrollView contentContainerClassName="gap-4 pb-8" keyboardShouldPersistTaps="handled">
        <Title subtitle="El reembolso se da en vale; en efectivo solo con autorización y conexión.">Devolución</Title>
        <View className="flex-row gap-2">
          <TextInput
            accessibilityLabel="Folio de la venta"
            placeholder="Folio del ticket (A01-V000123)"
            placeholderTextColor="#A3ABA6"
            autoCapitalize="characters"
            autoCorrect={false}
            value={folio}
            onChangeText={setFolio}
            onSubmitEditing={() => void search()}
            returnKeyType="search"
            className="h-14 flex-1 rounded-2xl border border-line bg-white px-4 text-lg text-ink"
          />
          <Pressable accessibilityRole="button" onPress={() => void search()} disabled={searching} className="h-14 items-center justify-center rounded-2xl bg-pine px-4">
            <Text className="font-bold text-white">{searching ? '…' : 'Buscar'}</Text>
          </Pressable>
        </View>

        {sale ? (
          <>
            <Card>
              <Text className="text-lg font-bold text-ink">{sale.folio}</Text>
              <Text className="text-sm text-muted">
                {new Date(sale.createdAt).toLocaleString('es-MX', { dateStyle: 'medium', timeStyle: 'short' })} · {sale.sellerName} · {money(sale.total)}
              </Text>
              {sale.source === 'local' ? <Text className="text-sm text-amber-ink">Sin conexión: el vale quedará pendiente de activación.</Text> : null}
            </Card>
            {blocked ? (
              <Notice>{blocked}</Notice>
            ) : (
              <>
                <Card>
                  {sale.items.map((item) => {
                    const left = available(item)
                    const q = quantities[item.saleItemId] ?? ''
                    const err = quantityProblem(item, q)
                    return (
                      <View key={item.saleItemId} className="gap-2 border-b border-line pb-3">
                        <Text className="text-base font-bold text-ink">{item.productName}</Text>
                        <Text className="text-sm text-muted">
                          {item.presentationName} · vendidas {dec(item.quantity).toString()}
                          {dec(item.returnedQuantity).gt(0) ? ` · ya devueltas ${dec(item.returnedQuantity).toString()}` : ''}
                        </Text>
                        {left.gt(0) ? (
                          <View className="flex-row items-center gap-3">
                            <TextInput
                              accessibilityLabel={`Cantidad a devolver de ${item.productName}`}
                              keyboardType="decimal-pad"
                              placeholder="0"
                              placeholderTextColor="#A3ABA6"
                              value={q}
                              onChangeText={(v) => setQuantities((s) => ({ ...s, [item.saleItemId]: v.replace(',', '.') }))}
                              className={`h-12 w-24 rounded-xl border bg-frame text-center text-lg text-ink ${err ? 'border-red-ink' : 'border-line'}`}
                            />
                            <Pressable accessibilityRole="button" onPress={() => setQuantities((s) => ({ ...s, [item.saleItemId]: left.toString() }))}>
                              <Text className="text-sm font-bold text-pine">Todo ({left.toString()})</Text>
                            </Pressable>
                            <Text className="ml-auto text-base font-bold text-ink">{q && !err ? money(lineAmount(item, q)) : ''}</Text>
                          </View>
                        ) : (
                          <Text className="text-sm text-muted">Ya se devolvió todo.</Text>
                        )}
                        {err ? <Text className="text-sm text-red-ink">{err}</Text> : null}
                        {q && !err ? (
                          <View className="flex-row items-center justify-between">
                            <Text className="text-sm text-ink-2">{restock[item.saleItemId] === false ? 'Dañado: no regresa al inventario' : 'Buen estado: regresa al inventario'}</Text>
                            <Switch value={restock[item.saleItemId] !== false} onValueChange={(v) => setRestock((s) => ({ ...s, [item.saleItemId]: v }))} accessibilityLabel={`${item.productName} en buen estado`} />
                          </View>
                        ) : null}
                      </View>
                    )
                  })}
                  <View className="flex-row items-baseline justify-between">
                    <Text className="text-lg text-muted">Total a devolver</Text>
                    <Text className="text-3xl font-bold text-ink">{money(total)}</Text>
                  </View>
                </Card>

                <Field label="Motivo" value={reason} onChangeText={setReason} maxLength={500} />

                {sale.source === 'server' && dec(sale.cashRefundLimit).gt(0) && total.gt(0) ? (
                  cash ? (
                    <Card>
                      <Text className="text-base text-ink">
                        Efectivo autorizado: <Text className="font-bold">{money(cash.amount)}</Text> · vale: {money(total.minus(cash.amount).lt(0) ? 0 : total.minus(cash.amount))}
                      </Text>
                      {cashTooHigh ? <Text className="text-sm text-red-ink">El efectivo autorizado pasa del total: quítalo y pide otra autorización.</Text> : null}
                      <Button variant="white" onPress={() => setCash(null)}>
                        Quitar efectivo
                      </Button>
                    </Card>
                  ) : (
                    <Button variant="white" onPress={() => setCashOpen(true)}>
                      Devolver una parte en efectivo (supervisor)
                    </Button>
                  )
                ) : null}

                <Notice tone="warn">
                  {cash ? `Se entregan ${money(cash.amount)} en efectivo` : 'Todo se entrega en vale'}
                  {total.minus(cash?.amount ?? 0).gt(0) ? ` y un vale de ${money(total.minus(cash?.amount ?? 0))} con QR.` : '.'}
                </Notice>
                <Button busy={busy} disabled={total.lte(0) || !!invalid || !reason.trim() || !!cashTooHigh} onPress={() => void submit()}>
                  {`Registrar devolución de ${money(total)}`}
                </Button>
              </>
            )}
          </>
        ) : null}
        {error ? <Notice>{error}</Notice> : null}
        <Button variant="white" onPress={() => router.back()}>
          Volver
        </Button>
      </ScrollView>
      <AuthorizeSheet
        visible={cashOpen}
        title="Devolución en efectivo"
        canSubmit={!!cashAmount && !cashProblem}
        onClose={() => (setCashOpen(false), setCashAmount(''))}
        onAuthorize={async ({ username, pin }) => {
          const amount = toAmount(cashAmount)
          const authorizationId = await authorize({
            requestType: 'CASH_REFUND',
            entityType: 'RETURN',
            entityId: returnId,
            originalAmount: null,
            requestedAmount: amount,
            reason: reason.trim() || 'Devolución en efectivo',
            supervisorUsername: username,
            supervisorPin: pin,
          })
          setCash({ amount, authorizationId })
          setCashAmount('')
        }}
      >
        <Text className="text-base text-ink-2">Máximo {money(cashLimit)}: lo pagado en efectivo o transferencia confirmada, menos lo ya reembolsado. El resto va a vale.</Text>
        <Field label="Importe en efectivo" keyboardType="decimal-pad" value={cashAmount} onChangeText={(v) => setCashAmount(v.replace(',', '.'))} error={cashProblem} />
      </AuthorizeSheet>
    </Screen>
  )
}
