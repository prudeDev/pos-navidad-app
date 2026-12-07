// Genera los vectores con el Argon2id de Node (node:crypto, Node 24+): `node vectors.cjs > vectors.json`.
const { argon2Sync } = require('node:crypto')
const cases = [
  [65536, 3, 1, 32], // los del PIN (§17.3)
  [32, 3, 1, 32],
  [64, 1, 1, 32],
  [40, 3, 2, 32],
  [256, 2, 1, 16],
  [300, 3, 1, 100],
  [8, 1, 1, 32],
].map(([memory, passes, parallelism, tagLength], i) => {
  const nonce = Buffer.alloc(16, i + 1)
  const pin = `48291${i}`
  const hash = argon2Sync('argon2id', { message: pin, nonce, parallelism, tagLength, memory, passes })
  return { pin, salt: nonce.toString('base64'), memoryKiB: memory, iterations: passes, parallelism, length: tagLength, hash: hash.toString('base64') }
})
console.log(JSON.stringify(cases, null, 2))
