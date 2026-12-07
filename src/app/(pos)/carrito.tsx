import { router } from 'expo-router'
import { useState } from 'react'
import { Pressable, ScrollView, Text, TextInput, View } from 'react-native'
import { AuthorizeSheet } from '@/components/Authorize'
import { type AppliedVoucher, VoucherSheet } from '@/components/VoucherSheet'
import { Button, Card, Field, Notice, Screen, Title } from '@/components/ui'
import type { DiscountType } from '@/domain/sale'
import { authorize } from '@/sales/authorize'
import { lineDiscountProblem, linePercent, saleDiscountPreview } from '@/sales/discounts'
import { dec, money, toAmount } from '@/domain/money'
import { recordSale, SaleBlocked } from '@/sales/record'
import { type PaymentDraft, paymentProblem } from '@/sales/payments'
import { useOffline } from '@/sales/useOffline'
import { useSession } from '@/security/session'
import { type CartLine, cartTotals, quantityError, useCart } from '@/stores/cart'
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
                      {l.presentationName} ·{' '}
                      {l.discount ? (
                        <>
                          <Text className="line-through">{money(l.unitPrice)}</Text> <Text className="font-bold text-pine">{money(l.discount.finalUnitPrice)}</Text>
                        </>
                      ) : (
                        money(l.unitPrice)
                      )}
                    </Text>
                    <Pressable
                      accessibilityRole="button"
                      disabled={noNetwork && !l.discount}
                      onPress={() => (l.discount ? cart.setLineDiscount(l.key, undefined) : setDiscountLine(l))}
                      className="self-start py-1"
                    >
                      <Text className={`text-sm font-bold ${l.discount ? 'text-red-ink' : noNetwork ? 'text-faint' : 'text-pine'}`}>{l.discount ? 'Quitar descuento' : 'Descuento'}</Text>
                    </Pressable>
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
          {totals && (totals.itemDiscountTotal.gt(0) || cart.saleDiscount) ? (
            <>
              <View className="flex-row justify-between">
                <Text className="text-base text-muted">Subtotal</Text>
                <Text className="text-base text-ink">{money(totals.subtotal)}</Text>
              </View>
              {totals.itemDiscountTotal.gt(0) ? (
                <View className="flex-row justify-between">
                  <Text className="text-base text-muted">Descuentos por producto</Text>
                  <Text className="text-base text-pine">-{money(totals.itemDiscountTotal)}</Text>
                </View>
              ) : null}
              {cart.saleDiscount ? (
                <View className="flex-row items-center justify-between">
                  <Pressable accessibilityRole="button" onPress={() => cart.setSaleDiscount(null)}>
                    <Text className="text-base text-muted">
                      Descuento general{cart.saleDiscount.type === 'PERCENTAGE' ? ` ${cart.saleDiscount.value} %` : ''} · <Text className="font-bold text-red-ink">Quitar</Text>
                    </Text>
                  </Pressable>
                  <Text className="text-base text-pine">-{money(totals.saleDiscountTotal)}</Text>
                </View>
              ) : null}
            </>
          ) : null}
          <View className="flex-row items-baseline justify-between">
            <Text className="text-lg text-muted">Total</Text>
            <Text className="text-3xl font-bold text-ink">{money(total)}</Text>
          </View>
        </Card>

        {!cart.saleDiscount && cart.lines.length && totals ? (
          <Button variant="white" disabled={noNetwork} onPress={() => setSaleDiscountOpen(true)}>
            {noNetwork ? 'Descuento general (requiere conexión)' : 'Descuento general'}
          </Button>
        ) : null}

        {voucher ? (
          <Card>
            <View className="flex-row items-center justify-between">
              <Text className="text-base text-ink">
                Vale {voucher.folio} · saldo {money(voucher.available)}
              </Text>
              <Pressable accessibilityRole="button" onPress={() => setVoucher(null)}>
                <Text className="font-bold text-red-ink">Quitar</Text>
              </Pressable>
            </View>
            <Text className="text-lg font-bold text-pine">Se aplican {money(voucherAmount)}</Text>
            {due.gt(0) ? <Text className="text-base text-muted">Falta {money(due)}: elige cómo se paga.</Text> : <Text className="text-base text-muted">El vale cubre toda la venta.</Text>}
          </Card>
        ) : cart.lines.length && totals ? (
          <Button variant="white" disabled={noNetwork} onPress={() => setVoucherOpen(true)}>
            {noNetwork ? 'Pagar con vale (requiere conexión)' : 'Pagar con vale'}
          </Button>
        ) : null}

        <View className={`flex-row gap-2 ${due.lte(0) ? 'hidden' : ''}`}>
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

        <Card className={due.lte(0) ? 'hidden' : ''}>
          {mode === 'CASH' ? (
            <>
              <Field label="Recibido" keyboardType="decimal-pad" placeholder={toAmount(due)} value={tendered} onChangeText={(v) => setTendered(v.replace(',', '.'))} error={tenderedError} hint="Vacío si pagan exacto" />
              {change ? <Text className="text-2xl font-bold text-pine">Cambio: {money(change)}</Text> : null}
            </>
          ) : null}
          {mode === 'MIXED' ? <Field label="Parte en efectivo" keyboardType="decimal-pad" value={cashPart} onChangeText={(v) => setCashPart(v.replace(',', '.'))} hint={payments.length ? `Transferencia: ${money(due.minus(cashPart))}` : undefined} /> : null}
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
      <LineDiscountSheet line={discountLine} onClose={() => setDiscountLine(null)} />
      <SaleDiscountSheet visible={saleDiscountOpen} onClose={() => setSaleDiscountOpen(false)} />
      <VoucherSheet visible={voucherOpen} due={total} onApply={setVoucher} onClose={() => setVoucherOpen(false)} />
    </Screen>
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
