'use client';

import { useEffect, useState } from 'react';
import { useLingua } from '../lib/i18n';
import { scomponi } from '../lib/trattamento';

// Nome latino con le parti in corsivo e il rango (subsp., var., f.) in tondo
export function NomeLatino({ nome }) {
  const m = String(nome || '').match(/^(\S+ \S+?) (subsp\.|var\.|f\.|subvar\.|subf\.|nothosubsp\.|convar\.) (\S+)$/);
  if (m) {
    return (
      <>
        <span className="italic">{m[1]}</span> {m[2]} <span className="italic">{m[3]}</span>
      </>
    );
  }
  return <span className="italic">{nome}</span>;
}

// Chiede alle fonti (Catalogue of Life, GBIF Backbone, WFO, WCVP) cosa dicono del nome della scheda, dei nomi che portano a lei e di TUTTI i suoi sinonimi,
// a lotti di 4 nomi. Ritorna { gruppi, altri }:
//  - gruppi: i nomi del riquadro «Trattamento discordante» (se sono almeno 2)
//  - altri: i taxon diversi a cui alcuni sinonimi portano secondo certe fonti
// Se una fonte non risponde non si dice niente; la scheda resta come prima.
export function useTrattamento(colKey, daCandidati, attiva) {
  const [r, setR] = useState({ gruppi: [], altri: [] });
  const altri = (daCandidati || []).filter(Boolean).join('|');

  useEffect(() => {
    if (!attiva || !colKey) return undefined;
    let vivo = true;
    (async () => {
      const tutti = [];
      let da = 0;
      while (vivo && da !== null) {
        let j = null;
        try {
          const risp = await fetch('/api/trattamento?col=' + encodeURIComponent(colKey) + '&da=' + da + (altri ? '&altri=' + encodeURIComponent(altri) : ''));
          j = risp.ok ? await risp.json() : null;
        } catch (e) {
          j = null;
        }
        if (!j) return; // la fonte non risponde: in silenzio
        tutti.push(...(j.pareri || []));
        if (vivo) setR(scomponi(tutti));
        da = typeof j.prossimo === 'number' ? j.prossimo : null;
      }
    })();
    return () => {
      vivo = false;
    };
  }, [colKey, altri, attiva]);

  return r;
}

// Il riquadro «Trattamento discordante»: ogni nome accettato con l'autore e, sotto, chi lo accetta. Se concordano non compare niente.
export default function Discordanza({ gruppi }) {
  const { tr } = useLingua();
  if (!gruppi || gruppi.length < 2) return null;
  return (
    <div className="mb-3 rounded border border-amber-400 bg-amber-100 p-3">
      <p className="text-sm font-semibold text-amber-900">{tr('td_titolo')}</p>
      <p className="text-xs text-amber-900">{tr('td_schede')}</p>
      {gruppi.map((g) => (
        <div key={g.nome + '|' + g.aut} className="mt-2">
          <p className="text-lg">
            <NomeLatino nome={g.nome} /> <span className="text-gray-600">{g.aut}</span>
          </p>
          <p className="text-xs text-gray-600">{tr('td_accettato', { lista: g.fonti.join(', ') })}</p>
        </div>
      ))}
    </div>
  );
}
