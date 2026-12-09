import Ionicons from '@expo/vector-icons/Ionicons'
import { useQuery } from '@tanstack/react-query'
import { router } from 'expo-router'
import { ActivityIndicator, Pressable, ScrollView, Text, View } from 'react-native'
import { knownSession } from '@/cash/session'
import { BottomNav } from '@/components/BottomNav'
import { Screen } from '@/components/ui'
import { dec, money } from '@/domain/money'
import { returnsSince } from '@/returns/history'
import { salesSince, SYNC_LABEL } from '@/sales/history'
import type { PaymentPayload } from '@/sales/payments'
import { deviceIdentity } from '@/security/device'
import { useSession } from '@/security/session'
import { syncNow, useSync } from '@/sync/engine'

const TONE = { PENDING: 'text-amber-ink', APPLIED: 'text-pine', REJECTED: 'text-red-ink', CONFLICT: 'text-amber-ink' } as const
const METHOD_LABEL: Record<string, string> = { CASH: 'Efectivo', TRANSFER: 'Transferencia', STORE_CREDIT: 'Vale' }
const hhmm = (iso: string) => new Date(iso).toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' })

type Movement = { key: string; at: string; folio: string; detail: string; amount: string; tag: string; tone: string; kind: 'sale' | 'return'; onPress: () => void }

/** Ventas y devoluciones de hoy en este celular, con su estado de envío y la caja compartida. */
export default function Ventas() {
  const user = useSession((s) => s.user)
  const sync = useSync()
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  const key = [today.toDateString(), sync.lastSyncAt, sync.pending]
  const { data: sales = [] } = useQuery({ queryKey: ['sales-today', ...key], queryFn: () => salesSince(today) })
  const { data: returns = [] } = useQuery({ queryKey: ['returns-today', ...key], queryFn: () => returnsSince(today) })
  const device = useQuery({ queryKey: ['device-identity'], queryFn: deviceIdentity })
  const cash = useQuery({ queryKey: ['cash-known', sync.lastSyncAt], queryFn: knownSession })

  // Una venta rechazada por el servidor no cuenta como vendida.
  const valid = sales.filter((v) => v.syncStatus !== 'REJECTED')
  const total = valid.reduce((s, v) => s.plus(v.total), dec(0))
  const credit = returns.reduce((s, r) => s.plus(r.creditAmount), dec(0))
  const [whole, cents] = money(total).split('.')
  const summary = [
    valid.length === 1 ? '1 venta' : `${valid.length} ventas`,
    sales.length > valid.length ? `${sales.length - valid.length} rechazada${sales.length - valid.length === 1 ? '' : 's'}` : null,
    returns.length ? `${returns.length === 1 ? '1 devolución' : `${returns.length} devoluciones`}${credit.gt(0) ? ` en vale de ${money(credit)}` : ''}` : null,
  ]
    .filter(Boolean)
    .join(' · ')

  const movements: Movement[] = [
    ...sales.map((v): Movement => {
      const methods = [...new Set((v.payload as { payments: PaymentPayload[] }).payments.map((p) => METHOD_LABEL[p.method] ?? p.method))].join(' + ')
      const transferOpen = v.hasTransfer && v.transferStatus !== 'CONFIRMED' && v.syncStatus !== 'REJECTED'
      return {
        key: v.id,
        at: v.createdAt,
        folio: v.folio,
        detail: `${hhmm(v.createdAt)} · ${methods} · ${v.itemCount === 1 ? '1 producto' : `${v.itemCount} productos`}`,
        amount: money(v.total),
        tag: transferOpen ? (v.transferStatus === 'REJECTED' ? 'Saldo por cobrar' : 'Transferencia por confirmar') : SYNC_LABEL[v.syncStatus ?? 'PENDING'],
        tone: transferOpen ? (v.transferStatus === 'REJECTED' ? 'text-red-ink' : 'text-amber-ink') : TONE[v.syncStatus ?? 'PENDING'],
        kind: 'sale',
        onPress: () => router.push({ pathname: '/(pos)/venta/[id]', params: { id: v.id } }),
      }
    }),
    ...returns.map((r): Movement => {
      const sent = r.syncStatus === 'APPLIED'
      return {
        key: r.id,
        at: r.createdAt,
        folio: r.folio,
        detail: `${hhmm(r.createdAt)} · Devolución de ${r.saleFolio}`,
        amount: `-${money(r.totalAmount)}`,
        tag: !sent ? SYNC_LABEL[r.syncStatus ?? 'PENDING'] : dec(r.creditAmount).gt(0) ? (dec(r.cashAmount).gt(0) ? 'Vale y efectivo' : 'En vale') : 'En efectivo',
        tone: sent ? 'text-amber-ink' : TONE[r.syncStatus ?? 'PENDING'],
        kind: 'return',
        onPress: () => router.push({ pathname: '/(pos)/devolucion/[id]', params: { id: r.id } }),
      }
    }),
  ].sort((a, b) => b.at.localeCompare(a.at))

  const syncing = sync.status === 'syncing'
  const offline = sync.status === 'offline'
  const session = cash.data

  return (
    <Screen footer={<BottomNav current="ventas" />} className="pb-0">
      <View className="flex-row items-center gap-3">
        <View className="flex-1">
          <Text className="text-xs text-muted" numberOfLines={1}>
            {user?.fullName}
            {device.data?.folioPrefix ? ` · celular ${device.data.folioPrefix}` : ''}
          </Text>
          <Text className="text-2xl font-extrabold tracking-tight text-ink">Ventas de hoy</Text>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Sincronizar ahora"
          accessibilityState={{ disabled: syncing || offline, busy: syncing }}
          disabled={syncing || offline}
          onPress={() => void syncNow()}
          className={`h-10 flex-row items-center gap-1.5 rounded-full bg-white px-4 ${syncing || offline ? 'opacity-60' : 'active:bg-soft'}`}
        >
          {syncing ? <ActivityIndicator size="small" color="#1F6E4A" /> : <Ionicons name={offline ? 'cloud-offline-outline' : 'sync'} size={16} color="#1F6E4A" />}
          <Text className="text-sm font-bold text-pine">{offline ? 'Sin conexión' : 'Sincronizar'}</Text>
        </Pressable>
      </View>

      <ScrollView contentContainerClassName="gap-3 pb-4" showsVerticalScrollIndicator={false}>
        <View className="gap-0.5 rounded-3xl bg-pine px-5 py-4">
          <Text className="text-sm font-semibold text-white/85">Vendido en este celular</Text>
          <Text className="leading-[50px] text-white">
            <Text className="text-[40px] font-extrabold">{whole}</Text>
            <Text className="text-2xl font-extrabold">.{cents}</Text>
          </Text>
          <Text className="text-xs text-white/75">{summary}</Text>
        </View>

        <View className="flex-row gap-3">
          <View className="flex-1 gap-0.5 rounded-3xl bg-white p-4">
            <Text className="text-xs text-muted">Por enviar</Text>
            <Text className="text-2xl font-extrabold text-ink">{sync.pending}</Text>
            <Text className={`text-xs font-bold ${sync.pending ? 'text-amber-ink' : 'text-pine'}`}>{sync.pending ? 'Se envían con conexión' : 'Todo en el servidor'}</Text>
          </View>
          <View className="flex-1 gap-0.5 rounded-3xl bg-white p-4">
            <Text className="text-xs text-muted">Última sincronización</Text>
            <Text className="text-2xl font-extrabold text-ink">{sync.lastSyncAt ? hhmm(sync.lastSyncAt) : '—'}</Text>
            <Text className={`text-xs ${sync.status === 'error' ? 'font-bold text-red-ink' : 'text-muted'}`} numberOfLines={2}>
              {sync.status === 'error' ? (sync.error ?? 'Error al sincronizar') : sync.lastSyncAt ? 'Hora de este celular' : 'Aún no desde que se abrió'}
            </Text>
          </View>
        </View>

        <View className="rounded-3xl bg-white px-4 pb-1 pt-4">
          <Text className="pb-1 text-base font-bold text-ink">Movimientos</Text>
          {movements.length ? (
            movements.map((m, i) => (
              <Pressable key={m.key} accessibilityRole="button" onPress={m.onPress} className={`flex-row items-center gap-3 py-3 active:opacity-70 ${i ? 'border-t border-line' : ''}`}>
                <View className={`size-10 items-center justify-center rounded-xl ${m.kind === 'sale' ? 'bg-pine-wash' : 'bg-gold-soft'}`}>
                  <Ionicons name={m.kind === 'sale' ? 'receipt-outline' : 'arrow-undo-outline'} size={18} color={m.kind === 'sale' ? '#1F6E4A' : '#A9620D'} />
                </View>
                <View className="flex-1">
                  <Text className="text-[15px] font-bold text-ink">{m.folio}</Text>
                  <Text className="text-xs text-muted" numberOfLines={2}>
                    {m.detail}
                  </Text>
                </View>
                <View className="items-end">
                  <Text className="text-[15px] font-bold text-ink">{m.amount}</Text>
                  <Text className={`text-[11px] font-bold ${m.tone}`}>{m.tag}</Text>
                </View>
              </Pressable>
            ))
          ) : (
            <Text className="py-6 text-center text-base text-muted">Todavía no hay ventas hoy.</Text>
          )}
        </View>

        <View className="flex-row items-center gap-3 rounded-3xl bg-pine-deep px-4 py-3">
          <View className="flex-1">
            <Text className="text-xs text-white/70">Caja compartida</Text>
            <Text className="text-base font-bold text-white">{session ? (session.openedAt ? `Abierta desde las ${hhmm(session.openedAt)}` : 'Abierta') : 'Sin caja abierta'}</Text>
          </View>
          <Pressable accessibilityRole="button" onPress={() => router.push('/(pos)/caja')} className="h-10 items-center justify-center rounded-full bg-frame px-4 active:opacity-80">
            <Text className="text-sm font-bold text-pine-dark">Ver caja</Text>
          </Pressable>
        </View>
      </ScrollView>
    </Screen>
  )
}
