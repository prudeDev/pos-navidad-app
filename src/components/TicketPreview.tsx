import { Text, View } from 'react-native'
import { QrCode } from '@/components/QrCode'
import { previewText, type TicketLine } from '@/printing/ticket'

/** El ticket tal como saldrá en papel de 58 mm: misma fuente monoespaciada y mismos renglones. */
export function TicketPreview({ lines }: { lines: TicketLine[] }) {
  return (
    <View accessibilityLabel="Vista previa del ticket" className="items-center rounded-3xl bg-line/40 py-4">
      <View className="rounded-sm bg-white px-3 py-4 shadow-sm">
        {lines.map((line, i) => {
          if ('qr' in line) return <QrCode key={i} data={line.qr} label="Código QR del vale" />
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
