import { Share } from 'react-native'
import { shareText, type TicketLine } from './ticket'

/** Abre el menú de compartir del sistema. Devuelve true si el usuario lo mandó (en Android siempre). */
export async function shareTicket(lines: TicketLine[], title: string) {
  const result = await Share.share({ message: shareText(lines), title })
  return result.action === Share.sharedAction
}
