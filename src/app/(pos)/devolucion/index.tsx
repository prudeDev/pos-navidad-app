import Ionicons from '@expo/vector-icons/Ionicons'
import { CameraView, useCameraPermissions } from 'expo-camera'
import { router, useLocalSearchParams } from 'expo-router'
import { useEffect, useRef, useState } from 'react'
import { ActivityIndicator, Pressable, ScrollView, Text, TextInput, View } from 'react-native'
import { ApiError, errorMessage, OfflineError } from '@/api/http'
import { AuthorizeSheet } from '@/components/Authorize'
import { BottomNav } from '@/components/BottomNav'
import { Button, Field, Notice, Rings, Screen } from '@/components/ui'
import { dec, money, toAmount } from '@/domain/money'
import { newId } from '@/lib/id'
import { available, lineAmount, quantityProblem, type ReturnableSale, returnTotal, saleProblem } from '@/returns/calc'
import { fetchReturnable, localReturnable } from '@/returns/lookup'
import { recordReturn, ReturnBlocked } from '@/returns/record'
import { authorize } from '@/sales/authorize'
import { isOnline } from '@/sales/record'
import { useSession } from '@/security/session'
import { syncNow } from '@/sync/engine'

const REASONS = ['Llegó rota', 'No funciona', 'No le gustó', 'Otro'] as const
type ReasonChoice = (typeof REASONS)[number]

/** Devolución (§9): buscar la venta, elegir qué regresa y en qué estado, el motivo y emitir el vale. */
export default function Devolucion() {
  const params = useLocalSearchParams<{ folio?: string }>()
  const user = useSession((s) => s.user)
  const [folio, setFolio] = useState(params.folio ?? '')
  const [sale, setSale] = useState<ReturnableSale | null>(null)
  const [searching, setSearching] = useState(false)
  const [scanning, setScanning] = useState(false)
  const [permission, requestPermission] = useCameraPermissions()
  const lastScan = useRef(0)
  const [quantities, setQuantities] = useState<Record<string, string>>({})
  const [restock, setRestock] = useState<Record<string, boolean>>({})
  const [reasonChoice, setReasonChoice] = useState<ReasonChoice | null>(null)
  const [otherReason, setOtherReason] = useState('')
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

  const reason = reasonChoice === 'Otro' ? otherReason : (reasonChoice ?? '')
  const total = sale ? returnTotal(sale, quantities) : dec(0)
  const blocked = sale ? saleProblem(sale) : null
  const invalid = sale?.items.some((i) => quantityProblem(i, quantities[i.saleItemId] ?? ''))
  const chosen = sale?.items.filter((i) => quantities[i.saleItemId] && !quantityProblem(i, quantities[i.saleItemId]!) && dec(quantities[i.saleItemId]!).gt(0)) ?? []
  const restockMissing = chosen.some((i) => restock[i.saleItemId] === undefined)
  const cashLimit = sale ? (dec(sale.cashRefundLimit).lt(total) ? dec(sale.cashRefundLimit) : total) : dec(0)
  const cashProblem = cashAmount && (!/^\d+(\.\d{1,2})?$/.test(cashAmount) || dec(cashAmount).lte(0) || dec(cashAmount).gt(cashLimit)) ? `Entre $0.01 y ${money(cashLimit)}` : null
  const cashTooHigh = cash && dec(cash.amount).gt(total)
  const credit = total.minus(cash?.amount ?? 0).lt(0) ? dec(0) : total.minus(cash?.amount ?? 0)
  const cashAllowed = sale?.source === 'server' && dec(sale.cashRefundLimit).gt(0) && total.gt(0)

  // Lo primero que falta para poder registrar; null si ya se puede.
  const missing = !sale
    ? null
    : total.lte(0)
      ? invalid
        ? 'Revisa las cantidades'
        : 'Elige cuántas piezas regresan'
      : invalid
        ? 'Revisa las cantidades'
        : restockMissing
          ? 'Elige si la pieza regresa al inventario'
          : !reasonChoice
            ? 'Elige el motivo'
            : !reason.trim()
              ? 'Escribe el motivo'
              : cashTooHigh
                ? 'El efectivo pasa del total: quítalo'
                : null

  const setQuantity = (id: string, value: string) => setQuantities((s) => ({ ...s, [id]: value }))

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

  const expires = sale?.returnsUntil ? new Date(sale.returnsUntil) : null

  return (
    <Screen footer={<BottomNav current="devolucion" />} className="pb-0">
      <View>
        <Text className="text-xs text-muted">{cash ? 'Una parte en efectivo, autorizada por el supervisor' : 'El reembolso se entrega en vale'}</Text>
        <Text className="text-2xl font-extrabold tracking-tight text-ink">Devolución</Text>
      </View>

      <View className="flex-row items-center gap-2">
        <View className="h-14 flex-1 flex-row items-center rounded-full bg-white pl-5 pr-2">
          <TextInput
            accessibilityLabel="Folio de la venta"
            placeholder="Folio del ticket (A01-V000123)"
            placeholderTextColor="#8C8F86"
            autoCapitalize="characters"
            autoCorrect={false}
            value={folio}
            onChangeText={setFolio}
            onSubmitEditing={() => void search()}
            returnKeyType="search"
            className={`h-14 flex-1 text-base text-ink ${folio ? 'font-bold' : ''}`}
          />
          {searching ? (
            <ActivityIndicator color="#1F6E4A" className="px-2" />
          ) : folio.trim() ? (
            <Pressable accessibilityRole="button" accessibilityLabel="Buscar la venta" onPress={() => void search()} hitSlop={8} className="size-10 items-center justify-center rounded-full bg-pine-wash active:opacity-70">
              <Ionicons name="search" size={18} color="#1F6E4A" />
            </Pressable>
          ) : null}
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={scanning ? 'Cerrar el escáner' : 'Escanear el código del ticket'}
          onPress={async () => {
            if (!scanning && !permission?.granted && !(await requestPermission()).granted) return setError('Sin permiso de cámara: escribe el folio.')
            setScanning((s) => !s)
          }}
          className="size-14 items-center justify-center rounded-full bg-pine active:opacity-80"
        >
          <Ionicons name={scanning ? 'close' : 'scan-outline'} size={24} color="#fff" />
        </Pressable>
      </View>

      {scanning ? (
        <View className="h-48 overflow-hidden rounded-3xl bg-ink">
          <CameraView
            style={{ flex: 1 }}
            barcodeScannerSettings={{ barcodeTypes: ['qr', 'code128', 'code39'] }}
            onBarcodeScanned={({ data }) => {
              // La cámara reporta el mismo código muchas veces por segundo.
              if (Date.now() - lastScan.current < 1500) return
              lastScan.current = Date.now()
              setScanning(false)
              setFolio(data.trim().toUpperCase())
              void search(data.trim().toUpperCase())
            }}
          />
        </View>
      ) : null}

      <ScrollView contentContainerClassName="gap-3 pb-4" keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        {sale ? (
          <>
            <View className="gap-3 rounded-3xl bg-white p-4">
              <View className="flex-row items-baseline justify-between gap-2">
                <Text className="text-base font-extrabold text-ink">{sale.folio}</Text>
                <Text className="text-xs text-muted">
                  {new Date(sale.createdAt).toLocaleDateString('es-MX', { day: 'numeric', month: 'short' })} · {new Date(sale.createdAt).toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit', hour12: false })} · {money(sale.total)}
                </Text>
              </View>
              <Text className="-mt-2 text-xs text-muted">Vendió {sale.sellerName}</Text>
              {sale.source === 'local' ? <Text className="text-xs font-bold text-amber-ink">Sin conexión: el vale quedará pendiente de activación.</Text> : null}

              {blocked ? (
                <Notice>{blocked}</Notice>
              ) : (
                <>
                  {sale.items.map((item) => {
                    const left = available(item)
                    const q = quantities[item.saleItemId] ?? ''
                    const err = quantityProblem(item, q)
                    const picked = !!q && !err && dec(q).gt(0)
                    const current = q && !err ? dec(q) : dec(0)
                    const back = restock[item.saleItemId]
                    return (
                      <View key={item.saleItemId} className="gap-3 rounded-2xl bg-frame p-3">
                        <View>
                          <Text className="text-[15px] font-bold text-ink">{item.productName}</Text>
                          <Text className="text-xs text-muted">
                            {item.presentationName} · vendidas {dec(item.quantity).toString()} · {money(dec(item.netLineTotal).div(item.quantity))} c/u
                            {dec(item.returnedQuantity).gt(0) ? ` · ya devueltas ${dec(item.returnedQuantity).toString()}` : ''}
                          </Text>
                        </View>
                        {left.gt(0) ? (
                          <View className="flex-row items-center gap-2">
                            <Pressable
                              accessibilityRole="button"
                              accessibilityLabel={`Quitar una pieza de ${item.productName}`}
                              disabled={current.lte(0)}
                              onPress={() => setQuantity(item.saleItemId, current.minus(1).lte(0) ? '' : current.minus(1).toString())}
                              className={`size-10 items-center justify-center rounded-full bg-white ${current.lte(0) ? 'opacity-40' : 'active:bg-soft'}`}
                            >
                              <Ionicons name="remove" size={20} color="#1C1F1B" />
                            </Pressable>
                            <TextInput
                              accessibilityLabel={`Cantidad a devolver de ${item.productName}`}
                              keyboardType="decimal-pad"
                              placeholder="0"
                              placeholderTextColor="#8C8F86"
                              value={q}
                              onChangeText={(v) => setQuantity(item.saleItemId, v.replace(',', '.'))}
                              style={{ paddingVertical: 0, textAlignVertical: 'center', includeFontPadding: false }}
                              className={`h-10 w-14 rounded-xl px-1 py-0 text-center text-lg font-bold text-ink ${err ? 'border border-red-ink bg-white' : ''}`}
                            />
                            <Pressable
                              accessibilityRole="button"
                              accessibilityLabel={`Agregar una pieza de ${item.productName}`}
                              disabled={current.gte(left)}
                              onPress={() => setQuantity(item.saleItemId, (current.plus(1).gt(left) ? left : current.plus(1)).toString())}
                              className={`size-10 items-center justify-center rounded-full bg-pine ${current.gte(left) ? 'opacity-40' : 'active:opacity-80'}`}
                            >
                              <Ionicons name="add" size={20} color="#fff" />
                            </Pressable>
                            <Text className="text-sm text-muted">de {left.toString()}</Text>
                            <Text className="ml-auto text-base font-extrabold text-ink">{picked ? money(lineAmount(item, q)) : ''}</Text>
                          </View>
                        ) : (
                          <Text className="text-sm text-muted">Ya se devolvió todo.</Text>
                        )}
                        {err ? <Text className="text-sm text-red-ink">{err}</Text> : null}
                        {picked ? (
                          <View className="gap-2">
                            <Text className="text-sm font-bold text-ink">¿Puede volver a venderse?</Text>
                            <View className="flex-row gap-2">
                              {[
                                { value: true, label: 'Sí, regresa al inventario' },
                                { value: false, label: 'No, está dañada' },
                              ].map((o) => {
                                const on = back === o.value
                                return (
                                  <Pressable
                                    key={o.label}
                                    accessibilityRole="radio"
                                    accessibilityState={{ checked: on }}
                                    onPress={() => setRestock((s) => ({ ...s, [item.saleItemId]: o.value }))}
                                    className={`min-h-12 flex-1 items-center justify-center rounded-2xl border px-2 py-2 ${on ? (o.value ? 'border-pine bg-pine' : 'border-red-ink bg-red-ink') : 'border-line bg-white active:bg-soft'}`}
                                  >
                                    <Text className={`text-center text-sm font-bold ${on ? 'text-white' : 'text-ink-2'}`}>{o.label}</Text>
                                  </Pressable>
                                )
                              })}
                            </View>
                          </View>
                        ) : null}
                      </View>
                    )
                  })}

                  <View className="gap-2">
                    <Text className="text-sm font-bold text-ink">Motivo</Text>
                    <View className="flex-row flex-wrap gap-2">
                      {REASONS.map((r) => {
                        const on = reasonChoice === r
                        return (
                          <Pressable
                            key={r}
                            accessibilityRole="radio"
                            accessibilityState={{ checked: on }}
                            onPress={() => setReasonChoice(r)}
                            className={`h-10 items-center justify-center rounded-full border px-4 ${on ? 'border-pine-deep bg-pine-deep' : 'border-line bg-white active:bg-soft'}`}
                          >
                            <Text className={`text-sm font-bold ${on ? 'text-white' : 'text-ink-2'}`}>{r}</Text>
                          </Pressable>
                        )
                      })}
                    </View>
                    {reasonChoice === 'Otro' ? <Field label="¿Cuál es el motivo?" value={otherReason} onChangeText={setOtherReason} maxLength={500} autoFocus /> : null}
                  </View>
                </>
              )}
            </View>

            {!blocked ? (
              <View className="gap-1 overflow-hidden rounded-3xl bg-pine-deep px-4 py-4">
                <Rings x={-40} y={260} />
                {credit.gt(0) || !cash ? (
                  <>
                    <Text className="text-xs text-white/75">Se entrega un vale con QR por</Text>
                    <Text className="text-[34px] font-extrabold leading-[42px] text-white">{money(credit)}</Text>
                    {expires ? (
                      <Text className="text-xs text-white/70">
                        Válido hasta el {expires.toLocaleDateString('es-MX', { day: 'numeric', month: 'long' })} a las {expires.toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit', hour12: false })}
                      </Text>
                    ) : null}
                  </>
                ) : (
                  <>
                    <Text className="text-xs text-white/75">Se entrega en efectivo</Text>
                    <Text className="text-[34px] font-extrabold leading-[42px] text-white">{money(cash.amount)}</Text>
                  </>
                )}
                {cash ? (
                  <View className="mt-2 flex-row items-center gap-3">
                    <Text className="flex-1 text-sm text-white">
                      {credit.gt(0) ? 'Y en efectivo, autorizado: ' : 'Autorizado por el supervisor'}
                      {credit.gt(0) ? <Text className="font-bold">{money(cash.amount)}</Text> : null}
                    </Text>
                    <Pressable accessibilityRole="button" onPress={() => setCash(null)} hitSlop={8}>
                      <Text className="text-sm font-bold text-gold">Quitar efectivo</Text>
                    </Pressable>
                  </View>
                ) : cashAllowed ? (
                  <Pressable accessibilityRole="button" onPress={() => setCashOpen(true)} hitSlop={8} className="mt-2 self-start active:opacity-70">
                    <Text className="text-sm font-bold text-gold">Dar una parte en efectivo (pide supervisor)</Text>
                  </Pressable>
                ) : null}
                {cashTooHigh ? <Text className="mt-1 text-sm font-bold text-amber-ring">El efectivo autorizado pasa del total: quítalo y pide otra autorización.</Text> : null}
              </View>
            ) : null}
          </>
        ) : !error && !searching ? (
          <View className="items-center gap-2 rounded-3xl bg-white px-6 py-10">
            <Ionicons name="arrow-undo-outline" size={28} color="#A9620D" />
            <Text className="text-center text-base text-muted">Escribe o escanea el folio del ticket para ver qué se puede devolver.</Text>
          </View>
        ) : null}
        {error ? <Notice>{error}</Notice> : null}
      </ScrollView>

      {sale && !blocked ? (
        <View className="pb-3">
          {missing ? (
            <View accessibilityRole="text" className="h-14 items-center justify-center rounded-full bg-soft px-6">
              <Text className="text-base font-bold text-muted">{missing}</Text>
            </View>
          ) : (
            <Button busy={busy} onPress={() => void submit()}>
              {`Registrar devolución de ${money(total)}`}
            </Button>
          )}
        </View>
      ) : null}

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
