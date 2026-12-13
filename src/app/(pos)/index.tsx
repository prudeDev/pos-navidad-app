import Ionicons from '@expo/vector-icons/Ionicons'
import { useQuery } from '@tanstack/react-query'
import { CameraView, useCameraPermissions } from 'expo-camera'
import { Link, router } from 'expo-router'
import { useDeferredValue, useRef, useState } from 'react'
import { FlatList, Image, Modal, Pressable, ScrollView, Text, TextInput, View } from 'react-native'
import { knownSession } from '@/cash/session'
import { useImageUri } from '@/catalog/image'
import { type CatalogHit, searchCatalog, sellableCategories } from '@/catalog/search'
import { BottomNav } from '@/components/BottomNav'
import { Notice, Screen } from '@/components/ui'
import { dec, money } from '@/domain/money'
import { useOffline } from '@/sales/useOffline'
import { deviceIdentity } from '@/security/device'
import { lock } from '@/security/lock'
import { session, useSession } from '@/security/session'
import { cartTotals, useCart } from '@/stores/cart'
import { useSync } from '@/sync/engine'

type Presentation = CatalogHit['presentations'][number]

const initials = (name = '') =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join('')

/** Con un número impar de productos, un hueco al final para que la última tarjeta no ocupe todo el ancho. */
const withSpacer = (items: CatalogHit[]): (CatalogHit | null)[] => (items.length % 2 ? [...items, null] : items)

/**
 * Vender: catálogo local en cuadrícula (funciona sin internet). Un toque agrega una pieza; si el producto
 * se vende en varias presentaciones, primero se elige cuál. La barra de abajo lleva a cobrar.
 */
export default function Vender() {
  const user = useSession((s) => s.user)
  const sync = useSync()
  const [query, setQuery] = useState('')
  const deferred = useDeferredValue(query)
  const [category, setCategory] = useState<string | null>(null)
  const [scanning, setScanning] = useState(false)
  const [choosing, setChoosing] = useState<CatalogHit | null>(null)
  const [permission, requestPermission] = useCameraPermissions()
  const lastScan = useRef(0)
  const cart = useCart()
  const offline = useOffline()
  const total = cartTotals(cart.lines, cart.saleDiscount)?.total ?? dec(0)
  const device = useQuery({ queryKey: ['device-identity'], queryFn: deviceIdentity })
  const cash = useQuery({ queryKey: ['cash-known', sync.lastSyncAt], queryFn: knownSession })
  const categories = useQuery({ queryKey: ['categories', sync.lastSyncAt], queryFn: sellableCategories })
  const results = useQuery({
    queryKey: ['catalog-search', deferred, category, sync.lastSyncAt],
    queryFn: () => searchCatalog(deferred, { categoryId: category }),
  })

  const add = (item: CatalogHit, p: Presentation) =>
    cart.add({ presentationId: p.id, productName: item.name, presentationName: p.name, unitPrice: p.salePrice, factorToBase: p.factorToBase, basePrecision: item.basePrecision })
  const pick = (item: CatalogHit) => (item.presentations.length === 1 ? add(item, item.presentations[0]!) : setChoosing(item))
  const inCart = (item: CatalogHit) => {
    const ids = new Set(item.presentations.map((p) => p.id))
    return cart.lines.filter((l) => ids.has(l.presentationId)).reduce((n, l) => n.plus(l.quantity), dec(0))
  }
  const syncLabel = sync.pending ? `${sync.pending} por enviar` : sync.status === 'offline' ? 'Sin conexión' : sync.status === 'error' ? 'Error' : 'Al día'
  const syncTone = sync.status === 'error' ? 'bg-red-soft text-red-ink' : sync.pending || sync.status === 'offline' ? 'bg-amber-soft text-amber-ink' : 'bg-pine-soft text-pine-dark'
  const dot = sync.status === 'error' ? 'bg-red' : sync.pending || sync.status === 'offline' ? 'bg-amber' : 'bg-pine'

  return (
    <Screen footer={<BottomNav current="vender" />} className="pb-0">
      <View className="flex-row items-center gap-3">
        <View className="size-11 items-center justify-center rounded-full bg-gold">
          <Text className="text-sm font-extrabold text-white">{initials(user?.fullName)}</Text>
        </View>
        <View className="flex-1">
          <Text className="text-xs text-muted" numberOfLines={1}>
            Hola, {user?.fullName?.split(' ')[0]}
            {device.data?.folioPrefix ? ` · ${device.data.folioPrefix}` : ''}
          </Text>
          <Text className="text-2xl font-extrabold tracking-tight text-ink">Vender</Text>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Sincronización: ${syncLabel}`}
          onPress={() => router.push('/(pos)/ajustes')}
          className={`flex-row items-center gap-1.5 rounded-full px-3 py-1.5 ${syncTone.split(' ')[0]}`}
        >
          <View className={`size-2 rounded-full ${dot}`} />
          <Text className={`text-xs font-bold ${syncTone.split(' ')[1]}`}>{syncLabel}</Text>
        </Pressable>
        {session.can('PRODUCTS_CREATE') ? (
          <Pressable accessibilityRole="button" accessibilityLabel="Agregar un producto al catálogo" onPress={() => router.push('/(pos)/producto-nuevo')} className="size-11 items-center justify-center rounded-full bg-white active:bg-soft">
            <Ionicons name="add" size={24} color="#1C1F1B" />
          </Pressable>
        ) : null}
        <Pressable accessibilityRole="button" accessibilityLabel="Bloquear la app" onPress={() => lock.lock()} className="size-11 items-center justify-center rounded-full bg-white active:bg-soft">
          <Ionicons name="lock-closed-outline" size={20} color="#1C1F1B" />
        </Pressable>
      </View>

      <View className="flex-row gap-2">
        <View className="h-14 flex-1 flex-row items-center gap-2 rounded-full bg-white px-4">
          <Ionicons name="search" size={20} color="#6B6F66" />
          <TextInput
            accessibilityLabel="Buscar por nombre, código o código de barras"
            placeholder="Nombre o código"
            placeholderTextColor="#8C8F86"
            autoCorrect={false}
            autoComplete="off"
            value={query}
            onChangeText={setQuery}
            className="h-14 flex-1 text-base text-ink"
          />
          {query ? (
            <Pressable accessibilityRole="button" accessibilityLabel="Borrar búsqueda" onPress={() => setQuery('')} hitSlop={10}>
              <Ionicons name="close-circle" size={20} color="#8C8F86" />
            </Pressable>
          ) : null}
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={scanning ? 'Cerrar el escáner' : 'Escanear código de barras'}
          onPress={async () => {
            if (!permission?.granted && !(await requestPermission()).granted) return
            setScanning((s) => !s)
          }}
          className="size-14 items-center justify-center rounded-full bg-pine active:opacity-80"
        >
          <Ionicons name={scanning ? 'close' : 'scan-outline'} size={24} color="#fff" />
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
              setCategory(null)
              setQuery(data)
              setScanning(false)
            }}
          />
        </View>
      ) : null}

      {categories.data?.length ? (
        <View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerClassName="gap-2" keyboardShouldPersistTaps="handled">
            {[{ id: null, name: 'Todos' }, ...categories.data].map((c) => {
              const active = category === c.id
              return (
                <Pressable
                  key={c.id ?? 'all'}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                  onPress={() => setCategory(c.id)}
                  className={`h-10 justify-center rounded-full px-4 ${active ? 'bg-pine-deep' : 'border border-line bg-white'}`}
                >
                  <Text className={`text-sm font-bold ${active ? 'text-white' : 'text-ink-2'}`}>{c.name}</Text>
                </Pressable>
              )
            })}
          </ScrollView>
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

      <View className="-mx-1 flex-1">
        <FlatList
          data={withSpacer(results.data ?? [])}
          keyExtractor={(p) => (p ? p.productId : 'spacer')}
          numColumns={2}
          keyboardShouldPersistTaps="handled"
          columnWrapperClassName="gap-2.5 px-1"
          contentContainerClassName={`gap-2.5 ${cart.lines.length ? 'pb-24' : 'pb-4'}`}
          ListEmptyComponent={
            <Text className="py-8 text-center text-base text-muted">
              {deferred.trim() ? 'No hay productos con esa búsqueda.' : sync.lastSyncAt ? 'No hay productos en esta categoría.' : 'Descargando el catálogo…'}
            </Text>
          }
          renderItem={({ item }) => (item ? <ProductCard item={item} count={inCart(item)} onPress={() => pick(item)} /> : <View className="flex-1" />)}
        />
        {cart.lines.length ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Cobrar ${money(total)}`}
            onPress={() => router.push('/(pos)/carrito')}
            className="absolute bottom-3 left-1 right-1 flex-row items-center justify-between rounded-full bg-pine-deep py-2 pl-5 pr-2 active:opacity-90"
          >
            <Text className="text-sm font-semibold text-white/80">{cart.lines.length === 1 ? '1 producto' : `${cart.lines.length} productos`}</Text>
            <View className="rounded-full bg-frame px-5 py-3">
              <Text className="text-base font-extrabold text-pine-deep">Cobrar {money(total)}</Text>
            </View>
          </Pressable>
        ) : null}
      </View>

      <PresentationSheet item={choosing} onClose={() => setChoosing(null)} onPick={(p) => (choosing ? add(choosing, p) : undefined, setChoosing(null))} />
    </Screen>
  )
}

function ProductCard({ item, count, onPress }: { item: CatalogHit; count: ReturnType<typeof dec>; onPress: () => void }) {
  const base = item.presentations.find((p) => p.isBase) ?? item.presentations[0]!
  const several = item.presentations.length > 1
  const selected = count.gt(0)
  const image = useImageUri(item.imageUrl)
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Agregar ${item.name}, ${money(base.salePrice)}${selected ? `, ${count.toString()} en la venta` : ''}`}
      onPress={onPress}
      className={`min-h-[132px] flex-1 justify-between gap-2 rounded-3xl bg-white p-3.5 active:opacity-80 ${selected ? 'border-2 border-pine' : 'border-2 border-transparent'}`}
    >
      {image ? <Image source={{ uri: image }} accessibilityIgnoresInvertColors resizeMode="cover" className="-mx-1.5 -mt-1.5 h-24 rounded-2xl bg-pine-wash" /> : null}
      <View className="gap-1">
        <View className="h-6 flex-row items-center justify-between gap-2">
          <Text numberOfLines={1} className="flex-1 text-[11px] uppercase text-muted">
            {item.internalCode}
          </Text>
          {selected ? (
            <View className="rounded-full bg-red px-2 py-0.5">
              <Text className="text-[11px] font-extrabold text-white">×{count.toString()}</Text>
            </View>
          ) : null}
        </View>
        <Text numberOfLines={2} className="text-[15px] font-bold leading-5 text-ink">
          {item.name}
        </Text>
        {several ? <Text className="text-[11px] text-muted">{item.presentations.length} presentaciones</Text> : null}
      </View>
      <View className="flex-row items-center justify-between">
        <Text className="text-base font-extrabold text-ink">{money(base.salePrice)}</Text>
        <View className="size-8 items-center justify-center rounded-full bg-pine">
          <Ionicons name="add" size={20} color="#fff" />
        </View>
      </View>
    </Pressable>
  )
}

/** Para productos que se venden en varias presentaciones (pieza, caja…). */
function PresentationSheet({ item, onClose, onPick }: { item: CatalogHit | null; onClose: () => void; onPick: (p: Presentation) => void }) {
  return (
    <Modal visible={!!item} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable accessibilityLabel="Cerrar" className="flex-1 bg-black/40" onPress={onClose} />
      <View className="gap-3 rounded-t-3xl bg-frame px-5 pb-8 pt-5">
        <Text className="text-xs uppercase text-muted">{item?.internalCode}</Text>
        <Text className="text-xl font-extrabold text-ink">{item?.name}</Text>
        {item?.presentations.map((p) => (
          <Pressable
            key={p.id}
            accessibilityRole="button"
            accessibilityLabel={`Agregar ${p.name}, ${money(p.salePrice)}`}
            onPress={() => onPick(p)}
            className="flex-row items-center justify-between rounded-2xl bg-white px-4 py-4 active:bg-pine-wash"
          >
            <Text className="text-base font-semibold text-ink">{p.name}</Text>
            <View className="flex-row items-center gap-3">
              <Text className="text-base font-extrabold text-ink">{money(p.salePrice)}</Text>
              <Ionicons name="add-circle" size={26} color="#1F6E4A" />
            </View>
          </Pressable>
        ))}
      </View>
    </Modal>
  )
}
