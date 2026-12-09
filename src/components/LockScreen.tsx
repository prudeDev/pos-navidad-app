import Ionicons from '@expo/vector-icons/Ionicons'
import { useQuery } from '@tanstack/react-query'
import { router } from 'expo-router'
import { StatusBar } from 'expo-status-bar'
import { useState } from 'react'
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, Text, TextInput, useWindowDimensions, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { errorMessage } from '@/api/http'
import { deviceIdentity } from '@/security/device'
import { MAX_PIN_FAILURES, lock, pinAvailable, UnlockError, useLock } from '@/security/lock'
import { session, useSession } from '@/security/session'
import { useSync } from '@/sync/engine'
import { Button, Rings } from './ui'

const ROWS = [
  ['1', '2', '3'],
  ['4', '5', '6'],
  ['7', '8', '9'],
  ['', '0', '⌫'],
] as const
type Key = (typeof ROWS)[number][number]

const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join('') || '?'

/** Pantalla de bloqueo: teclado de PIN (funciona sin internet) y, como alternativa, la contraseña con conexión. */
export function LockScreen() {
  const user = useSession((s) => s.user)
  const failures = useLock((s) => s.failures)
  const pending = useSync((s) => s.pending)
  const device = useQuery({ queryKey: ['device-identity'], queryFn: deviceIdentity })
  const { width, height } = useWindowDimensions()
  const [pin, setPin] = useState('')
  const [password, setPassword] = useState('')
  const [usePassword, setUsePassword] = useState(!pinAvailable || failures >= MAX_PIN_FAILURES)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const forcePassword = !pinAvailable || failures >= MAX_PIN_FAILURES
  const name = user?.fullName ?? user?.username ?? ''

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

  const press = (key: Key) => {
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

  const switchMode = (toPassword: boolean) => {
    setUsePassword(toPassword)
    setError(null)
    setPin('')
  }

  return (
    <SafeAreaView className="flex-1 overflow-hidden bg-pine-deep">
      <StatusBar style="light" />
      <Rings x={width * 1.05} y={height * 0.8} count={24} step={38} />
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} className="flex-1 px-6 pb-4 pt-10">
        <View className="items-center gap-1">
          <View className="mb-3 size-20 items-center justify-center rounded-full bg-gold">
            <Text className="text-2xl font-extrabold text-pine-deep">{initials(name)}</Text>
          </View>
          <Text className="text-2xl font-extrabold text-white">{name}</Text>
          <Text className="text-sm text-white/70">App bloqueada{device.data?.folioPrefix ? ` · celular ${device.data.folioPrefix}` : ''}</Text>
        </View>

        {usePassword ? (
          <View className="flex-1 justify-center gap-3">
            <Text className="text-center text-sm text-white/80">Escribe tu contraseña (requiere conexión)</Text>
            <TextInput
              accessibilityLabel="Contraseña"
              secureTextEntry
              autoFocus
              value={password}
              onChangeText={setPassword}
              onSubmitEditing={() => void tryPassword()}
              returnKeyType="go"
              placeholder="Contraseña"
              placeholderTextColor="#8C8F86"
              className="h-14 rounded-full bg-white px-5 text-lg text-ink"
            />
            <Button variant="white" busy={busy} disabled={!password} onPress={() => void tryPassword()}>
              Desbloquear
            </Button>
            {error ? (
              <Text accessibilityRole="alert" className="text-center text-sm font-bold text-gold-soft">
                {error}
              </Text>
            ) : null}
          </View>
        ) : (
          <View className="flex-1 justify-center gap-6">
            <View className="items-center gap-3">
              <View accessibilityLabel={`PIN: ${pin.length} de 6 dígitos`} className="flex-row gap-3">
                {Array.from({ length: 6 }, (_, i) => (
                  <View key={i} className={`size-4 rounded-full border-2 ${i < pin.length ? 'border-gold bg-gold' : 'border-white/70'}`} />
                ))}
              </View>
              <View className="h-5 justify-center">
                {busy ? (
                  <ActivityIndicator size="small" color="#fff" />
                ) : (
                  <Text accessibilityRole={error ? 'alert' : undefined} className={`text-center text-sm ${error ? 'font-bold text-gold-soft' : 'text-white/80'}`}>
                    {error ?? 'Escribe tu PIN de 6 dígitos'}
                  </Text>
                )}
              </View>
            </View>
            <View className="gap-4">
              {ROWS.map((row, r) => (
                <View key={r} className="flex-row justify-center gap-6">
                  {row.map((key, c) => (
                    <Pressable
                      key={c}
                      accessibilityRole="button"
                      accessibilityLabel={key === '⌫' ? 'Borrar' : key || undefined}
                      disabled={!key || busy}
                      onPress={() => press(key)}
                      className={`size-[76px] items-center justify-center rounded-full ${key === '⌫' || !key ? '' : 'bg-white/10 active:bg-white/25'}`}
                    >
                      {key === '⌫' ? <Ionicons name="backspace-outline" size={28} color="#fff" /> : <Text className="text-3xl font-bold text-white">{key}</Text>}
                    </Pressable>
                  ))}
                </View>
              ))}
            </View>
          </View>
        )}

        <View className="gap-3">
          <View className="flex-row gap-3">
            {!forcePassword ? (
              <Pressable accessibilityRole="button" onPress={() => switchMode(!usePassword)} className="h-12 flex-1 items-center justify-center rounded-full border border-white/40 active:bg-white/10">
                <Text className="text-sm font-bold text-white">{usePassword ? 'Usar PIN' : 'Usar contraseña'}</Text>
              </Pressable>
            ) : null}
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ disabled: pending > 0 }}
              disabled={pending > 0}
              onPress={async () => {
                await session.logout()
                router.replace('/login')
              }}
              className={`h-12 flex-1 items-center justify-center rounded-full border border-white/40 ${pending > 0 ? 'opacity-40' : 'active:bg-white/10'}`}
            >
              <Text className="text-sm font-bold text-white">Cambiar usuario</Text>
            </Pressable>
          </View>
          <Text className="text-center text-xs text-white/60">
            {pending > 0
              ? 'Hay ventas por enviar: no se puede cambiar de usuario'
              : !pinAvailable
                ? 'Este celular no admite PIN: desbloquea con la contraseña'
                : failures >= MAX_PIN_FAILURES
                  ? 'Demasiados PIN incorrectos: solo con contraseña'
                  : 'El PIN funciona también sin internet'}
          </Text>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  )
}
