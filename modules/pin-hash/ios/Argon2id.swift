import Foundation

/// Argon2id (RFC 9106, versión 0x13) en Swift puro, sin dependencias: iOS no trae Argon2 ni
/// BLAKE2b. Es el mismo algoritmo que BouncyCastle en Android; la prueba en CI
/// (`modules/pin-hash/test`) lo compara con vectores de Node.
enum Argon2id {
  static func hash(password: [UInt8], salt: [UInt8], memoryKiB: Int, iterations: Int, parallelism: Int, length: Int) -> [UInt8] {
    let p = parallelism, t = iterations
    var h0Input: [UInt8] = []
    for v in [p, length, memoryKiB, t, 0x13, 2] { h0Input += le32(v) }
    h0Input += le32(password.count) + password + le32(salt.count) + salt + le32(0) + le32(0)
    let h0 = Blake2b.hash(h0Input, outLen: 64)

    let blocks = 4 * p * (memoryKiB / (4 * p))
    let laneLength = blocks / p
    let segmentLength = laneLength / 4
    let mem = UnsafeMutablePointer<UInt64>.allocate(capacity: blocks * 128)
    mem.initialize(repeating: 0, count: blocks * 128)
    defer { mem.deallocate() }
    let scratch = Scratch()
    defer { scratch.free() }

    for lane in 0..<p {
      for j in 0..<2 {
        let words = toWords(hPrime(h0 + le32(j) + le32(lane), 1024))
        for i in 0..<128 { mem[(lane * laneLength + j) * 128 + i] = words[i] }
      }
    }

    for pass in 0..<t {
      for slice in 0..<4 {
        for lane in 0..<p {
          let dataIndependent = pass == 0 && slice < 2
          let start = pass == 0 && slice == 0 ? 2 : 0
          let input = scratch.input, address = scratch.address
          if dataIndependent {
            for i in 0..<128 { input[i] = 0 }
            input[0] = UInt64(pass); input[1] = UInt64(lane); input[2] = UInt64(slice)
            input[3] = UInt64(blocks); input[4] = UInt64(t); input[5] = 2
            if start == 2 { nextAddresses(scratch) }
          }
          var cur = lane * laneLength + slice * segmentLength + start
          var prev = cur % laneLength == 0 ? cur + laneLength - 1 : cur - 1
          for i in start..<segmentLength {
            if cur % laneLength == 1 { prev = cur - 1 }
            let pseudo: UInt64
            if dataIndependent {
              if i % 128 == 0 { nextAddresses(scratch) }
              pseudo = address[i % 128]
            } else {
              pseudo = mem[prev * 128]
            }
            var refLane = Int((pseudo >> 32) % UInt64(p))
            if pass == 0 && slice == 0 { refLane = lane }
            let same = refLane == lane
            let area: Int
            if pass == 0 {
              if slice == 0 { area = i - 1 }
              else if same { area = slice * segmentLength + i - 1 }
              else { area = slice * segmentLength + (i == 0 ? -1 : 0) }
            } else {
              area = same ? laneLength - segmentLength + i - 1 : laneLength - segmentLength + (i == 0 ? -1 : 0)
            }
            var rel = pseudo & 0xffff_ffff
            rel = (rel &* rel) >> 32
            let relative = UInt64(area) - 1 - ((UInt64(area) &* rel) >> 32)
            let startPos = pass == 0 || slice == 3 ? 0 : (slice + 1) * segmentLength
            let refIndex = (UInt64(startPos) + relative) % UInt64(laneLength)
            let ref = mem + (refLane * laneLength + Int(refIndex)) * 128
            fillBlock(mem + prev * 128, ref, mem + cur * 128, withXor: pass > 0, scratch)
            cur += 1
            prev += 1
          }
        }
      }
    }

    var last = [UInt64](repeating: 0, count: 128)
    for lane in 0..<p {
      let b = (lane * laneLength + laneLength - 1) * 128
      for i in 0..<128 { last[i] ^= mem[b + i] }
    }
    return hPrime(fromWords(last), length)
  }

  /// Memoria de trabajo de un cálculo: no se comparte entre hilos.
  final class Scratch {
    let r = UnsafeMutablePointer<UInt64>.allocate(capacity: 128)
    let tmp = UnsafeMutablePointer<UInt64>.allocate(capacity: 128)
    let zero = UnsafeMutablePointer<UInt64>.allocate(capacity: 128)
    let input = UnsafeMutablePointer<UInt64>.allocate(capacity: 128)
    let address = UnsafeMutablePointer<UInt64>.allocate(capacity: 128)
    init() {
      for p in [r, tmp, zero, input, address] { p.initialize(repeating: 0, count: 128) }
    }
    func free() {
      for p in [r, tmp, zero, input, address] { p.deallocate() }
    }
  }

  private static func nextAddresses(_ s: Scratch) {
    s.input[6] &+= 1
    fillBlock(s.zero, s.input, s.address, withXor: false, s)
    fillBlock(s.zero, s.address, s.address, withXor: false, s)
  }

  private static func fillBlock(_ prev: UnsafePointer<UInt64>, _ ref: UnsafePointer<UInt64>, _ next: UnsafeMutablePointer<UInt64>, withXor: Bool, _ s: Scratch) {
    let r = s.r, tmp = s.tmp
    for i in 0..<128 {
      r[i] = prev[i] ^ ref[i]
      tmp[i] = r[i]
    }
    if withXor { for i in 0..<128 { tmp[i] ^= next[i] } }
    for i in 0..<8 {
      let b = 16 * i
      permute(r, b, b + 1, b + 2, b + 3, b + 4, b + 5, b + 6, b + 7, b + 8, b + 9, b + 10, b + 11, b + 12, b + 13, b + 14, b + 15)
    }
    for i in 0..<8 {
      let b = 2 * i
      permute(r, b, b + 1, b + 16, b + 17, b + 32, b + 33, b + 48, b + 49, b + 64, b + 65, b + 80, b + 81, b + 96, b + 97, b + 112, b + 113)
    }
    for i in 0..<128 { next[i] = tmp[i] ^ r[i] }
  }

  @inline(__always) private static func rotr(_ x: UInt64, _ n: UInt64) -> UInt64 { (x >> n) | (x << (64 - n)) }

  @inline(__always) private static func mul(_ a: UInt64, _ b: UInt64) -> UInt64 { 2 &* (a & 0xffff_ffff) &* (b & 0xffff_ffff) }

  @inline(__always) private static func gb(_ v: UnsafeMutablePointer<UInt64>, _ a: Int, _ b: Int, _ c: Int, _ d: Int) {
    v[a] = v[a] &+ v[b] &+ mul(v[a], v[b]); v[d] = rotr(v[d] ^ v[a], 32)
    v[c] = v[c] &+ v[d] &+ mul(v[c], v[d]); v[b] = rotr(v[b] ^ v[c], 24)
    v[a] = v[a] &+ v[b] &+ mul(v[a], v[b]); v[d] = rotr(v[d] ^ v[a], 16)
    v[c] = v[c] &+ v[d] &+ mul(v[c], v[d]); v[b] = rotr(v[b] ^ v[c], 63)
  }

  // swiftlint:disable:next function_parameter_count
  @inline(__always) private static func permute(_ v: UnsafeMutablePointer<UInt64>, _ i0: Int, _ i1: Int, _ i2: Int, _ i3: Int, _ i4: Int, _ i5: Int, _ i6: Int, _ i7: Int, _ i8: Int, _ i9: Int, _ i10: Int, _ i11: Int, _ i12: Int, _ i13: Int, _ i14: Int, _ i15: Int) {
    gb(v, i0, i4, i8, i12); gb(v, i1, i5, i9, i13); gb(v, i2, i6, i10, i14); gb(v, i3, i7, i11, i15)
    gb(v, i0, i5, i10, i15); gb(v, i1, i6, i11, i12); gb(v, i2, i7, i8, i13); gb(v, i3, i4, i9, i14)
  }

  /// Hash de longitud variable H' (RFC 9106 §3.3).
  static func hPrime(_ x: [UInt8], _ t: Int) -> [UInt8] {
    if t <= 64 { return Blake2b.hash(le32(t) + x, outLen: t) }
    let r = (t + 31) / 32 - 2
    var v = Blake2b.hash(le32(t) + x, outLen: 64)
    var out = Array(v[0..<32])
    for _ in 1..<r {
      v = Blake2b.hash(v, outLen: 64)
      out += v[0..<32]
    }
    return out + Blake2b.hash(v, outLen: t - 32 * r)
  }

  static func le32(_ v: Int) -> [UInt8] {
    let u = UInt32(truncatingIfNeeded: v)
    return [UInt8(u & 0xff), UInt8((u >> 8) & 0xff), UInt8((u >> 16) & 0xff), UInt8(u >> 24)]
  }

  static func toWords(_ b: [UInt8]) -> [UInt64] {
    var out = [UInt64](repeating: 0, count: b.count / 8)
    for w in 0..<out.count {
      var x: UInt64 = 0
      for k in 0..<8 {
        let byte = UInt64(b[w * 8 + k])
        x |= byte << UInt64(8 * k)
      }
      out[w] = x
    }
    return out
  }

  static func fromWords(_ w: [UInt64]) -> [UInt8] {
    var out = [UInt8](repeating: 0, count: w.count * 8)
    for i in 0..<w.count {
      for k in 0..<8 { out[i * 8 + k] = UInt8(truncatingIfNeeded: w[i] >> UInt64(8 * k)) }
    }
    return out
  }
}

/// BLAKE2b sin llave (RFC 7693).
enum Blake2b {
  private static let iv: [UInt64] = [
    0x6a09_e667_f3bc_c908, 0xbb67_ae85_84ca_a73b, 0x3c6e_f372_fe94_f82b, 0xa54f_f53a_5f1d_36f1,
    0x510e_527f_ade6_82d1, 0x9b05_688c_2b3e_6c1f, 0x1f83_d9ab_fb41_bd6b, 0x5be0_cd19_137e_2179,
  ]
  private static let sigma: [[Int]] = [
    [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15],
    [14, 10, 4, 8, 9, 15, 13, 6, 1, 12, 0, 2, 11, 7, 5, 3],
    [11, 8, 12, 0, 5, 2, 15, 13, 10, 14, 3, 6, 7, 1, 9, 4],
    [7, 9, 3, 1, 13, 12, 11, 14, 2, 6, 5, 10, 4, 0, 15, 8],
    [9, 0, 5, 7, 2, 4, 10, 15, 14, 1, 11, 12, 6, 8, 3, 13],
    [2, 12, 6, 10, 0, 11, 8, 3, 4, 13, 7, 5, 15, 14, 1, 9],
    [12, 5, 1, 15, 14, 13, 4, 10, 0, 7, 6, 3, 9, 2, 8, 11],
    [13, 11, 7, 14, 12, 1, 3, 9, 5, 0, 15, 4, 8, 6, 2, 10],
    [6, 15, 14, 9, 11, 3, 0, 8, 12, 2, 13, 7, 1, 4, 10, 5],
    [10, 2, 8, 4, 7, 6, 1, 5, 15, 11, 9, 14, 3, 12, 13, 0],
  ]

  static func hash(_ data: [UInt8], outLen: Int) -> [UInt8] {
    var h = iv
    h[0] ^= 0x0101_0000 ^ UInt64(outLen)
    var t: UInt64 = 0
    var offset = 0
    // Todos los bloques completos menos el último, que se procesa con la bandera final.
    while data.count - offset > 128 {
      t &+= 128
      compress(&h, Array(data[offset..<(offset + 128)]), t, last: false)
      offset += 128
    }
    var block = Array(data[offset...])
    t &+= UInt64(block.count)
    block += [UInt8](repeating: 0, count: 128 - block.count)
    compress(&h, block, t, last: true)
    return Array(Argon2id.fromWords(h)[0..<outLen])
  }

  private static func compress(_ h: inout [UInt64], _ block: [UInt8], _ t: UInt64, last: Bool) {
    let m = Argon2id.toWords(block)
    var v = h + iv
    v[12] ^= t
    if last { v[14] = ~v[14] }
    func g(_ a: Int, _ b: Int, _ c: Int, _ d: Int, _ x: UInt64, _ y: UInt64) {
      v[a] = v[a] &+ v[b] &+ x; v[d] = rot(v[d] ^ v[a], 32)
      v[c] = v[c] &+ v[d]; v[b] = rot(v[b] ^ v[c], 24)
      v[a] = v[a] &+ v[b] &+ y; v[d] = rot(v[d] ^ v[a], 16)
      v[c] = v[c] &+ v[d]; v[b] = rot(v[b] ^ v[c], 63)
    }
    for r in 0..<12 {
      let s = sigma[r % 10]
      g(0, 4, 8, 12, m[s[0]], m[s[1]]); g(1, 5, 9, 13, m[s[2]], m[s[3]])
      g(2, 6, 10, 14, m[s[4]], m[s[5]]); g(3, 7, 11, 15, m[s[6]], m[s[7]])
      g(0, 5, 10, 15, m[s[8]], m[s[9]]); g(1, 6, 11, 12, m[s[10]], m[s[11]])
      g(2, 7, 8, 13, m[s[12]], m[s[13]]); g(3, 4, 9, 14, m[s[14]], m[s[15]])
    }
    for i in 0..<8 { h[i] ^= v[i] ^ v[i + 8] }
  }

  @inline(__always) private static func rot(_ x: UInt64, _ n: UInt64) -> UInt64 { (x >> n) | (x << (64 - n)) }
}
