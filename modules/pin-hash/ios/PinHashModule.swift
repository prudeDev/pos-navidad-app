import ExpoModulesCore

/// Argon2id para verificar el PIN sin conexión (§11.8), igual que el módulo de Android.
/// Corre en la cola de fondo de los AsyncFunction, fuera del hilo principal.
public class PinHashModule: Module {
  public func definition() -> ModuleDefinition {
    Name("PinHash")

    AsyncFunction("argon2id") { (pin: String, saltBase64: String, memoryKiB: Int, iterations: Int, parallelism: Int, length: Int) throws -> String in
      guard let salt = Data(base64Encoded: saltBase64), parallelism >= 1, iterations >= 1, memoryKiB >= 8 * parallelism, length >= 4 else {
        throw InvalidParamsException()
      }
      let out = Argon2id.hash(password: Array(pin.utf8), salt: Array(salt), memoryKiB: memoryKiB, iterations: iterations, parallelism: parallelism, length: length)
      return Data(out).base64EncodedString()
    }
  }
}

internal final class InvalidParamsException: Exception {
  override var reason: String { "Parámetros de Argon2id no válidos" }
}
