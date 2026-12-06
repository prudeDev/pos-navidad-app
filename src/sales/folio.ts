/** Folio por celular (§11.7): prefijo del celular + consecutivo de 6 dígitos, que nunca se repite. */
export const formatFolio = (prefix: string, sequence: number) => `${prefix}-V${String(sequence).padStart(6, '0')}`
