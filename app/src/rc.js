/* Range coder for indexed bitmaps (LZMA-style binary range coder, bit-tree symbols, adaptive context = left + up index).
   RC.enc(idx, W, K) -> Uint8Array. Builder only; the matching decoder (rcDec) is inside engine.js and ships in every range-coded piece. */
var RC = (function () {
  "use strict";
  const SH = 5;
  function nbits(K) { let b = 1; while ((1 << b) < K) b++; return b; }
  function ctx(a, i, W, x, K) { return (x ? a[i - 1] : 0) * K + (i >= W ? a[i - W] : 0); }
  function enc(idx, W, K) {
    const B = nbits(K), n = idx.length, P = new Uint16Array((K * K) << B).fill(1024), out = [];
    let low = 0, range = 0xFFFFFFFF, cache = 0, cs = 1;   // low is kept as a Number (up to 2^40)
    function shiftLow() {
      if (low < 0xFF000000 || low >= 0x100000000) {
        const carry = low >= 0x100000000 ? 1 : 0; let c = cache;
        do { out.push((c + carry) & 255); c = 255; } while (--cs);
        cache = Math.floor(low / 0x1000000) & 255;
      }
      cs++; low = (low % 0x1000000) * 256;
    }
    for (let i = 0; i < n; i++) {
      const x = i % W, base = ctx(idx, i, W, x, K) << B, s = idx[i]; let m = 1;
      for (let b = B - 1; b >= 0; b--) {
        const bit = (s >> b) & 1, p = P[base + m], bound = (range >>> 11) * p;
        if (!bit) { range = bound; P[base + m] = p + ((2048 - p) >> SH); } else { low += bound; range = (range - bound) >>> 0; P[base + m] = p - (p >> SH); }
        while (range < 0x1000000) { range = (range << 8) >>> 0; shiftLow(); }
        m = (m << 1) | bit;
      }
    }
    for (let i = 0; i < 5; i++) shiftLow();
    return Uint8Array.from(out.slice(1));
  }
  return { enc: enc };
})();
if (typeof module !== "undefined") module.exports = RC;
