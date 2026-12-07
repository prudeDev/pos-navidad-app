import { CameraView, useCameraPermissions } from 'expo-camera'
import { useRef, useState } from 'react'
import { KeyboardAvoidingView, Modal, Platform, ScrollView, Text, View } from 'react-native'
import { ApiError, apiFetch, errorMessage } from '@/api/http'
import { type Dec, dec, money, toAmount } from '@/domain/money'
import { tokenHash } from '@/returns/voucher'
import { Button, Field, Notice } from './ui'

export type AppliedVoucher = { tokenHash: string; folio: string; available: string; amount: string }

type Validation = { folio: string; status: string; availableAmount: string | number; expiresAt: string; usable: boolean; reason: string | null }

/**
 * Pago con vale (§10.2): se escanea el QR, el servidor dice su saldo y el vendedor aplica hasta
 * ese importe. El canje real ocurre cuando la venta llega al servidor, en la misma transacción.
 */
export function VoucherSheet({ visible, due, onApply, onClose }: { visible: boolean; due: Dec; onApply: (v: AppliedVoucher) => void; onClose: () => void }) {
  const [permission, requestPermission] = useCameraPermissions()
  const [scanning, setScanning] = useState(false)
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [found, setFound] = useState<(Validation & { token: string }) | null>(null)
  const [amount, setAmount] = useState('')
  const handled = useRef(false)

  const reset = () => {
    setScanning(false)
    setCode('')
    setFound(null)
    setAmount('')
    setError(null)
    handled.current = false
  }

  const validate = async (token: string) => {
    if (!token.trim()) return
    setBusy(true)
    setError(null)
    try {
      const v = await apiFetch<Validation>('/api/v1/vouchers/validate', { method: 'POST', body: JSON.stringify({ token: token.trim() }) })
      if (!v.usable) {
        setError(`El vale ${v.folio} no se puede usar: ${v.reason ?? v.status}.`)
        return
      }
      const available = dec(v.availableAmount)
      setFound({ ...v, token: token.trim() })
      setAmount(toAmount(available.lt(due) ? available : due))
    } catch (e) {
      setError(e instanceof ApiError && e.status === 404 ? 'El código no corresponde a ningún vale.' : errorMessage(e))
    } finally {
      handled.current = false
      setBusy(false)
    }
  }

  const max = found ? (dec(found.availableAmount).lt(due) ? dec(found.availableAmount) : due) : dec(0)
  const amountProblem = found && (!/^\d+(\.\d{1,2})?$/.test(amount) || dec(amount).lte(0) || dec(amount).gt(max)) ? `Entre $0.01 y ${money(max)}` : null

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={() => (reset(), onClose())}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} className="flex-1 justify-end bg-ink/40">
        <View className="max-h-[92%] rounded-t-3xl bg-white">
          <ScrollView contentContainerClassName="gap-4 p-5 pb-10" keyboardShouldPersistTaps="handled">
            <Text className="text-2xl font-bold text-ink">Pagar con vale</Text>
            {found ? (
              <>
                <Notice tone="ok">
                  Vale {found.folio}: saldo {money(found.availableAmount)}, vence el {new Date(found.expiresAt).toLocaleDateString('es-MX', { day: 'numeric', month: 'long' })}.
                </Notice>
                <Field label="Importe a aplicar" keyboardType="decimal-pad" value={amount} onChangeText={(v) => setAmount(v.replace(',', '.'))} error={amountProblem} hint={`Máximo ${money(max)}`} />
                <Button
                  disabled={!!amountProblem}
                  onPress={async () => {
                    onApply({ tokenHash: await tokenHash(found.token), folio: found.folio, available: toAmount(found.availableAmount), amount: toAmount(amount) })
                    reset()
                    onClose()
                  }}
                >
                  {`Aplicar ${amountProblem ? '' : money(amount)}`}
                </Button>
              </>
            ) : (
              <>
                {scanning ? (
                  <View className="h-72 overflow-hidden rounded-3xl bg-ink">
                    <CameraView
                      style={{ flex: 1 }}
                      barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
                      onBarcodeScanned={({ data }) => {
                        if (handled.current) return
                        handled.current = true
                        setScanning(false)
                        void validate(data)
                      }}
                    />
                  </View>
                ) : (
                  <Button
                    busy={busy}
                    onPress={async () => {
                      if (!permission?.granted && !(await requestPermission()).granted) return setError('Sin permiso de cámara: escribe el código.')
                      handled.current = false
                      setScanning(true)
                    }}
                  >
                    Escanear QR del vale
                  </Button>
                )}
                <Field label="O escribe el código" autoCapitalize="none" autoCorrect={false} value={code} onChangeText={setCode} onSubmitEditing={() => void validate(code)} />
                <Button variant="white" busy={busy} disabled={!code.trim()} onPress={() => void validate(code)}>
                  Consultar saldo
                </Button>
              </>
            )}
            {error ? <Notice>{error}</Notice> : null}
            <Button variant="white" onPress={() => (reset(), onClose())}>
              Cancelar
            </Button>
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  )
}
