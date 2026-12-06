package dev.prude.pinhash

import android.util.Base64
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import org.bouncycastle.crypto.generators.Argon2BytesGenerator
import org.bouncycastle.crypto.params.Argon2Parameters

/**
 * Argon2id para verificar el PIN sin conexión (§11.8). Con 64 MB y 3 iteraciones tarda menos de
 * un segundo en nativo; en JavaScript tardaría demasiado. Corre fuera del hilo principal.
 */
class PinHashModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("PinHash")

    AsyncFunction("argon2id") { pin: String, saltBase64: String, memoryKiB: Int, iterations: Int, parallelism: Int, length: Int ->
      val params = Argon2Parameters.Builder(Argon2Parameters.ARGON2_id)
        .withVersion(Argon2Parameters.ARGON2_VERSION_13)
        .withSalt(Base64.decode(saltBase64, Base64.DEFAULT))
        .withMemoryAsKB(memoryKiB)
        .withIterations(iterations)
        .withParallelism(parallelism)
        .build()
      val out = ByteArray(length)
      Argon2BytesGenerator().apply { init(params) }.generateBytes(pin.toByteArray(Charsets.UTF_8), out)
      Base64.encodeToString(out, Base64.NO_WRAP)
    }
  }
}
