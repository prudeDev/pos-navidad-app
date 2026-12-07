import { router, useLocalSearchParams } from 'expo-router'
import { useState } from 'react'
import { KeyboardAvoidingView, Platform, Text } from 'react-native'
import { errorMessage } from '@/api/http'
import { Button, Card, Field, Notice, Screen, Title } from '@/components/ui'
import { forgetDevice } from '@/security/device'
import { lock } from '@/security/lock'
import { session } from '@/security/session'

function loginError(code: string, message: string): string {
  switch (code) {
    case 'INVALID_CREDENTIALS':
      return 'Usuario o contraseña incorrectos.'
    case 'DEVICE_NOT_ACTIVE':
    case 'DEVICE_NOT_AUTHORIZED':
      return 'Este celular ya no está autorizado. Pide al administrador que lo registre de nuevo.'
    default:
      return message
  }
}

export default function Login() {
  const { registered } = useLocalSearchParams<{ registered?: string }>()
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<{ code: string; message: string } | null>(null)

  const submit = async () => {
    if (!username.trim() || !password) return
    setBusy(true)
    setError(null)
    try {
      const failure = await session.login(username.trim(), password)
      if (failure) {
        setPassword('')
        return setError({ code: failure.code, message: failure.message })
      }
      await lock.unlocked()
      router.replace('/(pos)')
    } catch (e) {
      setError({ code: 'OFFLINE', message: errorMessage(e) })
    } finally {
      setBusy(false)
    }
  }

  const deviceRevoked = error?.code === 'DEVICE_NOT_ACTIVE' || error?.code === 'DEVICE_NOT_AUTHORIZED'

  return (
    <Screen className="justify-center">
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} className="gap-4">
        <Title subtitle="Entra con tu usuario para vender">POS Navidad</Title>
        {registered ? <Notice tone="ok">Celular registrado con el prefijo {registered}.</Notice> : null}
        <Card>
          <Field label="Usuario" autoCapitalize="none" autoCorrect={false} autoComplete="username" value={username} onChangeText={setUsername} returnKeyType="next" />
          <Field label="Contraseña" secureTextEntry autoComplete="current-password" value={password} onChangeText={setPassword} onSubmitEditing={() => void submit()} returnKeyType="go" />
          <Button busy={busy} disabled={!username.trim() || !password} onPress={() => void submit()}>
            Entrar
          </Button>
        </Card>
        {error ? <Notice>{loginError(error.code, error.message)}</Notice> : null}
        {deviceRevoked ? (
          <Button
            variant="white"
            onPress={async () => {
              await forgetDevice()
              router.replace('/registro')
            }}
          >
            Registrar de nuevo
          </Button>
        ) : null}
        <Text className="text-center text-sm text-muted">Sin internet se puede seguir vendiendo con la sesión ya abierta.</Text>
      </KeyboardAvoidingView>
    </Screen>
  )
}
