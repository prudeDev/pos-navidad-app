import Ionicons from '@expo/vector-icons/Ionicons'
import { useQuery } from '@tanstack/react-query'
import { router } from 'expo-router'
import { useState } from 'react'
import { Pressable, ScrollView, Text, TextInput, View } from 'react-native'
import { AuthorizeSheet } from '@/components/Authorize'
import { QrCode } from '@/components/QrCode'
import { type AppliedVoucher, VoucherSheet } from '@/components/VoucherSheet'
import { Button, Field, Notice, Screen } from '@/components/ui'
import type { DiscountType } from '@/domain/sale'
import { authorize } from '@/sales/authorize'
import { lineDiscountProblem, linePercent, saleDiscountPreview } from '@/sales/discounts'
import { dec, money, multiply, toAmount } from '@/domain/money'
import { cashSuggestions } from '@/sales/cash'
import { type BankAccount, bankAccount, bankQrText, groupDigits } from '@/sales/bank'
import { recordSale, SaleBlocked } from '@/sales/record'
import { type PaymentDraft, paymentProblem } from '@/sales/payments'
import { useOffline } from '@/sales/useOffline'
import { useSession } from '@/security/session'
import { type CartLine, cartTotals, finalPrice, quantityError, useCart } from '@/stores/cart'
import { syncNow, useSync } from '@/sync/engine'

type Mode = 'CASH' | 'TRANSFER' | 'MIXED'
const amountOk = (v: string) => /^\d+(\.\d{1,2})?$/.test(v)
/** Cantidad de la partida; 0 mientras está a medio escribir ("1.", ""). */
const quantityOf = (l: CartLine) => (/^\d+(\.\d+)?$/.test(l.quantity) ? dec(l.quantity) : dec(0))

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

  const [discountLine, setDiscountLine] = useState<CartLine | null>(null)
  const [saleDiscountOpen, setSaleDiscountOpen] = useState(false)

  const invalid = cart.lines.find((l) => quantityError(l))
  const totals = invalid ? null : cartTotals(cart.lines, cart.saleDiscount)
  const total = totals?.total ?? dec(0)
  const [voucher, setVoucher] = useState<AppliedVoucher | null>(null)
  const [voucherOpen, setVoucherOpen] = useState(false)
  // Lo que cubre el vale (si el total bajó, como máximo el total) y lo que falta por cobrar.
  const voucherAmount = voucher ? (dec(voucher.amount).gt(total) ? total : dec(voucher.amount)) : dec(0)
  const due = total.minus(voucherAmount)

  const voucherPayment: PaymentDraft[] = voucher && voucherAmount.gt(0) ? [{ method: 'STORE_CREDIT', amount: toAmount(voucherAmount), tokenHash: voucher.tokenHash, folio: voucher.folio, available: voucher.available }] : []
  const payments: PaymentDraft[] = voucherPayment.concat(due.lte(0) ? [] : (() => {
    const transfer = (amount: string): PaymentDraft => ({ method: 'TRANSFER', amount, bankName, reference })
    if (mode === 'CASH') return [{ method: 'CASH', amount: toAmount(due), tendered: tendered || toAmount(due) }]
    if (mode === 'TRANSFER') return [transfer(toAmount(due))]
    if (!amountOk(cashPart) || dec(cashPart).lte(0) || dec(cashPart).gte(due)) return []
    return [{ method: 'CASH', amount: toAmount(cashPart), tendered: toAmount(cashPart) }, transfer(toAmount(due.minus(cashPart)))]
  })())
  const tenderedError = mode === 'CASH' && tendered && (!amountOk(tendered) || dec(tendered).lt(due)) ? 'Lo recibido no alcanza' : null
  const problem = invalid ? 'Revisa las cantidades' : mode === 'MIXED' && due.gt(0) && payments.length === voucherPayment.length ? 'Indica cuánto se paga en efectivo (menos que lo que falta)' : paymentProblem(total, payments)
  const change = mode === 'CASH' && tendered && amountOk(tendered) && dec(tendered).gte(due) ? dec(tendered).minus(due) : null

  const charge = async () => {
    if (!user?.id) return
    setBusy(true)
    setError(null)
    try {
      const sale = await recordSale({ saleId: cart.saleId, lines: cart.lines, saleDiscount: cart.saleDiscount, payments, user: { id: user.id, fullName: user.fullName ?? user.username ?? '' } })
      cart.clear()
      void syncNow()
      router.replace({ pathname: '/(pos)/venta/[id]', params: { id: sale.id, nueva: '1' } })
    } catch (e) {
      setError(e instanceof SaleBlocked ? e.message : `No se pudo guardar la venta: ${e instanceof Error ? e.message : String(e)}`)
    } finally {
      setBusy(false)
    }
  }

  const suggestions = cashSuggestions(due)
  const step = (l: CartLine, delta: 1 | -1) => {
    const next = quantityOf(l).plus(delta)
    if (next.lte(0)) cart.remove(l.key)
    else cart.setQuantity(l.key, next.toString())
  }
  const showBreakdown = !!totals && (totals.itemDiscountTotal.gt(0) || !!cart.saleDiscount)

  return (
    <Screen>
      <View className="flex-row items-center gap-3">
        <Pressable accessibilityRole="button" accessibilityLabel="Regresar a Vender" onPress={() => router.back()} className="size-11 items-center justify-center rounded-full bg-white active:bg-soft">
          <Ionicons name="chevron-back" size={22} color="#1C1F1B" />
        </Pressable>
        <View className="flex-1">
          <Text className="text-2xl font-extrabold tracking-tight text-ink">Cobrar</Text>
          <Text className="text-xs text-muted">{cart.lines.length === 1 ? '1 producto' : `${cart.lines.length} productos`}</Text>
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel="Seguir agregando productos" onPress={() => router.back()} className="h-10 flex-row items-center gap-1 rounded-full border border-pine px-4 active:bg-pine-wash">
          <Ionicons name="add" size={16} color="#1F6E4A" />
          <Text className="text-sm font-bold text-pine">Agregar</Text>
        </Pressable>
      </View>

      <ScrollView contentContainerClassName="gap-3 pb-4" keyboardShouldPersistTaps="handled">
        <View className="gap-1 rounded-3xl bg-white p-4">
          {cart.lines.map((l, i) => {
            const err = quantityError(l)
            const lineTotal = err ? null : multiply(finalPrice(l), l.quantity)
            return (
              <View key={l.key} className={`gap-1 py-2.5 ${i ? 'border-t border-line' : ''}`}>
                <View className="flex-row items-center gap-2">
                  <View className="flex-1">
                    <Text className="text-[15px] font-bold leading-5 text-ink">{l.productName}</Text>
                    <Text className="text-xs text-muted">
                      {l.presentationName} ·{' '}
                      {l.discount ? (
                        <>
                          <Text className="line-through">{money(l.unitPrice)}</Text> <Text className="font-bold text-pine">{money(l.discount.finalUnitPrice)}</Text>
                        </>
                      ) : (
                        money(l.unitPrice)
                      )}
                    </Text>
                  </View>
                  <View className="flex-row items-center gap-1 rounded-full bg-frame p-1">
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={quantityOf(l).lte(1) ? `Quitar ${l.productName}` : `Uno menos de ${l.productName}`}
                      onPress={() => step(l, -1)}
                      className="size-9 items-center justify-center rounded-full bg-white active:bg-soft"
                    >
                      <Ionicons name={quantityOf(l).lte(1) ? 'trash-outline' : 'remove'} size={16} color="#1C1F1B" />
                    </Pressable>
                    <TextInput
                      accessibilityLabel={`Cantidad de ${l.productName}`}
                      keyboardType="decimal-pad"
                      value={l.quantity}
                      onChangeText={(q) => cart.setQuantity(l.key, q.replace(',', '.'))}
                      // Sin el relleno de fuente de Android el número no se corta en un campo tan bajo.
                      style={{ height: 36, minWidth: 40, paddingVertical: 0, paddingHorizontal: 4, fontSize: 16, includeFontPadding: false, textAlignVertical: 'center' }}
                      className={`text-center font-bold ${err ? 'text-red-ink' : 'text-ink'}`}
                    />
                    <Pressable accessibilityRole="button" accessibilityLabel={`Uno más de ${l.productName}`} onPress={() => step(l, 1)} className="size-9 items-center justify-center rounded-full bg-pine active:opacity-80">
                      <Ionicons name="add" size={18} color="#fff" />
                    </Pressable>
                  </View>
                  <Text className="w-[84px] text-right text-[15px] font-bold text-ink">{lineTotal ? money(lineTotal) : '—'}</Text>
                </View>
                <View className="flex-row items-center justify-between">
                  {err ? <Text className="text-xs text-red-ink">{err}</Text> : <View />}
                  <Pressable
                    accessibilityRole="button"
                    disabled={noNetwork && !l.discount}
                    onPress={() => (l.discount ? cart.setLineDiscount(l.key, undefined) : setDiscountLine(l))}
                    hitSlop={8}
                  >
                    <Text className={`text-xs font-bold ${l.discount ? 'text-red-ink' : noNetwork ? 'text-faint' : 'text-pine'}`}>{l.discount ? 'Quitar descuento' : 'Descuento en este producto'}</Text>
                  </Pressable>
                </View>
              </View>
            )
          })}
          {!cart.lines.length ? <Text className="py-6 text-center text-base text-muted">No hay productos en la venta.</Text> : null}

          {cart.lines.length && totals ? (
            <View className="flex-row gap-2 pt-2">
              {!cart.saleDiscount ? (
                <DashedButton disabled={noNetwork} onPress={() => setSaleDiscountOpen(true)}>
                  {noNetwork ? 'Descuento (con conexión)' : 'Descuento'}
                </DashedButton>
              ) : null}
              {!voucher ? (
                <DashedButton disabled={noNetwork} onPress={() => setVoucherOpen(true)}>
                  {noNetwork ? 'Vale (con conexión)' : 'Pagar con vale'}
                </DashedButton>
              ) : null}
            </View>
          ) : null}
        </View>

        {showBreakdown && totals ? (
          <View className="gap-1.5 rounded-3xl bg-white px-4 py-3">
            <Row label="Subtotal" value={money(totals.subtotal)} />
            {totals.itemDiscountTotal.gt(0) ? <Row label="Descuentos por producto" value={`-${money(totals.itemDiscountTotal)}`} tone="pine" /> : null}
            {cart.saleDiscount ? (
              <View className="flex-row items-center justify-between">
                <Pressable accessibilityRole="button" onPress={() => cart.setSaleDiscount(null)}>
                  <Text className="text-sm text-muted">
                    Descuento general{cart.saleDiscount.type === 'PERCENTAGE' ? ` ${cart.saleDiscount.value} %` : ''} · <Text className="font-bold text-red-ink">Quitar</Text>
                  </Text>
                </Pressable>
                <Text className="text-sm font-bold text-pine">-{money(totals.saleDiscountTotal)}</Text>
              </View>
            ) : null}
          </View>
        ) : null}

        <View className="flex-row items-center justify-between rounded-3xl bg-pine px-5 py-5">
          <Text className="text-base font-semibold text-white/85">Total</Text>
          <Text className="text-[34px] font-extrabold text-white">{money(total)}</Text>
        </View>

        {voucher ? (
          <View className="gap-1 rounded-3xl bg-white p-4">
            <View className="flex-row items-center justify-between">
              <Text className="text-sm text-ink">
                Vale {voucher.folio} · saldo {money(voucher.available)}
              </Text>
              <Pressable accessibilityRole="button" onPress={() => setVoucher(null)} hitSlop={8}>
                <Text className="text-sm font-bold text-red-ink">Quitar</Text>
              </Pressable>
            </View>
            <Text className="text-lg font-extrabold text-pine">Se aplican {money(voucherAmount)}</Text>
            <Text className="text-sm text-muted">{due.gt(0) ? `Falta ${money(due)}: elige cómo se paga.` : 'El vale cubre toda la venta.'}</Text>
          </View>
        ) : null}

        {due.gt(0) ? (
          <>
            <View className="flex-row gap-1 rounded-full bg-white p-1">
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
                  className={`h-11 flex-1 items-center justify-center rounded-full ${mode === m ? 'bg-pine-deep' : ''} ${noNetwork && m !== 'CASH' ? 'opacity-40' : ''}`}
                >
                  <Text className={`text-sm font-bold ${mode === m ? 'text-white' : 'text-ink-2'}`}>{label}</Text>
                </Pressable>
              ))}
            </View>

            <View className="gap-3 rounded-3xl bg-white p-4">
              {mode === 'CASH' ? (
                <>
                  <Text className="text-sm font-bold text-ink-2">¿Con cuánto paga?</Text>
                  <View className="flex-row gap-2">
                    {[['', 'Exacto'] as const, ...suggestions.map((v) => [v, money(v).replace('.00', '')] as const)].map(([value, label]) => {
                      const active = tendered === value || (value !== '' && amountOk(tendered) && dec(tendered).eq(value))
                      return (
                        <Pressable
                          key={label}
                          accessibilityRole="radio"
                          accessibilityLabel={value ? `Paga con ${money(value)}` : 'Paga exacto'}
                          accessibilityState={{ selected: active }}
                          onPress={() => setTendered(value)}
                          className={`h-12 flex-1 items-center justify-center rounded-2xl ${active ? 'border-2 border-pine bg-pine-wash' : 'bg-frame'}`}
                        >
                          <Text className={`text-sm font-bold ${active ? 'text-pine-dark' : 'text-ink'}`}>{label}</Text>
                        </Pressable>
                      )
                    })}
                  </View>
                  <View className="flex-row items-center gap-3">
                    <Text className="text-sm text-muted">Otra cantidad</Text>
                    <TextInput
                      accessibilityLabel="Recibido"
                      keyboardType="decimal-pad"
                      placeholder={toAmount(due)}
                      placeholderTextColor="#8C8F86"
                      value={tendered}
                      onChangeText={(v) => setTendered(v.replace(',', '.'))}
                      className={`h-12 flex-1 rounded-2xl bg-frame px-4 text-right text-lg font-bold text-ink ${tenderedError ? 'border border-red-ink' : ''}`}
                    />
                  </View>
                  {tenderedError ? <Text className="text-sm text-red-ink">{tenderedError}</Text> : null}
                  <View className="flex-row items-center justify-between rounded-2xl bg-pine-soft px-4 py-3">
                    <Text className="text-base font-semibold text-pine-dark">Cambio</Text>
                    <Text className="text-[28px] font-extrabold text-pine-dark">{money(change ?? 0)}</Text>
                  </View>
                </>
              ) : null}
              {mode === 'MIXED' ? (
                <Field label="Parte en efectivo" keyboardType="decimal-pad" value={cashPart} onChangeText={(v) => setCashPart(v.replace(',', '.'))} hint={payments.length > voucherPayment.length ? `Transferencia: ${money(due.minus(cashPart))}` : undefined} />
              ) : null}
              {mode !== 'CASH' ? (
                <>
                  <TransferAccount />
                  <Field label="Banco (opcional)" value={bankName} onChangeText={setBankName} />
                  <Field label="Referencia (opcional)" autoCapitalize="characters" value={reference} onChangeText={setReference} hint="La transferencia queda pendiente hasta que la confirme el supervisor" />
                </>
              ) : null}
            </View>
          </>
        ) : null}

        {noNetwork ? <Text className="text-center text-sm text-muted">Sin conexión solo se cobra en efectivo.</Text> : null}
        {offline?.level === 'blocked' ? <Notice>Pasó el tiempo máximo sin conexión: sincroniza antes de seguir vendiendo.</Notice> : null}
        {error ? <Notice>{error}</Notice> : null}
      </ScrollView>

      <View className="gap-1.5 pb-2">
        <Button busy={busy} disabled={!!problem || !cart.lines.length || offline?.level === 'blocked'} onPress={() => void charge()}>
          {`Cobrar ${money(total)}`}
        </Button>
        {problem && cart.lines.length ? <Text className="text-center text-sm text-muted">{problem}</Text> : null}
      </View>
      <LineDiscountSheet line={discountLine} onClose={() => setDiscountLine(null)} />
      <SaleDiscountSheet visible={saleDiscountOpen} onClose={() => setSaleDiscountOpen(false)} />
      <VoucherSheet visible={voucherOpen} due={total} onApply={setVoucher} onClose={() => setVoucherOpen(false)} />
    </Screen>
  )
}

function DashedButton({ children, onPress, disabled }: { children: string; onPress: () => void; disabled?: boolean }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      className={`h-11 flex-1 items-center justify-center rounded-full border border-dashed border-faint ${disabled ? 'opacity-50' : 'active:bg-frame'}`}
    >
      <Text className="text-sm font-semibold text-ink-2">{children}</Text>
    </Pressable>
  )
}

function Row({ label, value, tone }: { label: string; value: string; tone?: 'pine' }) {
  return (
    <View className="flex-row justify-between">
      <Text className="text-sm text-muted">{label}</Text>
      <Text className={`text-sm font-bold ${tone === 'pine' ? 'text-pine' : 'text-ink'}`}>{value}</Text>
    </View>
  )
}

/** Rebaja del precio de una partida: el supervisor autoriza el precio final exacto (§5.3). */
function LineDiscountSheet({ line, onClose }: { line: CartLine | null; onClose: () => void }) {
  const setLineDiscount = useCart((s) => s.setLineDiscount)
  const [price, setPrice] = useState('')
  const [reason, setReason] = useState('')
  const problem = line ? lineDiscountProblem(line.unitPrice, price) : null
  return (
    <AuthorizeSheet
      visible={!!line}
      title="Descuento en producto"
      canSubmit={!!line && !problem && !!reason.trim()}
      onClose={() => (setPrice(''), setReason(''), onClose())}
      onAuthorize={async ({ username, pin }) => {
        if (!line) return
        const finalUnitPrice = toAmount(price)
        const authorizationId = await authorize({
          requestType: 'ITEM_DISCOUNT',
          entityType: 'SALE_ITEM',
          entityId: line.key,
          originalAmount: toAmount(line.unitPrice),
          requestedAmount: finalUnitPrice,
          reason: reason.trim(),
          supervisorUsername: username,
          supervisorPin: pin,
        })
        setLineDiscount(line.key, { finalUnitPrice, authorizationId, reason: reason.trim() })
        setPrice('')
        setReason('')
      }}
    >
      {line ? (
        <>
          <Text className="text-base text-ink">
            {line.productName} · {line.presentationName}
          </Text>
          <Text className="text-sm text-muted">Precio de lista {money(line.unitPrice)}</Text>
          <Field
            label="Precio nuevo por unidad"
            keyboardType="decimal-pad"
            value={price}
            onChangeText={(v) => setPrice(v.replace(',', '.'))}
            error={price && problem ? problem : null}
            hint={price && !problem ? `Rebaja de ${linePercent(line.unitPrice, price)} %` : undefined}
          />
          <Field label="Motivo" value={reason} onChangeText={setReason} maxLength={500} />
        </>
      ) : null}
    </AuthorizeSheet>
  )
}

/** Descuento general al cobrar, fijo o por porcentaje, sobre lo que queda tras las rebajas (§5.3). */
function SaleDiscountSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const { lines, saleId, setSaleDiscount } = useCart()
  const [type, setType] = useState<DiscountType>('PERCENTAGE')
  const [value, setValue] = useState('')
  const [reason, setReason] = useState('')
  const preview = saleDiscountPreview(lines, type, value)
  const ok = !('problem' in preview)
  return (
    <AuthorizeSheet
      visible={visible}
      title="Descuento general"
      canSubmit={ok && !!reason.trim()}
      onClose={() => (setValue(''), setReason(''), onClose())}
      onAuthorize={async ({ username, pin }) => {
        if ('problem' in preview) return
        const authorizationId = await authorize({
          requestType: 'SALE_DISCOUNT',
          entityType: 'SALE',
          entityId: saleId,
          originalAmount: preview.base,
          requestedAmount: preview.amount,
          reason: reason.trim(),
          supervisorUsername: username,
          supervisorPin: pin,
        })
        setSaleDiscount({ type, value: type === 'FIXED' ? toAmount(value) : value, amount: preview.amount, authorizationId, reason: reason.trim() })
        setValue('')
        setReason('')
      }}
    >
      <View className="flex-row gap-2">
        {(
          [
            ['PERCENTAGE', 'Porcentaje'],
            ['FIXED', 'Importe fijo'],
          ] as const
        ).map(([t, label]) => (
          <Pressable
            key={t}
            accessibilityRole="radio"
            accessibilityState={{ selected: type === t }}
            onPress={() => (setType(t), setValue(''))}
            className={`h-12 flex-1 items-center justify-center rounded-full ${type === t ? 'bg-ink' : 'bg-frame'}`}
          >
            <Text className={`font-bold ${type === t ? 'text-white' : 'text-ink'}`}>{label}</Text>
          </Pressable>
        ))}
      </View>
      <Field
        label={type === 'PERCENTAGE' ? 'Porcentaje' : 'Importe'}
        keyboardType="decimal-pad"
        value={value}
        onChangeText={(v) => setValue(v.replace(',', '.'))}
        error={value && 'problem' in preview ? preview.problem : null}
        hint={'amount' in preview ? `Descuento de ${money(preview.amount)} (${preview.percent} %) sobre ${money(preview.base)}` : undefined}
      />
      <Field label="Motivo" value={reason} onChangeText={setReason} maxLength={500} />
    </AuthorizeSheet>
  )
}

/** Datos de la cuenta para que el cliente transfiera: los lee en pantalla o escanea el QR con su cámara. */
function TransferAccount() {
  const account = useQuery({ queryKey: ['bank-account'], queryFn: bankAccount })
  const [showQr, setShowQr] = useState(true)
  const a: BankAccount | null | undefined = account.data
  if (!a) return account.isSuccess ? <Text className="text-sm text-muted">Pide al administrador que capture la cuenta para transferencias en el panel.</Text> : null
  const rows: [string, string][] = [
    ['Banco', a.bank],
    ['Titular', a.holder],
    ['CLABE', groupDigits(a.clabe)],
    ['Cuenta', a.accountNumber],
    ['Tarjeta', groupDigits(a.cardNumber)],
  ].filter(([, v]) => v) as [string, string][]
  return (
    <View className="gap-2 rounded-2xl bg-pine-wash p-4">
      <View className="flex-row items-center justify-between">
        <Text className="text-base font-bold text-pine-deep">Datos para transferir</Text>
        <Pressable accessibilityRole="button" onPress={() => setShowQr((v) => !v)} hitSlop={8}>
          <Text className="text-sm font-bold text-pine">{showQr ? 'Ocultar QR' : 'Mostrar QR'}</Text>
        </Pressable>
      </View>
      {rows.map(([label, value]) => (
        <View key={label} className="flex-row justify-between gap-3">
          <Text className="text-sm text-muted">{label}</Text>
          <Text selectable className="flex-1 text-right text-base font-bold text-ink">
            {value}
          </Text>
        </View>
      ))}
      {showQr ? (
        <>
          <QrCode data={bankQrText(a)} label="QR con los datos de la cuenta" cell={4} />
          <Text className="text-center text-xs text-muted">El cliente lo escanea con la cámara de su celular y copia los datos en su app del banco.</Text>
        </>
      ) : null}
    </View>
  )
}
