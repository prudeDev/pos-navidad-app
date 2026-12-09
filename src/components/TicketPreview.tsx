import qrcode from 'qrcode-generator'
import { Text, View } from 'react-native'
import { previewText, type TicketLine } from '@/printing/ticket'

/** El ticket tal como saldrá en papel de 58 mm: misma fuente monoespaciada y mismos renglones. */
export function TicketPreview({ lines }: { lines: TicketLine[] }) {
  return (
    <View accessibilityLabel="Vista previa del ticket" className="items-center rounded-3xl bg-line/40 py-4">
      <View className="rounded-sm bg-white px-3 py-4 shadow-sm">
        {lines.map((line, i) => {
          if ('qr' in line) return <Qr key={i} data={line.qr} />
          const big = 'text' in line && line.big
          const bold = 'text' in line && line.bold
          return (
            <Text
              key={i}
              style={{ fontFamily: 'monospace', fontSize: big ? 22 : 11, lineHeight: big ? 26 : 15, fontWeight: bold ? '700' : '400' }}
              className="text-ink"
            >
              {'feed' in line ? ' ' : previewText(line) || ' '}
            </Text>
          )
        })}
      </View>
    </View>
  )
}

/** QR dibujado con celdas, igual al que imprime la impresora. */
function Qr({ data }: { data: string }) {
  const qr = qrcode(0, 'M')
  qr.addData(data)
  qr.make()
  const n = qr.getModuleCount()
  return (
    <View accessibilityLabel="Código QR del vale" className="items-center py-2">
      <View className="bg-white p-2">
        {Array.from({ length: n }, (_, r) => (
          <View key={r} className="flex-row">
            {Array.from({ length: n }, (_, c) => (
              <View key={c} style={{ width: 4, height: 4, backgroundColor: qr.isDark(r, c) ? '#1C1F1B' : '#fff' }} />
            ))}
          </View>
        ))}
      </View>
    </View>
  )
}
