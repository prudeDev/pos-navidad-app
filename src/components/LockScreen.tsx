import { router } from 'expo-router'
import { useState } from 'react'
import { KeyboardAvoidingView, Platform, Pressable, Text, View } from 'react-native'
import { errorMessage } from '@/api/http'
import { MAX_PIN_FAILURES, lock, pinAvailable, UnlockError, useLock } from '@/security/lock'
import { session, useSession } from '@/security/session'
import { useSync } from '@/sync/engine'
import { Button, Field, Notice, Screen, Title } from './ui'

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', '⌫'] as const

/** Pantalla de bloqueo: teclado de PIN y, como alternativa, la contraseña con conexión. */
export function LockScreen() {
  const user = useSession((s) => s.user)
  const failures = useLock((s) => s.failures)
  const pending = useSync((s) => s.pending)
  const [pin, setPin] = useState('')
  const [password, setPassword] = useState('')
  const [usePassword, setUsePassword] = useState(!pinAvailable || failures >= MAX_PIN_FAILURES)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const forcePassword = !pinAvailable || failures >= MAX_PIN_FAILURES

  const tryPin = async (value: string) => {
    setBusy(true)
    setError(null)
    try {
      await lock.unlockWithPin(value)
    } catch (e) {
      setPin('')
      setError(e instanceof UnlockError ? e.message : errorMessage(e))
      if (useLock.getState().failures >= MAX_PIN_FAILURES) setUsePassword(true)
    } finally {
      setBusy(false)
    }
  }

  const press = (key: (typeof KEYS)[number]) => {
    if (busy || !key) return
    if (key === '⌫') return setPin((p) => p.slice(0, -1))
    const next = (pin + key).slice(0, 6)
    setPin(next)
    if (next.length === 6) void tryPin(next)
  }

  const tryPassword = async () => {
    setBusy(true)
    setError(null)
    try {
      await lock.unlockWithPassword(password)
      setPassword('')
    } catch (e) {
      setPassword('')
      setError(e instanceof UnlockError ? e.message : errorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Screen className="justify-center">
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} className="gap-5">
        <Title subtitle={user?.fullName ?? undefined}>App bloqueada</Title>
        {usePassword ? (
          <>
            <Field label="Contraseña" secureTextEntry autoFocus value={password} onChangeText={setPassword} onSubmitEditing={() => void tryPassword()} returnKeyType="go" hint="Requiere conexión" />
            <Button busy={busy} disabled={!password} onPress={() => void tryPassword()}>
              Desbloquear
            </Button>
            {!forcePassword ? (
              <Button variant="white" onPress={() => (setUsePassword(false), setError(null))}>
                Usar PIN
              </Button>
            ) : null}
          </>
        ) : (
          <>
            <View accessibilityLabel={`PIN: ${pin.length} de 6 dígitos`} className="flex-row justify-center gap-3">
              {Array.from({ length: 6 }, (_, i) => (
                <View key={i} className={`size-4 rounded-full ${i < pin.length ? 'bg-ink' : 'bg-line'}`} />
              ))}
            </View>
            <View className="flex-row flex-wrap justify-center gap-3">
              {KEYS.map((key, i) => (
                <Pressable
                  key={i}
                  accessibilityRole="button"
                  accessibilityLabel={key === '⌫' ? 'Borrar' : key || undefined}
                  disabled={!key || busy}
                  onPress={() => press(key)}
                  className={`h-16 w-[30%] items-center justify-center rounded-2xl ${key ? 'bg-white active:bg-line' : ''}`}
                >
                  <Text className="text-2xl font-bold text-ink">{key}</Text>
                </Pressable>
              ))}
            </View>
            <Button variant="white" onPress={() => (setUsePassword(true), setError(null))}>
              Usar contraseña
            </Button>
          </>
        )}
        {error ? <Notice>{error}</Notice> : null}
        <Pressable
          accessibilityRole="button"
          disabled={pending > 0}
          onPress={async () => {
            await session.logout()
            router.replace('/login')
          }}
          className="py-2"
        >
          <Text className={`text-center text-base font-bold ${pending > 0 ? 'text-faint' : 'text-pine'}`}>
            {pending > 0 ? 'Hay ventas por enviar: no se puede cambiar de usuario' : 'Cambiar de usuario'}
          </Text>
        </Pressable>
      </KeyboardAvoidingView>
    </Screen>
  )
}
