/* pdf.js decodifica le foto JPEG in JavaScript: una pagina scansionata a 300 punti teneva occupato il suo motore 0,7 secondi,
   a ogni disegno, miniature comprese. Il browser fa lo stesso in un decimo del tempo e fuori dal motore. build.py aggiunge questa
   funzione al worker (CORREZIONI): riceve l'immagine di pdf.js e dà una ImageBitmap, o null se deve pensarci pdf.js come sempre
   (maschere, CMYK, colori con Decode, JPEG tagliati o insoliti, browser che non sa farlo). */
{
  /* le ultime foto decodificate: dopo una modifica (o cambiando strumento) la pagina ha quasi sempre le stesse di prima, e averle
   già pronte la fa comparire subito. Si confrontano i byte, uno per uno; dopo mezzo minuto senza usarle si lasciano andare */
  // punti in tutto: quattro pagine A4 a 300 punti su un computer con memoria, due altrove
  const POSTO = navigator.deviceMemory >= 8 && !/Mobi|Android|iPhone|iPad/.test(navigator.userAgent) ? 40e6 : 18e6;
  let foto = [],
    scade = 0;
  const uguali = (a, b) => {
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
    return true;
  };
  function tieni(f) {
    let posto = POSTO;
    foto = [f, ...foto.filter(x => x !== f)].filter(x => (posto -= x.W * x.H) >= 0);
    clearTimeout(scade);
    scade = setTimeout(() => (foto = []), 30000);
  }
  self.f360Jpeg = async e => {
    try {
      const { width: W, height: H, image, colorSpace } = e,
        esito = bitmap => ({ data: null, width: W, height: H, bitmap, interpolate: e.interpolate }),
        attese = { DeviceGray: 1, DeviceRGB: 3 }[colorSpace?.name];
      if (!attese || e.smask || e.mask || e.imageMask || e.needsDecode || e.bpc !== 8 || !('maybeLength' in image)) return null;
      if (W * H < 250000 || W > 16000 || H > 16000 || W * H > 1e8 || typeof createImageBitmap !== 'function') return null;
      if (image.params?.get?.('ColorTransform') != null) return null;
      const b = image.bytes,
        gia = foto.find(f => f.W === W && f.H === H && f.nome === colorSpace.name && uguali(f.b, b));
      if (gia) {
        tieni(gia);
        return esito(await createImageBitmap(gia.bitmap));
      }
      if (b[0] !== 0xff || b[1] !== 0xd8) return null;
      // i segmenti prima dell'immagine: il profilo colore e l'orientamento della foto non contano in un PDF, si lasciano fuori
      const pezzi = [b.subarray(0, 2)];
      let p = 2,
        visto = false;
      for (;;) {
        if (b[p] !== 0xff) return null;
        const m = b[p + 1],
          fine = p + 2 + ((b[p + 2] << 8) | b[p + 3]);
        if (!(fine < b.length) || m === 0xff) return null;
        if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) {
          if (m > 0xc2 || b[p + 4] !== 8 || ((b[p + 5] << 8) | b[p + 6]) !== H || ((b[p + 7] << 8) | b[p + 8]) !== W || b[p + 9] !== attese) return null;
          visto = true;
        }
        if (m === 0xda) break;
        if (m !== 0xe1 && m !== 0xe2) pezzi.push(b.subarray(p, fine));
        p = fine;
      }
      // un JPEG tagliato a metà: pdf.js ne mostra comunque la parte che c'è
      let z = b.length;
      while (z > b.length - 64 && !(b[z - 2] === 0xff && b[z - 1] === 0xd9)) z--;
      if (!visto || z <= b.length - 64) return null;
      pezzi.push(b.subarray(p, z));
      const bitmap = await createImageBitmap(new Blob(pezzi, { type: 'image/jpeg' }), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
      if (bitmap.width !== W || bitmap.height !== H) return null;
      tieni({ W, H, nome: colorSpace.name, b: b.slice(), bitmap: await createImageBitmap(bitmap) });
      return esito(bitmap);
    } catch {
      return null;
    }
  };
}
