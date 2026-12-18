'use client';

import { useEffect, useState } from 'react';
import { useLingua } from '../lib/i18n';

// Nome latino con le parti in corsivo e il rango (subsp., var., f.) in tondo
function NomeLatino({ nome }) {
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

// "Trattamento discordante": se le fonti (Catalogue of Life, GBIF Backbone, WFO, WCVP) non accettano lo stesso nome,
// in cima alla scheda si scrive ogni nome accettato con l'autore e, sotto, chi lo accetta. Se concordano non compare niente.
// Se una fonte non risponde non si dice niente; la scheda sotto resta come prima.
export default function Discordanza({ colKey, daCandidati, attiva }) {
  const { tr } = useLingua();
  const [dati, setDati] = useState(null);
  const altri = (daCandidati || []).filter(Boolean).slice(0, 6).join('|');

  useEffect(() => {
    if (!attiva || !colKey) return undefined;
    let vivo = true;
    fetch('/api/trattamento?col=' + encodeURIComponent(colKey) + (altri ? '&altri=' + encodeURIComponent(altri) : ''))
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => vivo && setDati(j))
      .catch(() => {});
    return () => {
      vivo = false;
    };
  }, [colKey, altri, attiva]);

  if (!dati || !dati.discordante || !Array.isArray(dati.gruppi) || dati.gruppi.length < 2) return null;
  return (
    <div className="mb-3 rounded border border-amber-300 bg-amber-50 p-3">
      <p className="text-sm font-semibold text-amber-900">{tr('td_titolo')}</p>
      {dati.gruppi.map((g) => (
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
