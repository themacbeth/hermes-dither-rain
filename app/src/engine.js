/* ABD engine - pure functions, no DOM, no network.
   Dither + rain ported from the RASTER bench, with a loop-safe clock:
   every time-dependent value is an integer function of the frame index f and loop length N,
   so frame f and frame f+N are the same image. Shared by the studio and the Art Blocks script. */
var ABD = (function () {
  "use strict";
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const luma = (r, g, b) => 0.299 * r + 0.587 * g + 0.114 * b;
  const hexRGB = (s) => { const n = parseInt(String(s).replace("#", ""), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
  function hash(a, b, c) {
    let x = (a | 0) * 374761393 + (b | 0) * 668265263 + ((c | 0) + 1) * 1440670081;
    x = Math.imul(x ^ x >>> 13, 1274126177);
    return ((x ^ x >>> 16) >>> 0) / 4294967296;
  }
  function sfc32(a, b, c, d) {
    return function () {
      a |= 0; b |= 0; c |= 0; d |= 0;
      const t = ((a + b | 0) + d) | 0;
      d = d + 1 | 0; a = b ^ b >>> 9; b = c + (c << 3) | 0; c = c << 21 | c >>> 11; c = c + t | 0;
      return (t >>> 0) / 4294967296;
    };
  }

  /* ---------- palettes (from RASTER) ---------- */
  const zx = (c) => [[0, 0, 0], [0, 0, c], [c, 0, 0], [c, 0, c], [0, c, 0], [0, c, c], [c, c, 0], [c, c, c]];
  const PALETTES = {
    "1bit": [[0, 0, 0], [255, 255, 255]],
    gray4: [[0, 0, 0], [85, 85, 85], [170, 170, 170], [255, 255, 255]],
    gray8: [0, 36, 73, 109, 146, 182, 219, 255].map((v) => [v, v, v]),
    cga0: [[0, 0, 0], [0, 170, 0], [170, 0, 0], [170, 85, 0]],
    cga0h: [[0, 0, 0], [85, 255, 85], [255, 85, 85], [255, 255, 85]],
    cga1: [[0, 0, 0], [0, 170, 170], [170, 0, 170], [170, 170, 170]],
    cga1h: [[0, 0, 0], [85, 255, 255], [255, 85, 255], [255, 255, 255]],
    ega: [[0, 0, 0], [0, 0, 170], [0, 170, 0], [0, 170, 170], [170, 0, 0], [170, 0, 170], [170, 85, 0], [170, 170, 170], [85, 85, 85], [85, 85, 255], [85, 255, 85], [85, 255, 255], [255, 85, 85], [255, 85, 255], [255, 255, 85], [255, 255, 255]],
    c64: [[0, 0, 0], [255, 255, 255], [104, 55, 43], [112, 164, 178], [111, 61, 134], [88, 141, 67], [53, 40, 121], [184, 199, 111], [111, 79, 37], [67, 57, 0], [154, 103, 89], [68, 68, 68], [108, 108, 108], [154, 210, 132], [108, 94, 181], [149, 149, 149]],
    gb: [[15, 56, 15], [48, 98, 48], [139, 172, 15], [155, 188, 15]],
    pico: [[0, 0, 0], [29, 43, 83], [126, 37, 83], [0, 135, 81], [171, 82, 54], [95, 87, 79], [194, 195, 199], [255, 241, 232], [255, 0, 77], [255, 163, 0], [255, 236, 39], [0, 228, 54], [41, 173, 255], [131, 118, 156], [255, 119, 168], [255, 204, 170]],
    msx: [[0, 0, 0], [0, 0, 0], [62, 184, 73], [116, 208, 125], [89, 85, 224], [128, 118, 241], [185, 94, 81], [101, 219, 239], [217, 100, 89], [255, 137, 125], [204, 195, 94], [222, 208, 135], [58, 162, 65], [183, 102, 181], [204, 204, 204], [255, 255, 255]],
    apple: [[0, 0, 0], [255, 255, 255], [67, 213, 67], [196, 68, 207], [36, 118, 240], [255, 141, 36]],
    sepia: [[28, 18, 10], [92, 62, 36], [168, 124, 78], [236, 214, 176]],
    nous: [[0, 0, 0], [221, 221, 221], [0, 51, 204]],
    zx: zx(215), zxb: zx(255)
  };

  /* ---------- tiny zlib inflate (puff-style) so the bitmaps decode synchronously ---------- */
  function inflate(d, n) {
    const o = new Uint8Array(n); let op = 0, ip = 2, bb = 0, bc = 0;
    const bits = (k) => { while (bc < k) { bb |= d[ip++] << bc; bc += 8; } const v = bb & ((1 << k) - 1); bb >>>= k; bc -= k; return v; };
    const build = (L) => {
      const cnt = new Uint16Array(16), sym = new Uint16Array(L.length), off = new Uint16Array(16);
      for (let i = 0; i < L.length; i++) cnt[L[i]]++;
      cnt[0] = 0;
      for (let i = 1; i < 16; i++) off[i] = off[i - 1] + cnt[i - 1];
      for (let i = 0; i < L.length; i++) if (L[i]) sym[off[L[i]]++] = i;
      return [cnt, sym];
    };
    const dec = (h) => {
      let code = 0, first = 0, idx = 0;
      for (let l = 1; l < 16; l++) {
        code |= bits(1); const c = h[0][l];
        if (code - c < first) return h[1][idx + (code - first)];
        idx += c; first += c; first <<= 1; code <<= 1;
      }
      throw 0;
    };
    const LB = [3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258];
    const LE = [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0];
    const DB = [1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537, 2049, 3073, 4097, 6145, 8193, 12289, 16385, 24577];
    const DE = [0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13, 13];
    for (;;) {
      const last = bits(1), type = bits(2);
      if (type === 0) {
        bb = 0; bc = 0; let len = d[ip] | d[ip + 1] << 8; ip += 4;
        while (len--) o[op++] = d[ip++];
      } else {
        let lh, dh;
        if (type === 1) {
          const L = new Uint8Array(288); L.fill(8, 0, 144); L.fill(9, 144, 256); L.fill(7, 256, 280); L.fill(8, 280);
          lh = build(L); dh = build(new Uint8Array(30).fill(5));
        } else {
          const nl = bits(5) + 257, nd = bits(5) + 1, nc = bits(4) + 4, L = new Uint8Array(19);
          const ORD = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15];
          for (let i = 0; i < nc; i++) L[ORD[i]] = bits(3);
          const ch = build(L), all = new Uint8Array(nl + nd);
          for (let i = 0; i < nl + nd;) {
            const s = dec(ch);
            if (s < 16) all[i++] = s;
            else {
              let p = 0, r;
              if (s === 16) { p = all[i - 1]; r = 3 + bits(2); } else if (s === 17) r = 3 + bits(3); else r = 11 + bits(7);
              while (r--) all[i++] = p;
            }
          }
          lh = build(all.subarray(0, nl)); dh = build(all.subarray(nl));
        }
        for (;;) {
          let s = dec(lh);
          if (s < 256) o[op++] = s;
          else if (s === 256) break;
          else {
            s -= 257; const len = LB[s] + bits(LE[s]); const ds = dec(dh); const dist = DB[ds] + bits(DE[ds]);
            for (let i = 0; i < len; i++, op++) o[op] = o[op - dist];
          }
        }
      }
      if (last) break;
    }
    return o;
  }
  /* ---------- range-coded bitmaps (pieces made with PACK = RANGE): adaptive binary range coder, bit-tree symbols,
     context = (left index, up index). The encoder is rc.js (Builder only); this is the whole decoder. ---------- */
  function rcDec(d, W, H, K) {
    let B = 1; while ((1 << B) < K) B++;
    const n = W * H, a = new Uint8Array(n), P = new Uint16Array((K * K) << B).fill(1024);
    let p = 0, range = 4294967295, code = 0;
    for (let i = 0; i < 4; i++) code = ((code << 8) | (d[p++] || 0)) >>> 0;
    for (let i = 0; i < n; i++) {
      const x = i % W, base = ((x ? a[i - 1] : 0) * K + (i >= W ? a[i - W] : 0)) << B; let m = 1;
      for (let b = 0; b < B; b++) {
        const q = P[base + m], bound = (range >>> 11) * q;
        if (code < bound) { range = bound; P[base + m] = q + ((2048 - q) >> 5); m <<= 1; }
        else { code -= bound; range -= bound; P[base + m] = q - (q >> 5); m = (m << 1) | 1; }
        while (range < 16777216) { range = (range << 8) >>> 0; code = ((code << 8) | (d[p++] || 0)) >>> 0; }
      }
      a[i] = m - (1 << B);
    }
    return a;
  }
  function unpack(z, s) { /*UNPACK*/ return s.c ? rcDec(z, s.w, s.h, s.pal.length) : inflate(z, s.w * s.h); /*END*/ }
  function decodeSrc(s) {
    const bin = atob(s.b64), z = new Uint8Array(bin.length);
    for (let i = 0; i < z.length; i++) z[i] = bin.charCodeAt(i);
    const idx = unpack(z, s), rgb = new Uint8ClampedArray(s.w * s.h * 4);
    for (let i = 0; i < idx.length; i++) { const c = s.pal[idx[i]]; rgb[i * 4] = c[0]; rgb[i * 4 + 1] = c[1]; rgb[i * 4 + 2] = c[2]; rgb[i * 4 + 3] = 255; }
    return { w: s.w, h: s.h, rgb: rgb, pal: s.pal };
  }

  /* ---------- parameters ---------- */
  const DEF = {
    subject: "sample", grid: 160, sample: "nearest",
    exposure: 0, bright: 0, contrast: 0, gamma: 1, sat: 100, hue: 0, poster: 0, gray: false, invert: false,
    palette: "apple", adaptN: 16, dInk: "#dddddd", dPaper: "#000000", palN: 4,
    pal1: "#0a0c00", pal2: "#f0f000", pal3: "#140018", pal4: "#f0d8f4", pal5: "#0033cc", pal6: "#dddddd", pal7: "#ffffff", pal8: "#000000",
    algo: "bayer4", threshold: 128, spread: 100, dGamma: 1, serpentine: true, grayMap: false, metric: "weighted", shimmer: 0,
    nzGrain: 0, nzCyc: 3, nzSrc: 0, nzRad: 18, nzPow: 60,
    rainDens: 40, rainFall: 1.2, rainDir: "down", rainSlant: 0, rainLen: 64, rainSpread: 0, rainNoise: 30, rainWander: 0, seed: 0
  };

  /* ---------- grade (from RASTER) ---------- */
  function grade(src, n, P) {
    const out = new Uint8ClampedArray(n * 4);
    const expF = Math.pow(2, P.exposure / 100), co = P.contrast, cf = (259 * (co + 255)) / (255 * (259 - co)), sat = P.sat / 100;
    const hue = P.hue * Math.PI / 180, doHue = hue !== 0, cosH = Math.cos(hue), sinH = Math.sin(hue);
    const m = [0.213 + cosH * 0.787 - sinH * 0.213, 0.715 - cosH * 0.715 - sinH * 0.715, 0.072 - cosH * 0.072 + sinH * 0.928,
      0.213 - cosH * 0.213 + sinH * 0.143, 0.715 + cosH * 0.285 + sinH * 0.140, 0.072 - cosH * 0.072 - sinH * 0.283,
      0.213 - cosH * 0.213 - sinH * 0.787, 0.715 - cosH * 0.715 + sinH * 0.715, 0.072 + cosH * 0.928 + sinH * 0.072];
    const gamma = P.gamma, poster = P.poster | 0, ps = poster >= 2 ? 255 / (poster - 1) : 0;
    for (let i = 0; i < n; i++) {
      let r = src[i * 4] * expF + P.bright, g = src[i * 4 + 1] * expF + P.bright, b = src[i * 4 + 2] * expF + P.bright;
      if (co) { r = cf * (r - 128) + 128; g = cf * (g - 128) + 128; b = cf * (b - 128) + 128; }
      if (sat !== 1) { const l = luma(r, g, b); r = l + (r - l) * sat; g = l + (g - l) * sat; b = l + (b - l) * sat; }
      if (doHue) { const nr = r * m[0] + g * m[1] + b * m[2], ng = r * m[3] + g * m[4] + b * m[5], nb = r * m[6] + g * m[7] + b * m[8]; r = nr; g = ng; b = nb; }
      if (gamma !== 1) { r = 255 * Math.pow(clamp(r, 0, 255) / 255, gamma); g = 255 * Math.pow(clamp(g, 0, 255) / 255, gamma); b = 255 * Math.pow(clamp(b, 0, 255) / 255, gamma); }
      if (ps) { r = Math.round(r / ps) * ps; g = Math.round(g / ps) * ps; b = Math.round(b / ps) * ps; }
      if (P.gray) { const l = luma(r, g, b); r = l; g = l; b = l; }
      if (P.invert) { r = 255 - r; g = 255 - g; b = 255 - b; }
      out[i * 4] = clamp(r, 0, 255); out[i * 4 + 1] = clamp(g, 0, 255); out[i * 4 + 2] = clamp(b, 0, 255); out[i * 4 + 3] = 255;
    }
    return out;
  }

  function sampleGrid(src, G, H, mode) {
    const out = new Uint8ClampedArray(G * H * 4), sw = src.w, sh = src.h, d = src.rgb;
    for (let y = 0; y < H; y++) for (let x = 0; x < G; x++) {
      const o = (y * G + x) * 4;
      if (mode === "linear" && (G !== sw || H !== sh)) {
        const fx = (x + 0.5) * sw / G - 0.5, fy = (y + 0.5) * sh / H - 0.5;
        const x0 = clamp(Math.floor(fx), 0, sw - 1), y0 = clamp(Math.floor(fy), 0, sh - 1), x1 = Math.min(sw - 1, x0 + 1), y1 = Math.min(sh - 1, y0 + 1);
        const tx = clamp(fx - x0, 0, 1), ty = clamp(fy - y0, 0, 1);
        for (let c = 0; c < 3; c++) {
          const a = d[(y0 * sw + x0) * 4 + c] * (1 - tx) + d[(y0 * sw + x1) * 4 + c] * tx;
          const b = d[(y1 * sw + x0) * 4 + c] * (1 - tx) + d[(y1 * sw + x1) * 4 + c] * tx;
          out[o + c] = a * (1 - ty) + b * ty;
        }
      } else {
        const sx = Math.min(sw - 1, ((x + 0.5) * sw / G) | 0), sy = Math.min(sh - 1, ((y + 0.5) * sh / H) | 0), i = (sy * sw + sx) * 4;
        out[o] = d[i]; out[o + 1] = d[i + 1]; out[o + 2] = d[i + 2];
      }
      out[o + 3] = 255;
    }
    return out;
  }

  function medianCut(data, w, h, count) {
    const samples = [], step = Math.max(1, Math.floor((w * h) / 2500));
    for (let i = 0; i < w * h; i += step) samples.push([data[i * 4], data[i * 4 + 1], data[i * 4 + 2]]);
    let boxes = [samples];
    while (boxes.length < count) {
      let bi = 0, range = -1, ch = 0;
      for (let i = 0; i < boxes.length; i++) {
        const box = boxes[i]; if (box.length < 2) continue;
        for (let c = 0; c < 3; c++) {
          let mn = 255, mx = 0;
          for (let p = 0; p < box.length; p++) { const v = box[p][c]; if (v < mn) mn = v; if (v > mx) mx = v; }
          if (mx - mn > range) { range = mx - mn; bi = i; ch = c; }
        }
      }
      if (range <= 0) break;
      const box = boxes[bi]; box.sort((a, b) => a[ch] - b[ch]);
      const mid = Math.max(1, box.length >> 1);
      boxes.splice(bi, 1, box.slice(0, mid), box.slice(mid));
    }
    return boxes.map((box) => { let r = 0, g = 0, b = 0; for (let i = 0; i < box.length; i++) { r += box[i][0]; g += box[i][1]; b += box[i][2]; } const n = box.length || 1; return [r / n | 0, g / n | 0, b / n | 0]; });
  }

  /* ---------- dither (from RASTER) ---------- */
  const KERNELS = {
    floyd: { div: 16, k: [[1, 0, 7], [-1, 1, 3], [0, 1, 5], [1, 1, 1]] },
    jarvis: { div: 48, k: [[1, 0, 7], [2, 0, 5], [-2, 1, 3], [-1, 1, 5], [0, 1, 7], [1, 1, 5], [2, 1, 3], [-2, 2, 1], [-1, 2, 3], [0, 2, 5], [1, 2, 3], [2, 2, 1]] },
    stucki: { div: 42, k: [[1, 0, 8], [2, 0, 4], [-2, 1, 2], [-1, 1, 4], [0, 1, 8], [1, 1, 4], [2, 1, 2], [-2, 2, 1], [-1, 2, 2], [0, 2, 4], [1, 2, 2], [2, 2, 1]] },
    atkinson: { div: 8, k: [[1, 0, 1], [2, 0, 1], [-1, 1, 1], [0, 1, 1], [1, 1, 1], [0, 2, 1]] },
    burkes: { div: 32, k: [[1, 0, 8], [2, 0, 4], [-2, 1, 2], [-1, 1, 4], [0, 1, 8], [1, 1, 4], [2, 1, 2]] },
    sierra: { div: 32, k: [[1, 0, 5], [2, 0, 3], [-2, 1, 2], [-1, 1, 4], [0, 1, 5], [1, 1, 4], [2, 1, 2], [-1, 2, 2], [0, 2, 3], [1, 2, 2]] },
    sierra2: { div: 4, k: [[1, 0, 2], [-1, 1, 1], [0, 1, 1]] },
    stevenson: { div: 200, k: [[2, 0, 32], [-3, 1, 12], [-1, 1, 26], [1, 1, 30], [3, 1, 16], [-2, 2, 12], [0, 2, 26], [2, 2, 12], [-3, 3, 5], [-1, 3, 12], [1, 3, 12], [3, 3, 5]] }
  };
  const bayerCache = {};
  function bayerMatrix(n) {
    if (bayerCache[n]) return bayerCache[n];
    let m = [0, 2, 3, 1], size = 2;
    while (size < n) {
      const ns = size * 2, next = new Array(ns * ns);
      for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
        const v = m[y * size + x] * 4;
        next[y * ns + x] = v; next[y * ns + x + size] = v + 2; next[(y + size) * ns + x] = v + 3; next[(y + size) * ns + x + size] = v + 1;
      }
      m = next; size = ns;
    }
    return (bayerCache[n] = m);
  }
  /* ---------- noise: loop-safe motion for the dither input ----------
     Added to the pixel values BEFORE the dither. In an ordered dither that only moves the cell it touches; in an error-diffusion dither
     the leftover error is passed on, so a nudge can ripple into its neighbours (glitchy shifts). Every cell gets a sine with a random phase
     and a whole number of cycles per loop (nzCyc), so frame N is exactly frame 0. nzGrain = strength everywhere; nzSrc moving "sources" orbit
     the picture (whole turns per loop) and add nzPow extra strength inside radius nzRad. Weighted toward lit areas so the black stays clean. */
  /*NZ*/function noiseParts(P, G, H, f, N, cache) {
    const gA = (+P.nzGrain || 0) * 0.8, ns = P.nzSrc | 0, sP = (+P.nzPow || 0) * 1.6;
    if (gA <= 0 && !(ns > 0 && sP > 0)) return null;
    const seed = (P.seed | 0) * 131 + 977, n = G * H, cyc = Math.max(1, Math.round(+P.nzCyc || 1)), tt = (((f % N) + N) % N) / N;
    if (!cache.nzPh || cache.nzPh.length !== n || cache.nzSeed !== seed) { cache.nzSeed = seed; cache.nzPh = new Float32Array(n); for (let y = 0; y < H; y++) for (let x = 0; x < G; x++) cache.nzPh[y * G + x] = hash(x, y, seed + 31); }
    const amp = new Float32Array(n).fill(gA), rad = Math.max(2, G * (+P.nzRad || 18) / 200);
    for (let i = 0; i < ns && sP > 0; i++) {
      const turns = (hash(i, 9, seed) > 0.5 ? 1 : -1) * (hash(i, 10, seed) > 0.6 ? 2 : 1), a = 6.283185307179586 * (turns * tt + hash(i, 11, seed));
      const cx = G * (0.12 + 0.76 * hash(i, 5, seed)) + G * (0.05 + 0.15 * hash(i, 6, seed)) * Math.cos(a), cy = H * (0.12 + 0.76 * hash(i, 7, seed)) + H * (0.05 + 0.15 * hash(i, 8, seed)) * Math.sin(a);
      const x0 = Math.max(0, Math.floor(cx - rad)), x1 = Math.min(G - 1, Math.ceil(cx + rad)), y0 = Math.max(0, Math.floor(cy - rad)), y1 = Math.min(H - 1, Math.ceil(cy + rad));
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const d = Math.hypot(x - cx, y - cy); if (d < rad) { const k = 1 - d / rad; amp[y * G + x] += sP * k * k; } }
    }
    return { amp: amp, tt: tt, cyc: cyc, ph: cache.nzPh };
  }
  function noiseField(P, G, H, f, N, cache) {
    const q = noiseParts(P, G, H, f, N, cache); if (!q) return null;
    const n = G * H, out = new Float32Array(n), amp = q.amp, ph = q.ph, tt = q.tt, cyc = q.cyc;
    for (let i = 0; i < n; i++) out[i] = amp[i] * Math.sin(6.283185307179586 * (tt * cyc + ph[i]));
    return out;
  }
  /* Ordered (Bayer) dithers decide every cell on its own, so noise only matters where it can push a cell across a colour boundary.
     For each cell we precompute how far a uniform shift v (noise adds the same v to r, g and b) may go before the nearest palette colour changes
     (a safe interval, because the distance difference between two colours is linear in v). Cells whose noise stays inside it keep the clean result;
     the rest are recomputed with the exact original arithmetic, so the pixels are identical to the slow path. */
  function fastCells(g, G, H, pal, algo, o, q, cache, k0) {
    const n = G * H, clean = cache.cleanCells, bn = algo === "bayer2" ? 2 : algo === "bayer4" ? 4 : algo === "bayer16" ? 16 : 8, mat = bayerMatrix(bn), denom = bn * bn, thr = o.thr, spread = o.spread;
    const gma = o.dGamma, gm = gma !== 1 ? (x) => 255 * Math.pow(x / 255, gma) : (x) => x, weighted = o.metric === "weighted", np = pal.length, W0 = weighted ? 0.299 : 1, W1 = weighted ? 0.587 : 1, W2 = weighted ? 0.114 : 1, EPS = 0.03;
    const near = (r, gg, b) => { let bi = 0, bd = 1e18; for (let i = 0; i < np; i++) { const c = pal[i], dr = r - c[0], dg = gg - c[1], db = b - c[2]; const d = weighted ? dr * dr * 0.299 + dg * dg * 0.587 + db * db * 0.114 : dr * dr + dg * dg + db * db; if (d < bd) { bd = d; bi = i; } } return bi; };
    let F = cache.fp;
    if (!F || F.k !== k0 || F.n !== n) {
      const lo = new Float32Array(n), hi = new Float32Array(n), sc = new Float32Array(n), rm = new Float32Array(n);
      for (let y = 0; y < H; y++) for (let x = 0; x < G; x++) {
        const i = y * G + x, r0 = Math.fround(gm(g[i * 4])), g0 = Math.fround(gm(g[i * 4 + 1])), b0 = Math.fround(gm(g[i * 4 + 2])), t = (mat[(y % bn) * bn + (x % bn)] / denom - thr / 255) * spread;
        const X0 = r0 + t, X1 = g0 + t, X2 = b0 + t, k = near(X0, X1, X2), K = pal[k]; let l = -1e6, h = 1e6;
        for (let j = 0; j < np; j++) {
          if (j === k) continue; const J = pal[j], d0 = J[0] - K[0], d1 = J[1] - K[1], d2 = J[2] - K[2];
          const A = W0 * ((J[0] * J[0] - K[0] * K[0]) - 2 * X0 * d0) + W1 * ((J[1] * J[1] - K[1] * K[1]) - 2 * X1 * d1) + W2 * ((J[2] * J[2] - K[2] * K[2]) - 2 * X2 * d2), B = -2 * (W0 * d0 + W1 * d1 + W2 * d2);
          if (B > 1e-12) l = Math.max(l, -A / B); else if (B < -1e-12) h = Math.min(h, -A / B);
        }
        lo[i] = l; hi[i] = h; sc[i] = 0.1 + 0.9 * Math.min(1, luma(r0, g0, b0) / 110); rm[i] = Math.min(h, -l) - EPS;
      }
      F = cache.fp = { k: k0, n: n, lo: lo, hi: hi, sc: sc, rm: rm };
    }
    const out = new Uint8ClampedArray(clean), amp = q.amp, ph = q.ph, tt = q.tt, cyc = q.cyc, lo = F.lo, hi = F.hi, sc = F.sc, rm = F.rm;
    for (let i = 0; i < n; i++) {
      const a = amp[i]; if (a * sc[i] <= rm[i]) continue;
      const v = Math.fround(a * Math.sin(6.283185307179586 * (tt * cyc + ph[i])));
      const vq = v * sc[i]; if (vq > lo[i] + EPS && vq < hi[i] - EPS) continue;
      const x = i % G, y = (i - x) / G, t = (mat[(y % bn) * bn + (x % bn)] / denom - thr / 255) * spread, r = gm(g[i * 4]), gg = gm(g[i * 4 + 1]), b = gm(g[i * 4 + 2]), vv = v * (0.1 + 0.9 * Math.min(1, luma(r, gg, b) / 110));
      const c = pal[near(Math.fround(r + vv) + t, Math.fround(gg + vv) + t, Math.fround(b + vv) + t)], p = i * 4;
      out[p] = c[0]; out[p + 1] = c[1]; out[p + 2] = c[2];
    }
    return out;
  }/*ENDNZ*/
  /*YL*/
  /* ---------- Yliluoma ordered dithers (arbitrary palette, positional: every cell is decided on its own, so a changed pixel changes
     only itself and a loop stays exact, like Bayer) ----------
     Method 1 plans the best PAIR of palette colours + a mixing ratio for each input colour; the 8x8 matrix then picks one of the two.
     Method 2 builds a list of 16 palette colours whose (gamma-correct) average matches the input, sorts it by brightness, and the matrix
     picks a slot, so several colours can share one pixel's neighbourhood. After J. Yliluoma, "Arbitrary-palette positional dithering algorithm".
     THRESHOLD and SPREAD shift the average brightness exactly as they do for Bayer; the matrix itself always runs its full range. */
  const YM = new Float32Array(64);
  for (let p = 0; p < 64; p++) { const q = p ^ (p >> 3); YM[p] = (((p & 4) >> 2) | ((q & 4) >> 1) | ((p & 2) << 1) | ((q & 2) << 2) | ((p & 1) << 4) | ((q & 1) << 5)) / 64; }
  const ylMemo = { sig: "", m: new Map() };
  function ylCmp(r1, g1, b1, r2, g2, b2) {
    const ld = (r1 * 299 + g1 * 587 + b1 * 114 - r2 * 299 - g2 * 587 - b2 * 114) / 255000, dr = (r1 - r2) / 255, dg = (g1 - g2) / 255, db = (b1 - b2) / 255;
    return (dr * dr * 0.299 + dg * dg * 0.587 + db * db * 0.114) * 0.75 + ld * ld;
  }
  function ylPlan1(pal, r, g, b) {
    let best = 1e99, c1 = 0, c2 = 0, ratio = 32; const n = pal.length;
    for (let i = 0; i < n; i++) for (let j = i; j < n; j++) {
      const A = pal[i], B = pal[j]; let rt = 32;
      if (i !== j) {
        const wr = B[0] !== A[0] ? 299 : 0, wg = B[1] !== A[1] ? 587 : 0, wb = B[2] !== A[2] ? 114 : 0, den = wr + wg + wb;
        if (den) { rt = ((wr ? 299 * 64 * (r - A[0]) / (B[0] - A[0]) : 0) + (wg ? 587 * 64 * (g - A[1]) / (B[1] - A[1]) : 0) + (wb ? 114 * 64 * (b - A[2]) / (B[2] - A[2]) : 0)) / den; rt = Math.max(0, Math.min(63, Math.floor(rt))); }
      }
      const r0 = A[0] + rt * (B[0] - A[0]) / 64, g0 = A[1] + rt * (B[1] - A[1]) / 64, b0 = A[2] + rt * (B[2] - A[2]) / 64;
      const pen = ylCmp(r, g, b, r0, g0, b0) + ylCmp(A[0], A[1], A[2], B[0], B[1], B[2]) * 0.1 * (Math.abs(rt / 64 - 0.5) + 0.5);
      if (pen < best) { best = pen; c1 = i; c2 = j; ratio = rt; }
    }
    const la = pal[c1][0] * 299 + pal[c1][1] * 587 + pal[c1][2] * 114, lb = pal[c2][0] * 299 + pal[c2][1] * 587 + pal[c2][2] * 114;
    return lb >= la ? { lo: c1, hi: c2, rhi: ratio / 64 } : { lo: c2, hi: c1, rhi: (64 - ratio) / 64 };   // hi = the brighter of the pair
  }
  function ylPlan2(pal, pg, lum, r, g, b) {
    const NS = 16, res = [], inv = 1 / 2.2; let tot = 0, sr = 0, sg = 0, sb = 0;
    while (tot < NS) {
      let chosen = 0, amt = 1, least = -1; const maxT = Math.max(1, tot);
      for (let i = 0; i < pal.length; i++) for (let p = 1; p <= maxT; p *= 2) {
        const t = tot + p, tr = Math.pow((sr + pg[i][0] * p) / t, inv) * 255, tg = Math.pow((sg + pg[i][1] * p) / t, inv) * 255, tb = Math.pow((sb + pg[i][2] * p) / t, inv) * 255;
        const pen = ylCmp(r, g, b, tr, tg, tb); if (least < 0 || pen < least) { least = pen; chosen = i; amt = p; }
      }
      for (let p = 0; p < amt && tot < NS; p++) { res.push(chosen); tot++; }
      sr += pg[chosen][0] * amt; sg += pg[chosen][1] * amt; sb += pg[chosen][2] * amt;
    }
    res.sort((a, b2) => lum[a] - lum[b2] || a - b2);
    return { list: res };
  }
  function ylDither(work, w, h, pal, algo, thr, spread, out) {
    // THRESHOLD / SPREAD act as they do for Bayer on the average brightness: a uniform shift of (0.5 - thr/255) * spread levels before planning.
    // The 8x8 matrix always runs its full range, because the planner already chose how much of each colour the pixel needs.
    const two = algo === "yliluoma2", sig = algo + pal.map((c) => c.join(",")).join(";"), bias = (0.5 - thr / 255) * spread;
    if (ylMemo.sig !== sig || ylMemo.m.size > 120000) { ylMemo.sig = sig; ylMemo.m = new Map(); }
    const memo = ylMemo.m;
    const pg = two ? pal.map((c) => [Math.pow(c[0] / 255, 2.2), Math.pow(c[1] / 255, 2.2), Math.pow(c[2] / 255, 2.2)]) : null, lum = pal.map((c) => c[0] * 299 + c[1] * 587 + c[2] * 114);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x, r = clamp(Math.round(work[i * 3] + bias), 0, 255), g = clamp(Math.round(work[i * 3 + 1] + bias), 0, 255), b = clamp(Math.round(work[i * 3 + 2] + bias), 0, 255), key = (r << 16) | (g << 8) | b;
      let pl = memo.get(key); if (!pl) { pl = two ? ylPlan2(pal, pg, lum, r, g, b) : ylPlan1(pal, r, g, b); memo.set(key, pl); }
      const v = YM[(x & 7) + ((y & 7) << 3)];
      const ci = two ? pl.list[(v * pl.list.length) | 0] : (v >= 1 - pl.rhi ? pl.hi : pl.lo), c = pal[ci];
      out[i * 4] = c[0]; out[i * 4 + 1] = c[1]; out[i * 4 + 2] = c[2]; out[i * 4 + 3] = 255;
    }
    return out;
  }/*ENDYL*/
  function applyDither(src, w, h, pal, algo, o) {
    const n = w * h, work = new Float32Array(n * 3), gma = o.dGamma;
    for (let i = 0; i < n; i++) {
      let r = src[i * 4], g = src[i * 4 + 1], b = src[i * 4 + 2];
      if (gma !== 1) { r = 255 * Math.pow(r / 255, gma); g = 255 * Math.pow(g / 255, gma); b = 255 * Math.pow(b / 255, gma); }
      if (o.noise) { const v = o.noise[i] * (0.1 + 0.9 * Math.min(1, luma(r, g, b) / 110)); r += v; g += v; b += v; }
      work[i * 3] = r; work[i * 3 + 1] = g; work[i * 3 + 2] = b;
    }
    const out = new Uint8ClampedArray(n * 4), palL = pal.map((c) => luma(c[0], c[1], c[2])), weighted = o.metric === "weighted", grayMap = !!o.grayMap;
    function nearest(r, g, b) {
      if (grayMap) {
        const l = luma(r, g, b); let bi = 0, bd = 1e9;
        for (let i = 0; i < pal.length; i++) { const d = Math.abs(palL[i] - l); if (d < bd) { bd = d; bi = i; } }
        return pal[bi];
      }
      let bi = 0, bd = 1e18;
      for (let i = 0; i < pal.length; i++) {
        const c = pal[i], dr = r - c[0], dg = g - c[1], db = b - c[2];
        const d = weighted ? dr * dr * 0.299 + dg * dg * 0.587 + db * db * 0.114 : dr * dr + dg * dg + db * db;
        if (d < bd) { bd = d; bi = i; }
      }
      return pal[bi];
    }
    const bayerN = algo === "bayer2" ? 2 : algo === "bayer4" ? 4 : algo === "bayer8" ? 8 : algo === "bayer16" ? 16 : 0, thr = o.thr, spread = o.spread;
    if (bayerN) {
      const mat = bayerMatrix(bayerN), denom = bayerN * bayerN;
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const i = y * w + x, t = (mat[(y % bayerN) * bayerN + (x % bayerN)] / denom - thr / 255) * spread;
        const c = nearest(work[i * 3] + t, work[i * 3 + 1] + t, work[i * 3 + 2] + t);
        out[i * 4] = c[0]; out[i * 4 + 1] = c[1]; out[i * 4 + 2] = c[2]; out[i * 4 + 3] = 255;
      }
      return out;
    }
    /*YL*/if (algo === "yliluoma1" || algo === "yliluoma2") return ylDither(work, w, h, pal, algo, o.thr, o.spread, out);/*ENDYL*/
    if (algo === "threshold" || algo === "none") {
      const ordered = pal.map((c, i) => ({ c: c, l: palL[i] })).sort((a, b) => a.l - b.l);
      for (let i = 0; i < n; i++) {
        const r = work[i * 3], g = work[i * 3 + 1], b = work[i * 3 + 2]; let c;
        if (algo === "threshold") {
          const l = clamp(luma(r, g, b) + (thr - 128), 0, 255);
          c = ordered[Math.min(ordered.length - 1, (l / 255 * ordered.length) | 0)].c;
        } else c = nearest(r + (thr - 128) * 0.15, g + (thr - 128) * 0.15, b + (thr - 128) * 0.15);
        out[i * 4] = c[0]; out[i * 4 + 1] = c[1]; out[i * 4 + 2] = c[2]; out[i * 4 + 3] = 255;
      }
      return out;
    }
    const kernel = KERNELS[algo];
    if (!kernel) return applyDither(src, w, h, pal, "none", o);
    const div = kernel.div, ks = kernel.k, errScale = spread / 100, bias = (thr - 128) * 0.25, serp = !!o.serp;
    for (let y = 0; y < h; y++) {
      const rev = serp && (y & 1), x0 = rev ? w - 1 : 0, x1 = rev ? -1 : w, step = rev ? -1 : 1;
      for (let x = x0; x !== x1; x += step) {
        const i = y * w + x; let r = work[i * 3], g = work[i * 3 + 1], b = work[i * 3 + 2];
        r = clamp(r, 0, 255); g = clamp(g, 0, 255); b = clamp(b, 0, 255);
        const c = nearest(r + bias, g + bias, b + bias);
        out[i * 4] = c[0]; out[i * 4 + 1] = c[1]; out[i * 4 + 2] = c[2]; out[i * 4 + 3] = 255;
        const er = (r - c[0]) * errScale, eg = (g - c[1]) * errScale, eb = (b - c[2]) * errScale;
        for (let k = 0; k < ks.length; k++) {
          const xx = x + (rev ? -ks[k][0] : ks[k][0]), yy = y + ks[k][1];
          if (xx < 0 || xx >= w || yy >= h) continue;
          const j = (yy * w + xx) * 3, f = ks[k][2] / div;
          work[j] += er * f; work[j + 1] += eg * f; work[j + 2] += eb * f;
        }
      }
    }
    return out;
  }

  /* ---------- rain: RASTER's cell rain with a loop-safe clock ----------
     D  = cells every drop travels per loop (a highly composite number near FALL*N)
     span of every run is snapped to a divisor of D, so after N frames every drop is back where it started.
     WANDER is a sine with whole cycles per loop instead of a fresh random value each frame. */
  const HC = [6, 12, 24, 36, 48, 60, 72, 84, 96, 120, 144, 168, 180, 240, 288, 360, 420, 480, 540, 600, 720, 840, 960, 1200, 1440, 1680, 1920];
  function fallD(fall, N) {
    const raw = fall * N; if (raw <= 0) return 0;
    let best = HC[0]; for (const v of HC) if (Math.abs(v - raw) < Math.abs(best - raw)) best = v;
    return best;
  }
  function divisors(D) { const r = []; for (let d = 1; d <= D; d++) if (D % d === 0) r.push(d); return r.length ? r : [1]; }
  const J_WANDER = 2;

  function rainPlan(cells, w, h, P, N, mark, hasAdd) {
    const dens = (+P.rainDens || 0) / 100;
    if (dens <= 0 && !hasAdd) return null;
    const noise = (+P.rainNoise || 0) / 100, wander = (+P.rainWander || 0) / 100, spread = (+P.rainSpread || 0) / 100;
    const len = Math.max(2, P.rainLen | 0), gap = Math.max(1, Math.round(1 + (1 - dens) * 4)), D = fallD(+P.rainFall || 0, N), divs = divisors(D || 1);
    const base = { down: [0, 1], up: [0, -1], left: [-1, 0], right: [1, 0] }[P.rainDir] || [0, 1], a = ((+P.rainSlant || 0) * Math.PI) / 180;
    const vx = base[0] * Math.cos(a) - base[1] * Math.sin(a), vy = base[0] * Math.sin(a) + base[1] * Math.cos(a), px = -vy, py = vx;
    const seed = (P.seed | 0) * 131, hs = (m, e, c) => hash(m + seed, e, c), horizontal = Math.abs(vx) > Math.abs(vy);
    const snap = (s, ug) => { let b = 1; for (const d of divs) if (d <= s) b = d; if (b < ug) for (const d of divs) if (d >= ug) { b = d; break; } return b; };
    const dr = [];  // flat: ex, ey, off0, span, side, wamp, psi, color
    let total = 0;
    function shed(m, edge, pr, pg, pb, forced) {
      const phase = noise ? Math.round(hs(m, 5, 1) * noise * len) : 0, jitter = noise ? (hs(m, 2, 3) - 0.5) * noise * 2 : 0;
      const vary = 1 - spread * hs(m, edge, 4), ug = forced ? 1 : gap;
      const span = snap(Math.max(ug, Math.round(len * vary * (1 - (forced ? 0 : noise) * 0.45 * hs(m, 8, 2)))), ug), nd = Math.max(1, Math.floor(span / ug));
      const ex = horizontal ? edge : m, ey = horizontal ? m : edge, col = (pr << 16) | (pg << 8) | pb;
      for (let k = 0; k < nd; k++) {
        if (!forced && noise && hs(m, edge + k, 11) < noise * 0.28) continue;
        if (total++ > 600000) return;
        dr.push(ex, ey, k * ug + phase, span, jitter, wander, hs(m, k, 13), col);
      }
    }
    const key = (x, y) => { if (x < 0 || y < 0 || x >= w || y >= h) return -1; const i = (y * w + x) * 4; return (cells[i] >> 3) << 10 | (cells[i + 1] >> 3) << 5 | (cells[i + 2] >> 3); };
    const outer = horizontal ? h : w, inner = horizontal ? w : h, fwd = (horizontal ? vx : vy) >= 0;
    for (let m = 0; m < outer; m++) {
      let prev = -1, pr = 0, pg = 0, pb = 0;
      const i0 = fwd ? 1 : inner - 2, i1 = fwd ? inner : -1, st = fwd ? 1 : -1;
      for (let t = i0; t !== i1; t += st) {
        const x = horizontal ? t : m, y = horizontal ? m : t, k = key(x, y), mk = mark ? mark(x, y) : 0, o = (y * w + x) * 4;
        if (mk === 1) shed(m, t, cells[o], cells[o + 1], cells[o + 2], true);
        else if (mk !== 2 && prev >= 0 && k !== prev && hs(x, y, 7) < dens) shed(m, t, pr, pg, pb, false);
        prev = k; pr = cells[o]; pg = cells[o + 1]; pb = cells[o + 2];
      }
    }
    return { dr: Float64Array.from(dr), n: dr.length / 8, D: D, vx: vx, vy: vy, px: px, py: py, mark: mark };
  }
  function rainDraw(plan, base, w, h, f, N, out, occ) {
    out.set(base); occ.fill(0);
    const drop = plan.D ? Math.floor(plan.D * f / N) : 0, wf = ((J_WANDER * f) % N) / N, dr = plan.dr, mark = plan.mark;
    for (let q = 0; q < plan.n; q++) {
      const b = q * 8, span = dr[b + 3], travel = (dr[b + 2] + drop) % span;
      if (travel < 1) continue;
      let side = dr[b + 4];
      if (dr[b + 5]) side += Math.sin(6.283185307179586 * (wf + travel * 0.07 + dr[b + 6])) * 0.5 * dr[b + 5] * (4 + travel * 0.2);
      const x = (dr[b] + plan.vx * travel + plan.px * side) | 0, y = (dr[b + 1] + plan.vy * travel + plan.py * side) | 0;
      if (x < 0 || y < 0 || x >= w || y >= h) continue;
      const i = y * w + x; if (occ[i]) continue;
      if (mark && mark(x, y) === 2) continue;
      occ[i] = 1; const c = dr[b + 7], p = i * 4;
      out[p] = c >> 16; out[p + 1] = (c >> 8) & 255; out[p + 2] = c & 255;
    }
  }

  /* ---------- engine instance ---------- */
  function create(SRC) {
    const srcs = {}, cache = {};
    const sub = (name) => srcs[name] || (srcs[name] = decodeSrc(SRC[name] || SRC[Object.keys(SRC)[0]]));
    const keyOf = (P, ks) => ks.map((k) => P[k]).join("|");
    const dims = (P) => { const s = sub(P.subject), G = P.grid | 0; return [G, Math.max(1, Math.round(G * s.h / s.w))]; };   // cells across, cells down (follows the picture's own shape)
    const GK = ["subject", "grid", "sample", "exposure", "bright", "contrast", "gamma", "sat", "hue", "poster", "gray", "invert"];
    const PK = ["palette", "adaptN", "dInk", "dPaper", "palN", "pal1", "pal2", "pal3", "pal4", "pal5", "pal6", "pal7", "pal8"];
    const DK = ["algo", "threshold", "spread", "dGamma", "serpentine", "grayMap", "metric"], NK = ["nzGrain", "nzCyc", "nzSrc", "nzRad", "nzPow", "seed"];
    function graded(P) {
      const k = keyOf(P, GK);
      if (cache.gk !== k) { const D = dims(P), G = D[0], H = D[1]; cache.gk = k; cache.g = grade(sampleGrid(sub(P.subject), G, H, P.sample), G * H, P); cache.dk = null; }
      return cache.g;
    }
    function palette(P) {
      const D = dims(P), G = D[0], H = D[1]; graded(P);
      if (P.palette === "adaptive") { const k = keyOf(P, GK) + "|" + P.adaptN; if (cache.ak !== k) { cache.ak = k; cache.ap = medianCut(cache.g, G, H, clamp(P.adaptN | 0, 2, 32)); } return cache.ap; }
      if (P.palette === "swatch") { const n = clamp(P.palN | 0, 2, 8), c = []; for (let i = 1; i <= n; i++) c.push(hexRGB(P["pal" + i] || "#000000")); return c; }
      if (P.palette === "duo") return [hexRGB(P.dPaper), hexRGB(P.dInk)];
      if (P.palette === "source") return sub(P.subject).pal;
      return PALETTES[P.palette] || PALETTES["1bit"];
    }
    function cellsAt(P, f, N) {
      const D = dims(P), G = D[0], H = D[1], g = graded(P), shim = +P.shimmer || 0;
      const off = shim ? Math.round(shim * Math.cos(6.283185307179586 * ((f % N) / N))) : 0;
      const k0 = keyOf(P, GK) + "#" + keyOf(P, PK) + "#" + keyOf(P, DK) + "#" + off;
      const bay = (P.algo === "bayer2" || P.algo === "bayer4" || P.algo === "bayer8" || P.algo === "bayer16") && !P.grayMap, np = bay ? noiseParts(P, G, H, f, N, cache) : null, nz = bay ? null : noiseField(P, G, H, f, N, cache), nzOn = !!(np || nz);
      const k = k0 + (nzOn ? "#n" + (f % N) + "#" + keyOf(P, NK) : "");
      const dopts = (noise) => ({ dGamma: +P.dGamma, thr: +P.threshold + off, spread: +P.spread, serp: P.serpentine, grayMap: P.grayMap, metric: P.metric, noise: noise });
      if (cache.ck0 !== k0) { cache.ck0 = k0; cache.clean = null; cache.cleanCells = null; cache.pk = null; }
      if (nzOn) {
        if (!cache.cleanCells) cache.cleanCells = applyDither(g, G, H, palette(P), P.algo, dopts(null));
        cache.clean = cache.cleanCells;
        if (cache.ck !== k) { cache.ck = k; cache.cells = np ? fastCells(g, G, H, palette(P), P.algo, dopts(null), np, cache, k0) : applyDither(g, G, H, palette(P), P.algo, dopts(nz)); }
      } else {
        cache.clean = null; cache.cleanCells = null;
        if (cache.ck !== k) { cache.ck = k; cache.cells = applyDither(g, G, H, palette(P), P.algo, dopts(null)); cache.pk = null; }
      }
      return cache.cells;
    }
    function frame(P, f, N, ex) {
      ex = ex || {};
      const D = dims(P), G = D[0], H = D[1], cells = cellsAt(P, f, N), pcl = cache.clean || cells;
      const pk = keyOf(P, ["rainDens", "rainFall", "rainDir", "rainSlant", "rainLen", "rainSpread", "rainNoise", "rainWander", "seed"]) + "#" + N + "#" + (ex.maskVer | 0) + "#" + (cache.clean ? "c" : "");
      if (cache.pk !== pk || cache.pcells !== pcl) {
        cache.pk = pk; cache.pcells = pcl;
        cache.plan = rainPlan(pcl, G, H, P, N, ex.mark, ex.hasAdd); cache.occ = new Uint8Array(G * H);
      }
      let out;
      if (cache.plan) { out = new Uint8ClampedArray(cells.length); rainDraw(cache.plan, cells, G, H, f, N, out, cache.occ); } else out = new Uint8ClampedArray(cells);
      if (ex.ink) for (let y = 0; y < H; y++) for (let x = 0; x < G; x++) if (ex.ink(x, y)) { const p = (y * G + x) * 4; out[p] = out[p + 1] = out[p + 2] = 0; }
      return { w: G, h: H, data: out, D: cache.plan ? cache.plan.D : 0, drops: cache.plan ? cache.plan.n : 0 };
    }
    return { frame: frame, palette: palette, source: sub, dims: dims };
  }

  /* ---------- token -> look (used by the studio and the Art Blocks script) ---------- */
  function pickW(R, list) { let t = 0; for (const e of list) t += e[0]; let r = R() * t; for (const e of list) { if ((r -= e[0]) < 0) return e; } return list[list.length - 1]; }
  function traits(hashStr) {
    const h = String(hashStr).replace(/^0x/, "").padEnd(64, "0"), s = [0, 1, 2, 3].map((i) => parseInt(h.slice(i * 8, i * 8 + 8), 16));
    const R = sfc32(s[0], s[1], s[2], s[3]); for (let i = 0; i < 12; i++) R();
    const P = Object.assign({}, DEF), F = {};
    const subj = pickW(R, [[100, "sample", "Sample"]]); P.subject = subj[1]; F.Subject = subj[2];
    const pal = pickW(R, [[28, "apple", "Neon Apple II"], [14, "nous", "Nous Blue"], [10, "pico", "Pico"], [12, "cga1h", "CGA High"], [8, "gb", "Game Boy"], [6, "sepia", "Sepia"], [8, "zxb", "ZX Bright"], [6, "gray4", "Gray 4"], [4, "1bit", "1-Bit"], [4, "c64", "C64"]]);
    P.palette = pal[1]; F.Palette = pal[2];
    const alg = pickW(R, [[30, "bayer4", "Bayer 4"], [20, "bayer8", "Bayer 8"], [8, "bayer2", "Bayer 2"], [12, "floyd", "Floyd"], [12, "atkinson", "Atkinson"], [6, "stucki", "Stucki"], [4, "jarvis", "Jarvis"], [4, "sierra2", "Sierra Lite"], [4, "burkes", "Burkes"]]);
    P.algo = alg[1]; F.Method = alg[2];
    const grd = pickW(R, [[15, 96, "Chunky"], [25, 128, "Coarse"], [35, 160, "Native"], [15, 192, "Fine"], [10, 240, "Dense"]]);
    P.grid = grd[1]; F.Cells = grd[2]; P.sample = P.grid === 160 ? "nearest" : "linear";
    const rn = pickW(R, [[3, 0, "Dry"], [25, 20, "Drizzle"], [35, 40, "Rain"], [25, 70, "Downpour"], [12, 100, "Storm"]]);
    P.rainDens = rn[1]; F.Rain = rn[2];
    const dir = pickW(R, [[55, "down", "Down", 0], [12, "up", "Up", 0], [10, "left", "Left", 0], [10, "right", "Right", 0], [13, "down", "Slant", 0]]);
    P.rainDir = dir[1]; if (dir[2] === "Slant") { P.rainSlant = Math.round((R() < 0.5 ? -1 : 1) * (12 + R() * 28)); } F.Direction = dir[2];
    const fl = pickW(R, [[25, 0.6, "Slow"], [45, 1.2, "Steady"], [30, 2.4, "Fast"]]); P.rainFall = fl[1]; F.Fall = fl[2];
    P.rainLen = Math.round(24 + R() * 96); P.rainNoise = Math.round(10 + R() * 50);
    const wd = R(); P.rainWander = wd < 0.55 ? 0 : Math.round(20 + R() * 40); F.Wander = P.rainWander ? "Sway" : "Straight";
    const sh = pickW(R, [[70, 0, "Still"], [20, 20, "Shimmer"], [10, 40, "Flicker"]]); P.shimmer = sh[1]; F.Dither = sh[2];
    P.threshold = Math.round(112 + R() * 32); P.seed = Math.floor(R() * 9999);
    P.gray = R() < 0.04; F.Tone = P.gray ? "Mono" : "Color";
    return { P: P, F: F };
  }

  /* ---------- RASTER preset -> engine params ----------
     Cell size in RASTER is PIXEL x dither SCALE (in raster pixels). The studio dithers a fixed source bitmap,
     so grid = sourceEdge / (pixel * dScale). Only the grade, dither and rain passes carry over; the signal,
     CRT, bend and scope passes are not part of the pure-code engine. RASTER's per-look seed drives letters/signal,
     not rain, so it is not imported. */
  const RASTER_KEYS = ["exposure", "bright", "contrast", "gamma", "sat", "hue", "poster", "gray", "invert", "palette", "adaptN", "dInk", "dPaper", "palN", "pal1", "pal2", "pal3", "pal4", "pal5", "pal6", "pal7", "pal8", "algo", "threshold", "spread", "dGamma", "serpentine", "grayMap", "metric", "rainDens", "rainFall", "rainDir", "rainSlant", "rainLen", "rainSpread", "rainNoise", "rainWander"];
  function fromRaster(a, edge) {
    const P = Object.assign({}, DEF), cell = Math.max(1, (a.pixel | 0 || 1) * (a.dScale | 0 || 1)), cellY = Math.max(1, (a.pixel | 0 || 1) * (a.dSquare === false ? (a.dScaleY | 0 || 1) : (a.dScale | 0 || 1)));
    for (const k of RASTER_KEYS) if (a[k] !== undefined) P[k] = a[k];
    P.grid = clamp(Math.round((edge || 1024) / cell / 8) * 8, 48, 640);
    P.sample = "nearest"; P.shimmer = 0; P.seed = 0;
    if (a.ditherOn === false) P.algo = "none";
    P._cellY = cellY; P._unmapped = ["letters", "lines", "signal", "bend", "crt", "scope", "grav", "bands", "points"].filter((p) => a[p + "On"]);
    return P;
  }

  return { PALETTES: PALETTES, DEF: DEF, create: create, traits: traits, fromRaster: fromRaster, RASTER_KEYS: RASTER_KEYS, hash: hash, fallD: fallD, sfc32: sfc32, hexRGB: hexRGB, inflate: inflate, rcDec: rcDec, divisors: divisors };
})();
if (typeof module !== "undefined") module.exports = ABD;
