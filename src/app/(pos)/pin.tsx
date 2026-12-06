import { router } from 'expo-router'
import { useState } from 'react'
import { ScrollView } from 'react-native'
import { ApiError, apiFetch, errorMessage } from '@/api/http'
import { Button, Card, Field, Notice, Screen, Title } from '@/components/ui'
import { pinProblem } from '@/security/pin'
import { useSession } from '@/security/session'
import { syncNow } from '@/sync/engine'

/** Crear o cambiar el PIN personal (§11.8). Requiere conexión y la contraseña actual. */
export default function Pin() {
  const [password, setPassword] = useState('')
  const [pin, setPin] = useState('')
  const [confirm, setConfirm] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState(false)
  const problem = pin ? pinProblem(pin) : null
  const mismatch = confirm && confirm !== pin ? 'No coincide' : null

  const save = async () => {
    setBusy(true)
    setError(null)
    try {
      await apiFetch('/api/v1/auth/pin', { method: 'POST', body: JSON.stringify({ currentPassword: password, pin }) })
      // El hash nuevo llega al celular en la siguiente sincronización.
      await syncNow()
      useSession.setState((s) => ({ user: s.user ? { ...s.user, hasPin: true } : null }))
      setDone(true)
    } catch (e) {
      setError(e instanceof ApiError && e.code === 'INVALID_CREDENTIALS' ? 'La contraseña no es correcta.' : errorMessage(e))
    } finally {
      setPassword('')
      setBusy(false)
    }
  }

  return (
    <Screen>
      <ScrollView contentContainerClassName="gap-4 pb-8" keyboardShouldPersistTaps="handled">
        <Title subtitle="Con él desbloqueas la app, también sin internet. Son 6 dígitos y no se lo des a nadie.">Mi PIN</Title>
        {done ? (
          <Notice tone="ok">PIN guardado. Ya puedes usarlo para desbloquear este celular.</Notice>
        ) : (
          <Card>
            <Field label="Contraseña actual" secureTextEntry value={password} onChangeText={setPassword} />
            <Field label="PIN nuevo" keyboardType="number-pad" secureTextEntry maxLength={6} value={pin} onChangeText={(v) => setPin(v.replace(/\D/g, ''))} error={pin.length === 6 ? problem : null} />
            <Field label="Repite el PIN" keyboardType="number-pad" secureTextEntry maxLength={6} value={confirm} onChangeText={(v) => setConfirm(v.replace(/\D/g, ''))} error={mismatch} />
            <Button busy={busy} disabled={!password || !!problem || pin.length !== 6 || confirm !== pin} onPress={() => void save()}>
              Guardar PIN
            </Button>
          </Card>
        )}
        {error ? <Notice>{error}</Notice> : null}
        <Button variant="white" onPress={() => router.back()}>
          Volver
        </Button>
      </ScrollView>
    </Screen>
  )
}
