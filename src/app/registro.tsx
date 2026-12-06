import { CameraView, useCameraPermissions } from 'expo-camera'
import { router } from 'expo-router'
import { useRef, useState } from 'react'
import { ScrollView, Text, View } from 'react-native'
import { ApiError, errorMessage } from '@/api/http'
import { Button, Card, Field, Notice, Screen, Title } from '@/components/ui'
import { apiUrl, canChangeApiUrl, setApiUrl } from '@/config'
import { registerDevice } from '@/security/device'

/** Registro del celular con el código QR de un solo uso que genera el panel en Dispositivos. */
export default function Registro() {
  const [permission, requestPermission] = useCameraPermissions()
  const [scanning, setScanning] = useState(false)
  const [code, setCode] = useState('')
  const [server, setServer] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const handled = useRef(false)

  const submit = async (value: string) => {
    if (!value.trim()) return
    setBusy(true)
    setError(null)
    try {
      if (canChangeApiUrl && server.trim()) await setApiUrl(server)
      const device = await registerDevice(value)
      router.replace({ pathname: '/login', params: { registered: device.folioPrefix } })
    } catch (e) {
      handled.current = false
      setError(e instanceof ApiError && e.status === 404 ? 'El código no existe o ya se usó. Genera otro en el panel.' : errorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Screen>
      <ScrollView contentContainerClassName="gap-4 pb-8" keyboardShouldPersistTaps="handled">
        <Title subtitle="Una sola vez por celular. En el panel ve a Dispositivos → Generar código QR.">Registrar este celular</Title>
        {scanning ? (
          <View className="h-80 overflow-hidden rounded-3xl bg-ink">
            <CameraView
              style={{ flex: 1 }}
              facing="back"
              barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
              onBarcodeScanned={({ data }) => {
                if (handled.current) return
                handled.current = true
                setScanning(false)
                setCode(data)
                void submit(data)
              }}
            />
          </View>
        ) : (
          <Button
            busy={busy}
            onPress={async () => {
              if (!permission?.granted && !(await requestPermission()).granted) return setError('Sin permiso de cámara: escribe el código a mano.')
              handled.current = false
              setScanning(true)
            }}
          >
            Escanear código QR
          </Button>
        )}
        <Card>
          <Field label="O escribe el código" autoCapitalize="characters" autoCorrect={false} value={code} onChangeText={setCode} onSubmitEditing={() => void submit(code)} returnKeyType="send" />
          {canChangeApiUrl ? (
            <Field
              label="Servidor (solo en desarrollo)"
              placeholder="http://192.168.1.50:8080"
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="url"
              value={server}
              onChangeText={setServer}
              onFocus={async () => !server && setServer(await apiUrl())}
            />
          ) : null}
          <Button variant="white" busy={busy} disabled={!code.trim()} onPress={() => void submit(code)}>
            Registrar
          </Button>
        </Card>
        {error ? <Notice>{error}</Notice> : null}
        <Text className="text-center text-sm text-muted">El celular recibe su prefijo de folio (A01, A02…) y un secreto que solo él conoce.</Text>
      </ScrollView>
    </Screen>
  )
}
