import Ionicons from '@expo/vector-icons/Ionicons'
import { useQuery } from '@tanstack/react-query'
import { asc, eq } from 'drizzle-orm'
import { CameraView, useCameraPermissions } from 'expo-camera'
import { Redirect, router } from 'expo-router'
import { useRef, useState } from 'react'
import { Image, Pressable, ScrollView, Switch, Text, View } from 'react-native'
import { catalogCreate } from '@/api/generated/catalog-controller/catalog-controller'
import { errorMessage, uploadFile } from '@/api/http'
import { Button, Field, Notice, Screen } from '@/components/ui'
import { db } from '@/db/client'
import { categories } from '@/db/schema'
import { session, useSession } from '@/security/session'
import { syncNow } from '@/sync/engine'

type Camera = 'barcode' | 'photo' | null
const amountOk = (v: string) => /^\d+(\.\d{1,2})?$/.test(v)

/**
 * Alta rápida de producto desde el celular (administrador y supervisor). Necesita conexión: el
 * producto se crea en el servidor y llega a todos los celulares en la siguiente sincronización.
 */
export default function ProductoNuevo() {
  const online = useSession((s) => s.status === 'online')
  const [name, setName] = useState('')
  const [price, setPrice] = useState('')
  const [barcode, setBarcode] = useState('')
  const [categoryId, setCategoryId] = useState<string | null>(null)
  const [controls, setControls] = useState(true)
  const [minimum, setMinimum] = useState('1')
  const [photo, setPhoto] = useState<string | null>(null)
  const [camera, setCamera] = useState<Camera>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState<string | null>(null)
  const [pending, setPending] = useState<{ id: string; name: string } | null>(null)
  const [permission, requestPermission] = useCameraPermissions()
  const cameraRef = useRef<CameraView>(null)
  const lastScan = useRef(0)
  const cats = useQuery({
    queryKey: ['categories-active'],
    queryFn: () => db().select({ id: categories.id, name: categories.name }).from(categories).where(eq(categories.active, true)).orderBy(asc(categories.name)).all(),
  })

  if (!session.can('PRODUCTS_CREATE')) return <Redirect href="/(pos)" />

  const minimumOk = !controls || /^\d+$/.test(minimum)
  const valid = !!name.trim() && amountOk(price) && /^[A-Za-z0-9-]*$/.test(barcode) && minimumOk

  const openCamera = async (kind: Exclude<Camera, null>) => {
    if (!permission?.granted && !(await requestPermission()).granted) return
    setCamera((c) => (c === kind ? null : kind))
  }

  const takePhoto = async () => {
    const picture = await cameraRef.current?.takePictureAsync({ quality: 0.6, shutterSound: false })
    if (picture?.uri) {
      setPhoto(picture.uri)
      setCamera(null)
    }
  }

  const uploadPhoto = (productId: string) => uploadFile(`/api/v1/products/${productId}/image`, photo!, 'image/jpeg')

  const finish = (productName: string, another: boolean) => {
    void syncNow()
    setPending(null)
    if (!another) return router.back()
    setSaved(productName)
    setName('')
    setPrice('')
    setBarcode('')
    setPhoto(null)
    setMinimum('1')
  }

  const save = async (another: boolean) => {
    setBusy(true)
    setError(null)
    try {
      // Si el producto ya se creó y solo faltó la foto, no se crea otra vez.
      const product = pending ?? (await catalogCreate({
        name: name.trim(),
        baseUnitCode: 'PIECE',
        basePrice: price,
        barcode: barcode || undefined,
        categoryId: categoryId ?? undefined,
        controlsInventory: controls,
        minimumStock: controls ? minimum : undefined,
      }))
      if (photo) {
        try {
          await uploadPhoto(product.id!)
        } catch (e) {
          setPending({ id: product.id!, name: product.name ?? name })
          setError(`Se guardó «${product.name}», pero no la foto: ${errorMessage(e)}`)
          return
        }
      }
      finish(product.name ?? name, another)
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Screen>
      <View className="flex-row items-center gap-3">
        <Pressable accessibilityRole="button" accessibilityLabel="Regresar" onPress={() => router.back()} className="size-11 items-center justify-center rounded-full bg-white active:bg-soft">
          <Ionicons name="chevron-back" size={22} color="#1C1F1B" />
        </Pressable>
        <Text className="flex-1 text-2xl font-extrabold tracking-tight text-ink">Nuevo producto</Text>
      </View>

      <ScrollView contentContainerClassName="gap-4 pb-6" keyboardShouldPersistTaps="handled">
        {!online ? <Notice tone="warn">Sin conexión: para dar de alta un producto el celular debe estar en línea.</Notice> : null}

        <View className="flex-row items-center gap-4">
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={photo ? 'Tomar otra foto' : 'Tomar foto del producto'}
            onPress={() => void openCamera('photo')}
            className="size-28 items-center justify-center overflow-hidden rounded-3xl bg-white active:opacity-80"
          >
            {photo ? <Image source={{ uri: photo }} className="size-full" resizeMode="cover" /> : <Ionicons name="camera-outline" size={34} color="#6B6F66" />}
          </Pressable>
          <View className="flex-1 gap-1">
            <Text className="text-base font-bold text-ink">Foto</Text>
            <Text className="text-sm text-muted">Es la que se verá en Vender junto al nombre.</Text>
            {photo ? (
              <Pressable accessibilityRole="button" onPress={() => setPhoto(null)} hitSlop={8}>
                <Text className="text-sm font-bold text-red-ink">Quitar foto</Text>
              </Pressable>
            ) : null}
          </View>
        </View>

        {camera ? (
          <View className="h-72 overflow-hidden rounded-3xl bg-ink">
            <CameraView
              ref={cameraRef}
              style={{ flex: 1 }}
              barcodeScannerSettings={camera === 'barcode' ? { barcodeTypes: ['ean13', 'ean8', 'upc_a', 'upc_e', 'code128', 'code39', 'qr'] } : undefined}
              onBarcodeScanned={
                camera === 'barcode'
                  ? ({ data }) => {
                      if (Date.now() - lastScan.current < 1500) return
                      lastScan.current = Date.now()
                      setBarcode(data.trim())
                      setCamera(null)
                    }
                  : undefined
              }
            />
            <View className="absolute bottom-3 left-3 right-3 flex-row justify-center gap-3">
              {camera === 'photo' ? (
                <Button icon="camera" onPress={() => void takePhoto()} className="flex-1">
                  Tomar foto
                </Button>
              ) : (
                <Text className="rounded-full bg-black/50 px-4 py-2 text-sm text-white">Apunta al código de barras o QR</Text>
              )}
              <Button variant="white" onPress={() => setCamera(null)}>
                Cerrar
              </Button>
            </View>
          </View>
        ) : null}

        <Field label="Nombre" value={name} onChangeText={(v) => (setSaved(null), setName(v))} maxLength={180} placeholder="Por ejemplo: Esfera roja 8 cm" />
        <Field label="Precio" keyboardType="decimal-pad" value={price} onChangeText={(v) => setPrice(v.replace(',', '.'))} placeholder="$0.00" error={price && !amountOk(price) ? 'Importe no válido' : null} />

        <View className="flex-row items-end gap-2">
          <View className="flex-1">
            <Field label="Código de barras" value={barcode} onChangeText={(v) => setBarcode(v.trim())} autoCapitalize="characters" autoCorrect={false} placeholder="Escanéalo o escríbelo" />
          </View>
          <Pressable accessibilityRole="button" accessibilityLabel="Escanear código de barras" onPress={() => void openCamera('barcode')} className="size-14 items-center justify-center rounded-full bg-pine active:opacity-80">
            <Ionicons name="scan-outline" size={24} color="#fff" />
          </Pressable>
        </View>

        {cats.data?.length ? (
          <View className="gap-1.5">
            <Text className="text-sm font-bold text-ink-2">Categoría</Text>
            <View className="flex-row flex-wrap gap-2">
              {[{ id: null, name: 'Sin categoría' }, ...cats.data].map((c) => {
                const active = categoryId === c.id
                return (
                  <Pressable
                    key={c.id ?? 'none'}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                    onPress={() => setCategoryId(c.id)}
                    className={`h-10 justify-center rounded-full px-4 ${active ? 'bg-pine-deep' : 'border border-line bg-white'}`}
                  >
                    <Text className={`text-sm font-bold ${active ? 'text-white' : 'text-ink-2'}`}>{c.name}</Text>
                  </Pressable>
                )
              })}
            </View>
          </View>
        ) : null}

        <View className="flex-row items-center justify-between rounded-2xl bg-white px-4 py-3">
          <Text className="text-base font-semibold text-ink">Llevar inventario</Text>
          <Switch value={controls} onValueChange={setControls} trackColor={{ true: '#1F6E4A' }} thumbColor="#fff" />
        </View>
        {controls ? <Field label="Avisar cuando queden" keyboardType="number-pad" value={minimum} onChangeText={setMinimum} error={minimumOk ? null : 'Escribe una cantidad'} /> : null}

        {error ? <Notice>{error}</Notice> : null}
        {saved ? <Notice tone="ok">Se guardó «{saved}». Ya puedes capturar el siguiente.</Notice> : null}
      </ScrollView>

      <View className="gap-2 pb-2">
        {pending ? (
          <>
            <Button busy={busy} disabled={!online} onPress={() => void save(false)}>
              Subir la foto otra vez
            </Button>
            <Button variant="white" disabled={busy} onPress={() => finish(pending.name, false)}>
              Seguir sin foto
            </Button>
          </>
        ) : (
          <>
            <Button busy={busy} disabled={!valid || !online} onPress={() => void save(false)}>
              Guardar producto
            </Button>
            <Button variant="white" disabled={!valid || !online || busy} onPress={() => void save(true)}>
              Guardar y agregar otro
            </Button>
          </>
        )}
      </View>
    </Screen>
  )
}
