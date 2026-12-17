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
