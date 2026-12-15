'use client';
// K4Garden 4.0 - frasi dei caratteri nella lingua dell'utente.
// L'italiano e' l'originale: resta se la lingua e' l'italiano, se sei in modalita' curatore (?curatore=1) o se la traduzione non c'e'.
import { useEffect, useState } from 'react';
import { useLingua } from './i18n';

const memoria = new Map(); // lingua + frase -> traduzione (per non richiedere due volte la stessa cosa)

export function useTraduzioni(lista) {
  const { l } = useLingua();
  const [, rinfresca] = useState(0);
  const attivo = l !== 'it' && typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('curatore') !== '1';
  const frasi = (lista || []).map((c) => c.dettaglio).filter(Boolean);
  const chiave = frasi.join('\n');

  useEffect(() => {
    if (!attivo) return;
    const mancanti = [...new Set(frasi)].filter((f) => !memoria.has(l + '|' + f));
    if (!mancanti.length) return;
    let annullato = false;
    (async () => {
      for (let i = 0; i < mancanti.length; i += 40) {
        try {
          const r = await fetch('/api/traduci', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ lingua: l, frasi: mancanti.slice(i, i + 40) }),
          });
          const d = await r.json();
          for (const [k, v] of Object.entries(d.t || {})) memoria.set(l + '|' + k, v);
        } catch (e) { /* resta l'italiano */ }
        if (annullato) return;
        rinfresca((n) => n + 1);
      }
    })();
    return () => { annullato = true; };
  }, [attivo, l, chiave]);

  return (c) => (attivo && memoria.get(l + '|' + c.dettaglio)) || c.dettaglio;
}
