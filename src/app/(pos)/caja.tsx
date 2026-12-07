import { useQuery, useQueryClient } from '@tanstack/react-query'
import { router } from 'expo-router'
import { useState } from 'react'
import { Pressable, ScrollView, Text, View } from 'react-native'
import { errorMessage } from '@/api/http'
import { Button, Card, Field, Notice, Screen, Title } from '@/components/ui'
import { addMovement, currentSession, MOVEMENT_LABEL, type MovementType, openSession } from '@/cash/session'
import { dec, money, toAmount } from '@/domain/money'
import { newId } from '@/lib/id'
import { session } from '@/security/session'
import { useSync } from '@/sync/engine'

const AMOUNT = /^\d+(\.\d{1,2})?$/
const STATUS = { OPEN: 'Abierta', PROVISIONAL: 'En cierre provisional', CLOSED: 'Cerrada' } as const

/**
 * Caja compartida (§7) desde el celular. Todos ven si se puede vender; quien tiene permiso de caja
 * ve el efectivo esperado, abre la sesión y registra entradas, retiros y gastos. Los ajustes y los
 * cortes se hacen en el panel, donde se ve qué celulares tienen pendientes (§11.12).
 */
export default function Caja() {
  const queryClient = useQueryClient()
  const noNetwork = useSync((s) => s.status === 'offline')
  const canOperate = session.can('CASH_OPERATE')
  const current = useQuery({ queryKey: ['cash-current'], queryFn: currentSession, enabled: !noNetwork, retry: false })
  const [opening, setOpening] = useState('')
  const [notes, setNotes] = useState('')
  const [type, setType] = useState<MovementType>('EXPENSE')
  const [amount, setAmount] = useState('')
  const [description, setDescription] = useState('')
  // Una clave por movimiento: si se reintenta tras un error de red, el servidor no lo duplica.
  const [movementKey, setMovementKey] = useState(newId)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null)
  const s = current.data

  const run = async (action: () => Promise<unknown>, ok: string) => {
    setBusy(true)
    setMessage(null)
    try {
      await action()
      setMessage({ tone: 'ok', text: ok })
      await queryClient.invalidateQueries({ queryKey: ['cash-current'] })
    } catch (e) {
      setMessage({ tone: 'error', text: errorMessage(e) })
    } finally {
      setBusy(false)
    }
  }

  const rows: [string, string | number][] = s
    ? [
        ['Fondo inicial', s.openingAmount],
        ['Ventas en efectivo', s.cashPayments],
        ['Entradas', s.cashIn],
        ['Retiros', s.cashOut],
        ['Gastos', s.expenses],
        ['Reembolsos', s.refunds],
        ['Ajustes', s.adjustments],
      ]
    : []

  return (
    <Screen>
      <ScrollView contentContainerClassName="gap-4 pb-8" keyboardShouldPersistTaps="handled">
        <Title subtitle="Una sola caja para todos los vendedores">Caja</Title>
        {noNetwork ? <Notice tone="warn">Sin conexión: la caja se consulta y se opera con internet.</Notice> : null}
        {current.error ? <Notice>{errorMessage(current.error)}</Notice> : null}

        {current.isSuccess && !s ? (
          <Card>
            <Text className="text-lg font-bold text-ink">No hay caja abierta</Text>
            <Text className="text-base text-muted">Mientras no se abra no se puede vender.</Text>
            {canOperate ? (
              <>
                <Field label="Fondo inicial" keyboardType="decimal-pad" value={opening} onChangeText={(v) => setOpening(v.replace(',', '.'))} error={opening && !AMOUNT.test(opening) ? 'Importe no válido' : null} />
                <Field label="Notas (opcional)" value={notes} onChangeText={setNotes} maxLength={500} />
                <Button busy={busy} disabled={!AMOUNT.test(opening)} onPress={() => void run(() => openSession(toAmount(opening), notes), 'Caja abierta: ya se puede vender.')}>
                  Abrir caja
                </Button>
              </>
            ) : null}
          </Card>
        ) : null}

        {s ? (
          <Card>
            <View className="flex-row items-center justify-between">
              <Text className="text-lg font-bold text-ink">{STATUS[s.status]}</Text>
              <Text className="text-sm text-muted">desde {new Date(s.openedAt).toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' })}</Text>
            </View>
            {s.status !== 'OPEN' ? <Text className="text-base text-amber-ink">En esta sesión ya no se vende: espera a que abran la siguiente.</Text> : null}
            {canOperate ? (
              <>
                {rows.map(([label, value]) => (
                  <View key={label} className="flex-row justify-between">
                    <Text className="text-base text-muted">{label}</Text>
                    <Text className="text-base text-ink">{money(value)}</Text>
                  </View>
                ))}
                <View className="flex-row items-baseline justify-between border-t border-line pt-2">
                  <Text className="text-lg text-muted">Efectivo esperado</Text>
                  <Text className="text-2xl font-bold text-ink">{money(s.expectedNow)}</Text>
                </View>
                <Text className="text-sm text-muted">Con lo que el servidor conoce ahora; faltan las ventas sin enviar de cada celular.</Text>
              </>
            ) : null}
          </Card>
        ) : null}

        {s?.status === 'OPEN' && canOperate ? (
          <Card>
            <Text className="text-lg font-bold text-ink">Registrar movimiento</Text>
            <View className="flex-row gap-2">
              {(Object.keys(MOVEMENT_LABEL) as MovementType[]).map((t) => (
                <Pressable
                  key={t}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: type === t }}
                  onPress={() => setType(t)}
                  className={`h-12 flex-1 items-center justify-center rounded-full ${type === t ? 'bg-ink' : 'bg-frame'}`}
                >
                  <Text className={`font-bold ${type === t ? 'text-white' : 'text-ink'}`}>{MOVEMENT_LABEL[t]}</Text>
                </Pressable>
              ))}
            </View>
            <Field label="Importe" keyboardType="decimal-pad" value={amount} onChangeText={(v) => setAmount(v.replace(',', '.'))} error={amount && (!AMOUNT.test(amount) || dec(amount).lte(0)) ? 'Importe no válido' : null} />
            <Field label="Descripción" value={description} onChangeText={setDescription} maxLength={500} hint={type === 'EXPENSE' ? 'Qué se pagó, por ejemplo "bolsas"' : undefined} />
            <Button
              busy={busy}
              disabled={!AMOUNT.test(amount) || dec(amount).lte(0) || !description.trim()}
              onPress={() =>
                void run(async () => {
                  await addMovement(s.id, type, toAmount(amount), description, movementKey)
                  setAmount('')
                  setDescription('')
                  setMovementKey(newId())
                }, `${MOVEMENT_LABEL[type]} registrado.`)
              }
            >
              {`Registrar ${MOVEMENT_LABEL[type].toLowerCase()}`}
            </Button>
            <Text className="text-sm text-muted">Los ajustes y el corte se hacen en el panel.</Text>
          </Card>
        ) : null}

        {message ? <Notice tone={message.tone}>{message.text}</Notice> : null}
        <Button variant="white" disabled={noNetwork} onPress={() => void current.refetch()}>
          Actualizar
        </Button>
        <Button variant="white" onPress={() => router.back()}>
          Volver
        </Button>
      </ScrollView>
    </Screen>
  )
}
