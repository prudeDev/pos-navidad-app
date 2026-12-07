import { useQuery } from '@tanstack/react-query'
import { CameraView, useCameraPermissions } from 'expo-camera'
import { Link, router } from 'expo-router'
import { useDeferredValue, useRef, useState } from 'react'
import { FlatList, Pressable, Text, TextInput, View } from 'react-native'
import { knownSession } from '@/cash/session'
import { searchCatalog } from '@/catalog/search'
import { Notice, Screen } from '@/components/ui'
import { dec, money } from '@/domain/money'
import { useOffline } from '@/sales/useOffline'
import { cartTotals, useCart } from '@/stores/cart'
import { useSession } from '@/security/session'
import { useSync } from '@/sync/engine'

/** Búsqueda del catálogo local: funciona sin internet. La venta se arma sobre esta pantalla. */
export default function Catalogo() {
  const user = useSession((s) => s.user)
  const sync = useSync()
  const [query, setQuery] = useState('')
  const deferred = useDeferredValue(query)
  const [scanning, setScanning] = useState(false)
  const [permission, requestPermission] = useCameraPermissions()
  const lastScan = useRef(0)
  const cart = useCart()
  const offline = useOffline()
  const total = cartTotals(cart.lines, cart.saleDiscount)?.total ?? dec(0)
  const cash = useQuery({ queryKey: ['cash-known', sync.lastSyncAt], queryFn: knownSession })
  const results = useQuery({ queryKey: ['catalog-search', deferred, sync.lastSyncAt], queryFn: () => searchCatalog(deferred) })

  return (
    <Screen>
      <View className="flex-row items-center justify-between">
        <View>
          <Text className="text-sm text-muted">Hola, {user?.fullName?.split(' ')[0]}</Text>
          <Text className="text-2xl font-bold text-ink">Buscar producto</Text>
        </View>
        <Link href="/(pos)/ajustes" asChild>
          <Pressable accessibilityRole="button" accessibilityLabel="Ajustes y sincronización" className="flex-row items-center gap-2 rounded-full bg-white px-4 py-2">
            <View className={`size-2.5 rounded-full ${sync.status === 'offline' ? 'bg-amber-ink' : sync.status === 'error' ? 'bg-red-ink' : 'bg-pine'}`} />
            <Text className="text-sm font-bold text-ink">{sync.pending ? `${sync.pending} por enviar` : sync.status === 'offline' ? 'Sin conexión' : 'Al día'}</Text>
          </Pressable>
        </Link>
      </View>

      <View className="flex-row gap-2">
        <TextInput
          accessibilityLabel="Buscar por nombre, código o código de barras"
          placeholder="Nombre, código o código de barras"
          placeholderTextColor="#A3ABA6"
          autoCorrect={false}
          value={query}
          onChangeText={setQuery}
          className="h-14 flex-1 rounded-2xl border border-line bg-white px-4 text-lg text-ink"
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Escanear código de barras"
          onPress={async () => {
            if (!permission?.granted && !(await requestPermission()).granted) return
            setScanning((s) => !s)
          }}
          className="h-14 items-center justify-center rounded-2xl bg-pine px-4"
        >
          <Text className="font-bold text-white">{scanning ? 'Cerrar' : 'Escanear'}</Text>
        </Pressable>
      </View>

      {scanning ? (
        <View className="h-48 overflow-hidden rounded-3xl bg-ink">
          <CameraView
            style={{ flex: 1 }}
            barcodeScannerSettings={{ barcodeTypes: ['ean13', 'ean8', 'upc_a', 'upc_e', 'code128', 'code39'] }}
            onBarcodeScanned={({ data }) => {
              // La cámara reporta el mismo código muchas veces por segundo.
              if (Date.now() - lastScan.current < 1500) return
              lastScan.current = Date.now()
              setQuery(data)
              setScanning(false)
            }}
          />
        </View>
      ) : null}

      {sync.status === 'error' && sync.error ? <Notice>{sync.error}</Notice> : null}
      {cash.isSuccess && cash.data?.status !== 'OPEN' && sync.lastSyncAt ? (
        <Link href="/(pos)/caja" asChild>
          <Pressable accessibilityRole="button">
            <Notice tone="warn">No hay caja abierta: no se puede cobrar. Toca para ver la caja.</Notice>
          </Pressable>
        </Link>
      ) : null}
      {offline?.level === 'blocked' ? (
        <Notice>{Number.isFinite(offline.elapsedMinutes) ? `Llevas ${Math.floor(offline.elapsedMinutes / 60)} h ${offline.elapsedMinutes % 60} min sin sincronizar: no se puede vender hasta conectarse.` : 'Falta la primera sincronización: conéctate para descargar el catálogo y la caja.'}</Notice>
      ) : offline?.level === 'warn' ? (
        <Notice tone="warn">Llevas {offline.elapsedMinutes} min sin conexión. A los {offline.maxMinutes} min el celular deja de vender.</Notice>
      ) : null}

      <FlatList
        data={results.data ?? []}
        keyExtractor={(p) => p.productId}
        keyboardShouldPersistTaps="handled"
        contentContainerClassName="gap-2 pb-8"
        ListEmptyComponent={
          <Text className="py-8 text-center text-base text-muted">{deferred.trim() ? 'No hay productos con esa búsqueda.' : sync.lastSyncAt ? 'Escribe o escanea para buscar.' : 'Descargando el catálogo…'}</Text>
        }
        renderItem={({ item }) => (
          <View className="gap-2 rounded-3xl bg-white p-4">
            <View className="flex-row items-baseline justify-between gap-2">
              <Text className="flex-1 text-lg font-bold text-ink">{item.name}</Text>
              <Text className="text-xs text-muted">{item.internalCode}</Text>
            </View>
            {item.presentations.map((p) => (
              <Pressable
                key={p.id}
                accessibilityRole="button"
                accessibilityLabel={`Agregar ${item.name}, ${p.name}`}
                onPress={() =>
                  cart.add({ presentationId: p.id, productName: item.name, presentationName: p.name, unitPrice: p.salePrice, factorToBase: p.factorToBase, basePrecision: item.basePrecision })
                }
                className="flex-row items-center justify-between rounded-2xl bg-frame px-3 py-3 active:bg-pine-soft"
              >
                <Text className="text-base text-ink-2">{p.name}</Text>
                <View className="flex-row items-center gap-3">
                  <Text className="text-base font-bold text-ink">{money(p.salePrice)}</Text>
                  <Text className="text-xl font-bold text-pine">+</Text>
                </View>
              </Pressable>
            ))}
          </View>
        )}
      />
      {cart.lines.length ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Ver carrito y cobrar"
          onPress={() => router.push('/(pos)/carrito')}
          className="mb-2 flex-row items-center justify-between rounded-full bg-pine px-6 py-4 active:opacity-80"
        >
          <Text className="text-base font-bold text-white">{cart.lines.length === 1 ? '1 producto' : `${cart.lines.length} productos`}</Text>
          <Text className="text-lg font-bold text-white">Cobrar {money(total)}</Text>
        </Pressable>
      ) : (
        <View className="mb-2 flex-row justify-center gap-8">
          <Link href="/(pos)/ventas" className="py-3 text-base font-bold text-pine">
            Ventas de hoy
          </Link>
          <Link href="/(pos)/devolucion" className="py-3 text-base font-bold text-pine">
            Devolución
          </Link>
        </View>
      )}
    </Screen>
  )
}
