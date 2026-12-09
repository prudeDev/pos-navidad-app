import { describe, expect, test } from '@jest/globals'
import { cashSuggestions } from './cash'

describe('cashSuggestions', () => {
  test('redondea hacia arriba a los billetes comunes', () => {
    expect(cashSuggestions('557.00')).toEqual(['600.00', '700.00', '1000.00'])
  })

  test('no repite importes ni incluye el exacto', () => {
    expect(cashSuggestions('500')).toEqual(['600.00', '1000.00'])
    expect(cashSuggestions('1290')).toEqual(['1300.00', '1400.00', '1500.00'])
  })

  test('siempre que se puede da tres opciones', () => {
    expect(cashSuggestions('957')).toEqual(['1000.00', '1100.00', '1500.00'])
  })

  test('con centavos', () => {
    expect(cashSuggestions('45.50')).toEqual(['50.00', '100.00', '200.00'])
  })

  test('nada que cobrar', () => {
    expect(cashSuggestions('0')).toEqual([])
  })
})
