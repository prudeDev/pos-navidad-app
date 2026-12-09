import Ionicons from '@expo/vector-icons/Ionicons'
import type { ComponentProps, ReactNode } from 'react'
import { ActivityIndicator, Pressable, Text, TextInput, type TextInputProps, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'

/** Componentes base con los mismos colores del panel; botones grandes para usarse de pie con una mano. */

/** `footer` va pegado abajo, fuera del margen lateral (la barra de navegación). */
export function Screen({ children, className = '', footer }: { children: ReactNode; className?: string; footer?: ReactNode }) {
  return (
    <SafeAreaView className="flex-1 bg-frame" edges={footer ? ['top'] : ['top', 'bottom']}>
      <View className={`flex-1 gap-4 px-5 pt-4 ${className}`}>{children}</View>
      {footer ? (
        <SafeAreaView edges={['bottom']} className="bg-white">
          {footer}
        </SafeAreaView>
      ) : null}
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

type ButtonProps = {
  children: ReactNode
  onPress?: () => void
  variant?: 'primary' | 'white' | 'danger' | 'soft' | 'outline'
  icon?: ComponentProps<typeof Ionicons>['name']
  busy?: boolean
  disabled?: boolean
  accessibilityLabel?: string
  className?: string
}

export function Button({ children, onPress, variant = 'primary', icon, busy, disabled, accessibilityLabel, className = '' }: ButtonProps) {
  const inactive = disabled || busy
  const tone = { primary: 'bg-pine', white: 'bg-white', danger: 'bg-red-ink', soft: 'bg-pine-soft', outline: 'border-2 border-pine bg-white' }[variant]
  const text = { primary: 'text-white', white: 'text-ink', danger: 'text-white', soft: 'text-pine-dark', outline: 'text-pine' }[variant]
  const color = { primary: '#fff', white: '#1C1F1B', danger: '#fff', soft: '#155438', outline: '#1F6E4A' }[variant]
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled: !!inactive, busy: !!busy }}
      disabled={inactive}
      onPress={onPress}
      className={`h-14 flex-row items-center justify-center gap-2 rounded-full px-6 ${tone} ${inactive ? 'opacity-50' : 'active:opacity-80'} ${className}`}
    >
      {busy ? <ActivityIndicator color={color} /> : icon ? <Ionicons name={icon} size={20} color={color} /> : null}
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
        placeholderTextColor="#8C8F86"
        className={`h-14 rounded-2xl border bg-frame px-4 text-lg text-ink ${error ? 'border-red-ink' : 'border-line'}`}
        {...input}
      />
      {error ? <Text className="text-sm text-red-ink">{error}</Text> : hint ? <Text className="text-sm text-muted">{hint}</Text> : null}
    </View>
  )
}

/** Arcos concéntricos tenues de los fondos verdes; el contenedor debe llevar `overflow-hidden`. */
export function Rings({ x, y, count = 10, step = 44 }: { x: number; y: number; count?: number; step?: number }) {
  return (
    <View pointerEvents="none" className="absolute inset-0">
      {Array.from({ length: count }, (_, i) => {
        const r = step * (i + 1)
        return <View key={i} style={{ position: 'absolute', left: x - r, top: y - r, width: r * 2, height: r * 2, borderRadius: r, borderWidth: 1, borderColor: 'rgba(255,255,255,0.07)' }} />
      })}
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
