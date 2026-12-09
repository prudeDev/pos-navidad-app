import Ionicons from '@expo/vector-icons/Ionicons'
import { router } from 'expo-router'
import { Pressable, Text, View } from 'react-native'

type Tab = 'vender' | 'ventas' | 'devolucion' | 'ajustes'

const TABS = [
  { key: 'vender', label: 'Vender', icon: 'search', href: '/(pos)' },
  { key: 'ventas', label: 'Ventas de hoy', icon: 'receipt-outline', href: '/(pos)/ventas' },
  { key: 'devolucion', label: 'Devolución', icon: 'arrow-undo-outline', href: '/(pos)/devolucion' },
  { key: 'ajustes', label: 'Ajustes', icon: 'settings-outline', href: '/(pos)/ajustes' },
] as const

/** Barra inferior de las cuatro secciones de la app; `navigate` regresa a la pantalla si ya está abierta. */
export function BottomNav({ current }: { current: Tab }) {
  return (
    <View accessibilityRole="tablist" className="flex-row gap-1 border-t border-line bg-white px-3 pb-2 pt-2">
      {TABS.map((t) => {
        const active = t.key === current
        return (
          <Pressable
            key={t.key}
            accessibilityRole="tab"
            accessibilityLabel={t.label}
            accessibilityState={{ selected: active }}
            onPress={() => (active ? undefined : router.navigate(t.href))}
            className={`flex-1 items-center gap-0.5 rounded-2xl py-2 ${active ? 'bg-pine-wash' : 'active:bg-soft'}`}
          >
            <Ionicons name={t.icon} size={22} color={active ? '#155438' : '#6B6F66'} />
            <Text numberOfLines={1} className={`text-[11px] ${active ? 'font-bold text-pine-dark' : 'text-muted'}`}>
              {t.label}
            </Text>
          </Pressable>
        )
      })}
    </View>
  )
}
