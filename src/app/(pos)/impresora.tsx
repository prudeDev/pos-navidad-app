import { useQuery, useQueryClient } from '@tanstack/react-query'
import { router } from 'expo-router'
import { useState } from 'react'
import { Pressable, ScrollView, Text, View } from 'react-native'
import { TicketPreview } from '@/components/TicketPreview'
import { Button, Card, Notice, Screen, Title } from '@/components/ui'
import { pairedPrinters, printingAvailable, printLines, selectedPrinter, selectPrinter, ticketSettings } from '@/printing/printer'
import { testTicket } from '@/printing/ticket'

/** Elegir la impresora entre las emparejadas en Android y probarla (§8). */
export default function Impresora() {
  const queryClient = useQueryClient()
  const current = useQuery({ queryKey: ['printer'], queryFn: selectedPrinter })
  const devices = useQuery({ queryKey: ['paired-printers'], queryFn: pairedPrinters, enabled: printingAvailable, retry: false })
  const settings = useQuery({ queryKey: ['ticket-settings'], queryFn: ticketSettings })
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null)
  const test = settings.data ? testTicket(settings.data) : []

  return (
    <Screen>
      <ScrollView contentContainerClassName="gap-4 pb-8">
        <Title subtitle="Primero emparéjala en los ajustes de Bluetooth de Android (contraseña 1234).">Impresora</Title>
        {!printingAvailable ? <Notice tone="warn">En iPhone no se imprime: comparte el ticket desde la venta. La impresora Bluetooth solo funciona en Android.</Notice> : null}
        {devices.error ? <Notice>{devices.error instanceof Error ? devices.error.message : String(devices.error)}</Notice> : null}
        <Card>
          {devices.data?.length === 0 ? <Text className="text-base text-muted">No hay dispositivos emparejados.</Text> : null}
          {devices.data?.map((d) => {
            const selected = current.data?.address === d.address
            return (
              <Pressable
                key={d.address}
                accessibilityRole="radio"
                accessibilityState={{ selected }}
                onPress={async () => {
                  await selectPrinter(d)
                  await queryClient.invalidateQueries({ queryKey: ['printer'] })
                }}
                className={`flex-row items-center justify-between rounded-2xl px-4 py-3 ${selected ? 'bg-pine-soft' : 'bg-frame'}`}
              >
                <View>
                  <Text className="text-base font-bold text-ink">{d.name}</Text>
                  <Text className="text-xs text-muted">{d.address}</Text>
                </View>
                {selected ? <Text className="font-bold text-pine">Elegida</Text> : null}
              </Pressable>
            )
          })}
          <Button variant="white" onPress={() => void devices.refetch()}>
            Actualizar lista
          </Button>
        </Card>
        {test.length ? <TicketPreview lines={test} /> : null}
        {message ? <Notice tone={message.tone}>{message.text}</Notice> : null}
        <Button
          busy={busy}
          disabled={!current.data || !printingAvailable}
          onPress={async () => {
            setBusy(true)
            setMessage(null)
            try {
              await printLines(test)
              setMessage({ tone: 'ok', text: 'Revisa que los acentos y la ñ salgan bien y que el papel se corte.' })
            } catch (e) {
              setMessage({ tone: 'error', text: e instanceof Error ? e.message : String(e) })
            } finally {
              setBusy(false)
            }
          }}
        >
          Imprimir prueba
        </Button>
        <Button variant="white" onPress={() => router.back()}>
          Volver
        </Button>
      </ScrollView>
    </Screen>
  )
}
