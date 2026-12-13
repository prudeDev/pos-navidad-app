import qrcode from 'qrcode-generator'
import { useMemo } from 'react'
import { View } from 'react-native'

/** QR dibujado con celdas (sin dependencias nativas), igual al que imprime la impresora. */
export function QrCode({ data, label, cell = 4 }: { data: string; label: string; cell?: number }) {
  const qr = useMemo(() => {
    const q = qrcode(0, 'M')
    q.addData(data)
    q.make()
    return q
  }, [data])
  const n = qr.getModuleCount()
  return (
    <View accessibilityLabel={label} className="items-center py-2">
      <View className="bg-white p-2">
        {Array.from({ length: n }, (_, r) => (
          <View key={r} className="flex-row">
            {Array.from({ length: n }, (_, c) => (
              <View key={c} style={{ width: cell, height: cell, backgroundColor: qr.isDark(r, c) ? '#1C1F1B' : '#fff' }} />
            ))}
          </View>
        ))}
      </View>
    </View>
  )
}
