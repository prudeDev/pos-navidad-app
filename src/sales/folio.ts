/** Folio por celular (§11.7): prefijo del celular + consecutivo de 6 dígitos, que nunca se repite. */
export const formatFolio = (prefix: string, sequence: number) => `${prefix}-V${String(sequence).padStart(6, '0')}`

/** Devoluciones `-D` y vales `-Q`, con su propio consecutivo por celular. */
export const formatReturnFolio = (prefix: string, sequence: number) => `${prefix}-D${String(sequence).padStart(6, '0')}`
export const formatVoucherFolio = (prefix: string, sequence: number) => `${prefix}-Q${String(sequence).padStart(6, '0')}`
