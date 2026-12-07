import ExpoModulesCore
import Sodium

/// Argon2id para verificar el PIN sin conexión (§11.8), igual que el módulo de Android.
/// libsodium solo admite paralelismo 1 y sal de 16 bytes, que es lo que usa el servidor.
public class PinHashModule: Module {
  public func definition() -> ModuleDefinition {
    Name("PinHash")

    AsyncFunction("argon2id") { (pin: String, saltBase64: String, memoryKiB: Int, iterations: Int, parallelism: Int, length: Int) throws -> String in
      guard parallelism == 1 else { throw UnsupportedParamsException() }
      guard let salt = Data(base64Encoded: saltBase64), salt.count == 16 else { throw UnsupportedParamsException() }
      guard let out = Sodium().pwHash.hash(
        outputLength: length,
        passwd: Array(pin.utf8),
        salt: Array(salt),
        opsLimit: iterations,
        memLimit: memoryKiB * 1024,
        alg: .Argon2ID13
      ) else { throw HashFailedException() }
      return Data(out).base64EncodedString()
    }
  }
}

internal final class UnsupportedParamsException: Exception {
  override var reason: String { "Parámetros de Argon2id no soportados" }
}

internal final class HashFailedException: Exception {
  override var reason: String { "No se pudo calcular el hash del PIN" }
}
