import Foundation

// Compara Argon2id.swift con los vectores de Node. Uso: argon2-check vectors.json
struct Vector: Decodable { let pin, salt, hash: String; let memoryKiB, iterations, parallelism, length: Int }

let data = try Data(contentsOf: URL(fileURLWithPath: CommandLine.arguments[1]))
var failures = 0
for v in try JSONDecoder().decode([Vector].self, from: data) {
  let start = Date()
  let out = Argon2id.hash(password: Array(v.pin.utf8), salt: Array(Data(base64Encoded: v.salt)!), memoryKiB: v.memoryKiB, iterations: v.iterations, parallelism: v.parallelism, length: v.length)
  let ok = Data(out).base64EncodedString() == v.hash
  if !ok { failures += 1 }
  print(ok ? "OK " : "MAL", "m=\(v.memoryKiB) t=\(v.iterations) p=\(v.parallelism) len=\(v.length)", String(format: "%.2fs", Date().timeIntervalSince(start)))
}
exit(failures == 0 ? 0 : 1)
