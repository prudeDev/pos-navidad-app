import type { ReactNode } from 'react'
import { ActivityIndicator, Pressable, Text, TextInput, type TextInputProps, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'

/** Componentes base con los mismos colores del panel; botones grandes para usarse de pie con una mano. */

export function Screen({ children, className = '' }: { children: ReactNode; className?: string }) {
  return (
    <SafeAreaView className="flex-1 bg-frame" edges={['top', 'bottom']}>
      <View className={`flex-1 gap-4 px-5 pt-4 ${className}`}>{children}</View>
    </SafeAreaView>
  )
}

export function Title({ children, subtitle }: { children: ReactNode; subtitle?: ReactNode }) {
  return (
    <View className="gap-1">
      <Text className="text-3xl font-bold tracking-tight text-ink">{children}</Text>
      {subtitle ? <Text className="text-base text-muted">{subtitle}</Text> : null}
    </View>
  )
}

export function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <View className={`gap-3 rounded-3xl bg-white p-5 ${className}`}>{children}</View>
}

type ButtonProps = { children: ReactNode; onPress?: () => void; variant?: 'primary' | 'white' | 'danger'; busy?: boolean; disabled?: boolean; accessibilityLabel?: string }

export function Button({ children, onPress, variant = 'primary', busy, disabled, accessibilityLabel }: ButtonProps) {
  const inactive = disabled || busy
  const tone = { primary: 'bg-pine', white: 'bg-white', danger: 'bg-red-ink' }[variant]
  const text = variant === 'white' ? 'text-ink' : 'text-white'
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled: !!inactive, busy: !!busy }}
      disabled={inactive}
      onPress={onPress}
      className={`h-14 flex-row items-center justify-center gap-2 rounded-full px-6 ${tone} ${inactive ? 'opacity-50' : 'active:opacity-80'}`}
    >
      {busy ? <ActivityIndicator color={variant === 'white' ? '#151A17' : '#fff'} /> : null}
      <Text className={`text-base font-bold ${text}`}>{children}</Text>
    </Pressable>
  )
}

export function Field({ label, hint, error, ...input }: TextInputProps & { label: string; hint?: string; error?: string | null }) {
  return (
    <View className="gap-1.5">
      <Text className="text-sm font-bold text-ink-2">{label}</Text>
      <TextInput
        accessibilityLabel={label}
        placeholderTextColor="#A3ABA6"
        className={`h-14 rounded-2xl border bg-frame px-4 text-lg text-ink ${error ? 'border-red-ink' : 'border-line'}`}
        {...input}
      />
      {error ? <Text className="text-sm text-red-ink">{error}</Text> : hint ? <Text className="text-sm text-muted">{hint}</Text> : null}
    </View>
  )
}

export function Notice({ children, tone = 'error' }: { children: ReactNode; tone?: 'error' | 'ok' | 'warn' }) {
  const style = { error: 'bg-red-soft text-red-ink', ok: 'bg-pine-soft text-pine-dark', warn: 'bg-amber-soft text-amber-ink' }[tone]
  return (
    <Text accessibilityRole="alert" className={`overflow-hidden rounded-2xl px-4 py-3 text-base ${style}`}>
      {children}
    </Text>
  )
}
