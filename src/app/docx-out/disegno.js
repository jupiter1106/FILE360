/* DocxOut: la pagina disegnata da pdf.js, seguendo le scritte mentre si disegnano. I gruppi trasparenti (molti opuscoli) vanno su
   tele a parte, che pdf.js poi incolla: anche lì `prepara` riceve il contesto, con lo spostamento della tela rispetto alla pagina. */
export function disegnaPagina(pg, ctx, viewport, prepara) {
  const posti = new Map([[ctx, [0, 0]]]),
    nuove = new Set();
  let attivo = ctx;
  const segui = c => {
    // al ritorno dal gruppo la tela che lo incolla torna quella attiva
    const incolla = c.drawImage;
    c.drawImage = function (...a) {
      if (posti.has(this)) attivo = this;
      return incolla.apply(this, a);
    };
    prepara(c, () => posti.get(c) || [0, 0]);
  };
  const seguiTela = c => {
    // il primo spostamento di un gruppo è il suo posto nella tela da cui parte
    const sposta = c.translate;
    c.translate = function (x, y) {
      if (nuove.delete(this)) {
        const p = posti.get(attivo) || [0, 0];
        posti.set(this, [p[0] - x, p[1] - y]);
        attivo = this;
      }
      return sposta.call(this, x, y);
    };
    segui(c);
  };
  segui(ctx);
  const doc = pg._transport,
    vera = doc?.canvasFactory;
  if (vera)
    doc.canvasFactory = {
      create(w, h) {
        const e = vera.create(w, h);
        nuove.add(e.context);
        seguiTela(e.context);
        return e;
      },
      reset(e, w, h) {
        vera.reset(e, w, h);
        nuove.add(e.context);
      },
      destroy: e => vera.destroy(e),
    };
  try {
    return pg.render({ canvasContext: ctx, viewport }).promise;
  } finally {
    if (vera) doc.canvasFactory = vera;
  }
}
