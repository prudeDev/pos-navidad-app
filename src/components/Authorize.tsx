import { type ReactNode, useState } from 'react'
import { KeyboardAvoidingView, Modal, Platform, ScrollView, Text, View } from 'react-native'
import { authorizationError } from '@/sales/authorize'
import { Button, Field, Notice } from './ui'

/**
 * Hoja para que el supervisor autorice en el celular del vendedor (§5.5). El contenido propio
 * de cada operación va en `children`; `onAuthorize` recibe usuario y PIN y llama al API.
 */
export function AuthorizeSheet({
  visible,
  title,
  children,
  canSubmit,
  onAuthorize,
  onClose,
}: {
  visible: boolean
  title: string
  children: ReactNode
  canSubmit: boolean
  onAuthorize: (supervisor: { username: string; pin: string }) => Promise<void>
  onClose: () => void
}) {
  const [username, setUsername] = useState('')
  const [pin, setPin] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const close = () => {
    setPin('')
    setError(null)
    onClose()
  }

  const submit = async () => {
    setBusy(true)
    setError(null)
    try {
      await onAuthorize({ username: username.trim(), pin })
      setPin('')
      setUsername('')
      onClose()
    } catch (e) {
      setPin('')
      setError(authorizationError(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={close}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} className="flex-1 justify-end bg-ink/40">
        <View className="max-h-[90%] rounded-t-3xl bg-white">
          <ScrollView contentContainerClassName="gap-4 p-5 pb-10" keyboardShouldPersistTaps="handled">
            <Text className="text-2xl font-bold text-ink">{title}</Text>
            {children}
            <View className="gap-3 rounded-3xl bg-frame p-4">
              <Text className="text-sm font-bold text-ink-2">Autoriza un supervisor</Text>
              <Field label="Usuario del supervisor" autoCapitalize="none" autoCorrect={false} value={username} onChangeText={setUsername} />
              <Field label="PIN" keyboardType="number-pad" secureTextEntry maxLength={6} value={pin} onChangeText={(v) => setPin(v.replace(/\D/g, ''))} />
            </View>
            {error ? <Notice>{error}</Notice> : null}
            <Button busy={busy} disabled={!canSubmit || !username.trim() || pin.length !== 6} onPress={() => void submit()}>
              Autorizar
            </Button>
            <Button variant="white" onPress={close}>
              Cancelar
            </Button>
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  )
}
