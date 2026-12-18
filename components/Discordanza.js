'use client';

import { useEffect, useState } from 'react';
import { useLingua } from '../lib/i18n';
import { raggruppa, chiave } from '../lib/trattamento';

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
export default function Discordanza({ colKey, daCandidati, attiva, nomeScheda, onNomeGiaScritto }) {
  const { tr } = useLingua();
  const [gruppi, setGruppi] = useState([]);
  const altri = (daCandidati || []).filter(Boolean).join('|');

  useEffect(() => {
    if (!attiva || !colKey) return undefined;
    let vivo = true;
    // si chiedono i nomi a lotti (nome della scheda, nomi che portano a lei, tutti i sinonimi); il riquadro compare appena le fonti si contraddicono
    (async () => {
      const tutti = [];
      let da = 0;
      while (vivo && da !== null) {
        let j = null;
        try {
          const r = await fetch('/api/trattamento?col=' + encodeURIComponent(colKey) + '&da=' + da + (altri ? '&altri=' + encodeURIComponent(altri) : ''));
          j = r.ok ? await r.json() : null;
        } catch (e) {
          j = null;
        }
        if (!j) return; // la fonte non risponde: in silenzio
        tutti.push(...(j.pareri || []));
        if (vivo) setGruppi(raggruppa(tutti).map((g) => ({ nome: g.nome, aut: g.aut, fonti: g.fonti })));
        da = typeof j.prossimo === 'number' ? j.prossimo : null;
      }
    })();
    return () => {
      vivo = false;
    };
  }, [colKey, altri, attiva]);

  // se il nome della scheda è già scritto nel riquadro, il titolo della scheda non si ripete
  const nomeGiaScritto = gruppi.length >= 2 && !!nomeScheda && gruppi.some((g) => chiave(g.nome) === chiave(nomeScheda));
  useEffect(() => {
    if (onNomeGiaScritto) onNomeGiaScritto(nomeGiaScritto);
  }, [nomeGiaScritto, onNomeGiaScritto]);

  if (gruppi.length < 2) return null;
  return (
    <div className="mb-3 rounded border border-amber-300 bg-amber-50 p-3">
      <p className="text-sm font-semibold text-amber-900">{tr('td_titolo')}</p>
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
