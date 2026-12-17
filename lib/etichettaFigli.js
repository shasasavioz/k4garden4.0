// Conta le sottospecie e le varieta' tra i "figli" di una scheda (per scrivere sul pulsante quali sono).
export function contaFigli(figli) {
  let s = 0;
  let v = 0;
  for (const f of figli || []) {
    const r = String((f && f.rango) || '').toUpperCase();
    const n = String((f && f.nome) || '');
    if (r === 'VARIETY' || / var\. /.test(n)) v++;
    else s++;
  }
  return { s, v };
}
// Sceglie la parola giusta: solo sottospecie, solo varieta', oppure tutte e due.
export function chiaveFigli(prefisso, { s, v }) {
  return prefisso + (s && v ? '_sv' : v ? '_v' : '_s');
}

// "Centaurea fischeri cheiranthifolia" -> "Centaurea fischeri subsp. cheiranthifolia" (o var., f.) in base al rango dato dal Catalogue of Life.
// Cambia solo come il nome si MOSTRA: il nome salvato e quello usato per le ricerche restano com'erano.
export function nomeConRango(nome, rango) {
  const marc = { SUBSPECIES: 'subsp.', VARIETY: 'var.', FORM: 'f.', SUBVARIETY: 'subvar.', SUBFORM: 'subf.' }[String(rango || '').toUpperCase()];
  const n = String(nome || '');
  if (!marc) return n;
  const p = n.split(' ');
  if (p.length !== 3 || p[1] === '×' || p[1] === 'x' || /\.$/.test(p[2])) return n; // gia' con il marcatore, o ibrido
  return p[0] + ' ' + p[1] + ' ' + marc + ' ' + p[2];
}
