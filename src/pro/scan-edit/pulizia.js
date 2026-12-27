/* ScanEdit: ritaglio pulito, le righe tolte dalla scansione lasciando la carta */
/* ritaglio pulito: zones = righe da togliere [{x0,y0,x1,y1,size}], hi = pagina disegnata ad alta risoluzione { w, h, rgba, s } */
// area della pagina ad alta risoluzione (in pixel) con le lettere delle zone tolte e la carta ricostruita
export function erase(hi, zones, R, { all = false } = {}) {
  const sz = Math.max(...zones.map(z => z.size), 4),
    s = hi.s;
  R ||= {
    x: Math.min(...zones.map(z => z.x0)) - sz * 0.4,
    y: Math.min(...zones.map(z => z.y0)) - sz * 0.35,
    x1: Math.max(...zones.map(z => z.x1)) + sz * 0.4,
    y1: Math.max(...zones.map(z => z.y1)) + sz * 0.35,
  };
  const X0 = Math.max(0, Math.floor(R.x * s)),
    Y0 = Math.max(0, Math.floor(R.y * s)),
    X1 = Math.min(hi.w, Math.ceil(R.x1 * s)),
    Y1 = Math.min(hi.h, Math.ceil(R.y1 * s));
  const W = X1 - X0,
    H = Y1 - Y0;
  if (W < 2 || H < 2) return null;
  const px = new Uint8ClampedArray(W * H * 4),
    g = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) {
    const src = ((Y0 + y) * hi.w + X0) * 4;
    px.set(hi.rgba.subarray(src, src + W * 4), y * W * 4);
  }
  for (let i = 0; i < g.length; i++) g[i] = (px[i * 4] * 77 + px[i * 4 + 1] * 150 + px[i * 4 + 2] * 29) >> 8;
  const hist = new Uint32Array(256);
  for (const v of g) hist[v]++;
  let acc = 0,
    pap = 245;
  for (let v = 255; v >= 0; v--) {
    acc += hist[v];
    if (acc >= g.length * 0.4) {
      pap = v;
      break;
    }
  }
  let n = 0;
  if (zones.length) {
    const inkT = pap - 55,
      m = new Uint8Array(W * H); // 1 inchiostro, 2 linea (si tiene), 3 da togliere
    for (let i = 0; i < g.length; i++) if (g[i] < inkT) m[i] = 1;
    // linee: tratti orizzontali o verticali molto più lunghi di una lettera
    const hl = Math.round(sz * s * 1.6),
      vl = Math.round(sz * s * 1.25);
    for (let y = 0; y < H; y++) {
      let x = 0;
      while (x < W) {
        if (!m[y * W + x]) {
          x++;
          continue;
        }
        let e = x;
        while (e < W && m[y * W + e]) e++;
        if (e - x >= hl) for (let k = x; k < e; k++) m[y * W + k] = 2;
        x = e;
      }
    }
    for (let x = 0; x < W; x++) {
      let y = 0;
      while (y < H) {
        if (!m[y * W + x]) {
          y++;
          continue;
        }
        let e = y;
        while (e < H && m[e * W + x]) e++;
        if (e - y >= vl) for (let k = y; k < e; k++) m[k * W + x] = 2;
        y = e;
      }
    }
    // pezzi di lettera: si tolgono se cadono in una delle zone
    const inZone = (cx, cy) => zones.some(z => cx >= (z.x0 - 1) * s - X0 && cx <= (z.x1 + 1) * s - X0 && cy >= z.y0 * s - Y0 && cy <= z.y1 * s - Y0);
    const st = [],
      comp = [];
    for (let i0 = 0; i0 < m.length; i0++) {
      if (m[i0] !== 1) continue;
      comp.length = 0;
      st.push(i0);
      m[i0] = 4;
      let sx = 0,
        sy = 0,
        y0 = H,
        y1 = 0;
      while (st.length) {
        const i = st.pop(),
          x = i % W,
          y = (i - x) / W;
        comp.push(i);
        sx += x;
        sy += y;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
        for (let dy = -1; dy <= 1; dy++)
          for (let dx = -1; dx <= 1; dx++) {
            const X = x + dx,
              Y = y + dy;
            if (X < 0 || Y < 0 || X >= W || Y >= H) continue;
            const j = Y * W + X;
            if (m[j] === 1) {
              m[j] = 4;
              st.push(j);
            }
          }
      }
      const kill = y1 - y0 <= sz * s * 1.5 && inZone(sx / comp.length, sy / comp.length);
      // pezzo troppo grande (lettere unite a macchie o al retro trasparente): si toglie la parte dentro la zona della parola
      if (!kill && y1 - y0 > sz * s * 1.5) {
        for (const i of comp) {
          const x = i % W;
          m[i] = inZone(x, (i - x) / W) ? 3 : 5;
        }
        continue;
      }
      for (const i of comp) m[i] = kill ? 3 : 5;
    }
    // oggetti (timbri, firme): tutto ciò che si discosta dalla carta, in chiarezza o in colore (aloni, bordi colorati)
    if (all)
      for (let i = 0; i < m.length; i++) {
        if (m[i] === 2 || m[i] === 3) continue;
        const x = i % W,
          y = (i - x) / W;
        if (!inZone(x, y)) continue;
        const r0 = px[i * 4],
          g0 = px[i * 4 + 1],
          b0 = px[i * 4 + 2];
        if (g[i] < pap - 12 || Math.max(r0, g0, b0) - Math.min(r0, g0, b0) > 22) m[i] = 3;
      }
    // l'alone grigio intorno alle lettere tolte (antialias, sbavature)
    // (per gli oggetti un alone più largo e più tenue: i bordi colorati e gli aloni della compressione arrivano più lontano)
    const ring = all ? Math.max(4, Math.round(s * 1.8)) : Math.max(2, Math.round(s * 0.9)),
      faint = i => {
        if (g[i] < pap - (all ? 4 : 7)) return true;
        if (!all) return false;
        const r0 = px[i * 4],
          g0 = px[i * 4 + 1],
          b0 = px[i * 4 + 2];
        return Math.max(r0, g0, b0) - Math.min(r0, g0, b0) > 8;
      };
    for (let r = 0; r < ring; r++) {
      const add = [];
      for (let i = 0; i < m.length; i++) {
        if (m[i] || !faint(i)) continue;
        const x = i % W;
        let near = false;
        for (let dy = -1; dy <= 1 && !near; dy++)
          for (let dx = -1; dx <= 1; dx++) {
            const X = x + dx,
              j = i + dy * W + dx;
            if (X >= 0 && X < W && j >= 0 && j < m.length && m[j] === 3) {
              near = true;
              break;
            }
          }
        if (near) add.push(i);
      }
      for (const i of add) m[i] = 3;
    }
    // l'ultimo velo della sfumatura (pochi livelli sotto la carta, a 1-2 pixel dal bordo): resterebbe il contorno delle lettere tolte
    if (!all)
      for (let r = 0; r < Math.max(1, Math.round(s * 0.4)); r++) {
        const add = [];
        for (let i = 0; i < m.length; i++) {
          if (m[i] || g[i] >= pap - 1) continue;
          const x = i % W;
          let near = false;
          for (let dy = -1; dy <= 1 && !near; dy++)
            for (let dx = -1; dx <= 1; dx++) {
              const X = x + dx,
                j = i + dy * W + dx;
              if (X >= 0 && X < W && j >= 0 && j < m.length && m[j] === 3) {
                near = true;
                break;
              }
            }
          if (near) add.push(i);
        }
        for (const i of add) m[i] = 3;
      }
    // la fascia di carta attorno alle lettere tolte: nelle scansioni JPEG ha i «riccioli» della compressione (più chiari della
    // carta) che seguono la forma delle lettere; restando, si vedrebbe il contorno chiaro di quello che è stato cancellato
    {
      const r = Math.max(2, Math.round(s * 1.5)),
        ora = [];
      for (let i = 0; i < m.length; i++) if (m[i] === 3) ora.push(i);
      for (const i of ora) {
        const x = i % W,
          y = (i - x) / W;
        for (let yy = Math.max(0, y - r); yy <= Math.min(H - 1, y + r); yy++)
          for (let xx = Math.max(0, x - r); xx <= Math.min(W - 1, x + r); xx++) {
            const j = yy * W + xx;
            if (!m[j] && g[j] >= pap - 12) m[j] = 3;
          }
      }
    }
    // carta ricostruita: tra i pixel di carta più vicini (in orizzontale e in verticale), non dalle linee né dalle altre lettere
    const ok = i => m[i] !== 3 && g[i] >= pap - 40,
      P = [0, 1, 2].map(c => {
        let t = 0,
          k = 0;
        for (let i = 0; i < g.length; i += 3)
          if (!m[i] && g[i] >= pap - 25) {
            t += px[i * 4 + c];
            k++;
          }
        return k ? t / k : pap;
      });
    const out = new Float32Array(W * H * 3),
      wt = new Float32Array(W * H);
    const fillRun = (idx, k, a, b) => {
      for (let j = 0; j < k; j++) {
        const i = idx(j),
          f = (j + 1) / (k + 1);
        for (let c = 0; c < 3; c++) {
          const va = a == null ? P[c] : px[a * 4 + c],
            vb = b == null ? P[c] : px[b * 4 + c];
          out[i * 3 + c] += va * (1 - f) + vb * f;
        }
        wt[i]++;
      }
    };
    for (let y = 0; y < H; y++) {
      let x = 0;
      while (x < W) {
        const i = y * W + x;
        if (m[i] !== 3) {
          x++;
          continue;
        }
        let e = x;
        while (e < W && m[y * W + e] === 3) e++;
        const a = x > 0 && ok(y * W + x - 1) ? y * W + x - 1 : null,
          b = e < W && ok(y * W + e) ? y * W + e : null;
        fillRun(k => y * W + x + k, e - x, a, b);
        x = e;
      }
    }
    for (let x = 0; x < W; x++) {
      let y = 0;
      while (y < H) {
        const i = y * W + x;
        if (m[i] !== 3) {
          y++;
          continue;
        }
        let e = y;
        while (e < H && m[e * W + x] === 3) e++;
        const a = y > 0 && ok((y - 1) * W + x) ? (y - 1) * W + x : null,
          b = e < H && ok(e * W + x) ? e * W + x : null;
        fillRun(k => (y + k) * W + x, e - y, a, b);
        y = e;
      }
    }
    // la grana della carta: ogni pixel ricostruito prende la variazione di un pixel di carta vicino (a caso, sempre lo stesso
    // risultato per la stessa pagina), così l'area ripulita ha la stessa trama e non si distingue
    let seed = (E0 => (E0.X0 * 73856093) ^ (E0.Y0 * 19349663))({ X0, Y0 }) >>> 0;
    const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
    // luminosità vera della carta qui intorno (grana compresa): la ricostruzione la deve avere uguale
    // (solo carta: i grigi delle lettere vicine abbasserebbero la media e la zona ripulita resterebbe più scura, con la forma
    // delle lettere tolte ancora visibile come un'ombra)
    let Ms = 0,
      Mn = 0;
    for (let i = 0; i < m.length; i += 2)
      if (!m[i] && g[i] >= pap - 25) {
        Ms += g[i];
        Mn++;
      }
    const Pl = Mn ? Ms / Mn : (P[0] * 77 + P[1] * 150 + P[2] * 29) >> 8;
    // carta vera specchiata: il pixel cancellato prende quello di carta più vicino riflesso oltre il bordo della zona
    // (a sinistra, a destra, sopra o sotto): così si ripete la trama vera (grana, macchie del retro), non una superficie liscia
    // (né la carta subito attorno all'inchiostro: nelle scansioni JPEG lì ci sono i «riccioli» della compressione, più chiari e
    // più scuri della carta; riflessi nella zona ripulita disegnerebbero la forma delle lettere tolte come una trama)
    const vicino = new Uint8Array(m.length);
    {
      const r = Math.max(2, Math.round(s * 2.5));
      for (let y = 0; y < H; y++)
        for (let x = 0; x < W; x++) {
          const i = y * W + x;
          if (!(m[i] || g[i] < pap - 12)) continue;
          for (let yy = Math.max(0, y - r); yy <= Math.min(H - 1, y + r); yy++)
            vicino.fill(1, yy * W + Math.max(0, x - r), yy * W + Math.min(W - 1, x + r) + 1);
        }
    }
    // il colore della carta lontano dall'inchiostro (dove i pixel vicini da riflettere non ci sono)
    const Pf = [0, 1, 2].map(c => {
      let t = 0,
        k = 0;
      for (let i = 0; i < g.length; i += 2)
        if (!m[i] && !vicino[i] && Math.abs(g[i] - Pl) <= 12) {
          t += px[i * 4 + c];
          k++;
        }
      return k ? t / k : P[c];
    });
    const valid = j => j >= 0 && j < m.length && m[j] !== 3 && m[j] !== 2 && m[j] !== 5 && !vicino[j] && g[j] >= pap - (all ? 16 : 10) && g[j] <= pap + 6; // solo carta vera, non aloni di lettere (i bordi sfumati riflessi lascerebbero un'ombra della forma delle lettere tolte)
    const edgeL = new Int32Array(m.length).fill(-1),
      edgeR = new Int32Array(m.length).fill(-1),
      edgeU = new Int32Array(m.length).fill(-1),
      edgeD = new Int32Array(m.length).fill(-1);
    for (let y = 0; y < H; y++) {
      let l = -1;
      for (let x = 0; x < W; x++) {
        const i = y * W + x;
        if (m[i] !== 3) l = x;
        else edgeL[i] = l;
      }
      let r = -1;
      for (let x = W - 1; x >= 0; x--) {
        const i = y * W + x;
        if (m[i] !== 3) r = x;
        else edgeR[i] = r;
      }
    }
    for (let x = 0; x < W; x++) {
      let u = -1;
      for (let y = 0; y < H; y++) {
        const i = y * W + x;
        if (m[i] !== 3) u = y;
        else edgeU[i] = u;
      }
      let d = -1;
      for (let y = H - 1; y >= 0; y--) {
        const i = y * W + x;
        if (m[i] !== 3) d = y;
        else edgeD[i] = d;
      }
    }
    for (let i = 0; i < m.length; i++)
      if (m[i] === 3) {
        n++;
        const x = i % W,
          y = (i - x) / W;
        let best = -1,
          bd = 1e9;
        const tryD = (j, d) => {
          if (d < bd && valid(j)) {
            bd = d;
            best = j;
          }
        };
        if (edgeL[i] >= 0) {
          const d = x - edgeL[i];
          tryD(y * W + (edgeL[i] - (d - 1)), d);
        }
        if (edgeR[i] >= 0) {
          const d = edgeR[i] - x;
          tryD(y * W + (edgeR[i] + (d - 1)), d);
        }
        if (edgeU[i] >= 0) {
          const d = y - edgeU[i];
          tryD((edgeU[i] - (d - 1)) * W + x, d);
        }
        if (edgeD[i] >= 0) {
          const d = edgeD[i] - y;
          tryD((edgeD[i] + (d - 1)) * W + x, d);
        }
        if (best >= 0) for (let c = 0; c < 3; c++) px[i * 4 + c] = px[best * 4 + c];
        else {
          let gr = 0;
          for (let t = 0; t < 8; t++) {
            const r = 3 + Math.floor(rnd() * 7),
              an = rnd() * 6.283,
              X = Math.round(x + r * Math.cos(an)),
              Y = Math.round(y + r * Math.sin(an));
            if (X < 0 || Y < 0 || X >= W || Y >= H) continue;
            const j = Y * W + X;
            if (m[j] || vicino[j] || g[j] < pap - 30) continue;
            gr = Math.max(-28, Math.min(28, g[j] - Pl));
            break;
          }
          for (let c = 0; c < 3; c++) px[i * 4 + c] = Pf[c] + gr * 0.9;
        }
        px[i * 4 + 3] = 255;
      }
    {
      let fs = 0,
        fn = 0;
      for (let i = 0; i < m.length; i++)
        if (m[i] === 3) {
          fs += (px[i * 4] * 77 + px[i * 4 + 1] * 150 + px[i * 4 + 2] * 29) >> 8;
          fn++;
        }
      const d = fn ? Math.max(-6, Math.min(6, Pl - fs / fn)) : 0;
      if (Math.abs(d) > 0.5) for (let i = 0; i < m.length; i++) if (m[i] === 3) for (let c = 0; c < 3; c++) px[i * 4 + c] += d;
    }
  }
  return { px, W, H, X0, Y0, n, pap };
}

export async function encode(E, s) {
  // con parti trasparenti: PNG scritto qui, che tiene il colore vero anche sotto i pixel trasparenti (il canvas lo azzera,
  // e chi disegna il PDF, ingrandendo la maschera, mescola quel nero ai bordi: un filo scuro attorno a ogni ritaglio)
  for (let i = 3; i < E.px.length; i += 4)
    if (E.px[i] < 255) {
      const bytes = await png(E.px, E.W, E.H),
        blob = new Blob([bytes], { type: 'image/png' });
      return { x: E.X0 / s, y: E.Y0 / s, w: E.W / s, h: E.H / s, url: URL.createObjectURL(blob), bytes };
    }
  const c = document.createElement('canvas');
  c.width = E.W;
  c.height = E.H;
  c.getContext('2d').putImageData(new ImageData(E.px, E.W, E.H), 0, 0);
  const blob = await new Promise(r => c.toBlob(r, 'image/png'));
  c.width = c.height = 0;
  const bytes = new Uint8Array(await blob.arrayBuffer());
  return { x: E.X0 / s, y: E.Y0 / s, w: E.W / s, h: E.H / s, url: URL.createObjectURL(blob), bytes };
}

export async function patch(hi, zones) {
  const E = erase(hi, zones);
  if (!E || !E.n) return null;
  return encode(E, hi.s);
}

export const grayOf = hi =>
  (hi.g ||= (() => {
    const g = new Uint8Array(hi.w * hi.h);
    for (let i = 0, j = 0; i < g.length; i++, j += 4) g[i] = (hi.rgba[j] * 77 + hi.rgba[j + 1] * 150 + hi.rgba[j + 2] * 29) >> 8;
    return g;
  })());

// PNG RGBA a 8 bit (filtro «Sub» su ogni riga, compressione del browser)
const CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
const crc32 = (b, c = 0xffffffff) => {
  for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8);
  return c;
};
async function png(px, W, H) {
  const raw = new Uint8Array(H * (W * 4 + 1));
  for (let y = 0; y < H; y++) {
    const o = y * (W * 4 + 1),
      r = y * W * 4;
    raw[o] = 1;
    for (let x = 0; x < W * 4; x++) raw[o + 1 + x] = (px[r + x] - (x >= 4 ? px[r + x - 4] : 0)) & 255;
  }
  const z = new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer());
  const pezzo = (tipo, dati) => {
    const b = new Uint8Array(12 + dati.length),
      v = new DataView(b.buffer);
    v.setUint32(0, dati.length);
    for (let i = 0; i < 4; i++) b[4 + i] = tipo.charCodeAt(i);
    b.set(dati, 8);
    v.setUint32(8 + dati.length, (crc32(b.subarray(4, 8 + dati.length)) ^ 0xffffffff) >>> 0);
    return b;
  };
  const ih = new Uint8Array(13),
    v = new DataView(ih.buffer);
  v.setUint32(0, W);
  v.setUint32(4, H);
  ih.set([8, 6, 0, 0, 0], 8);
  const parti = [new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]), pezzo('IHDR', ih), pezzo('IDAT', z), pezzo('IEND', new Uint8Array(0))],
    out = new Uint8Array(parti.reduce((n, p) => n + p.length, 0));
  let k = 0;
  for (const p of parti) {
    out.set(p, k);
    k += p.length;
  }
  return out;
}
