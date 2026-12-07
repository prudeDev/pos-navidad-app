import { requireOptionalNativeModule } from 'expo'

type Native = {
  argon2id(pin: string, saltBase64: string, memoryKiB: number, iterations: number, parallelism: number, length: number): Promise<string>
}

/** Null fuera de Android y en las pruebas. */
export const PinHash = requireOptionalNativeModule<Native>('PinHash')
