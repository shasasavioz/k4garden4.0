'use client';

import { useEffect, useState } from 'react';
import Scheda, { auctVersoAltre, SCHEDE_SUBITO } from './Scheda';
import { useLingua } from '../lib/i18n';

// Pagina con le schede COMPLETE di tutte le specie elevate (o di tutte le sottospecie e varietà) di un taxon.
// Le schede si preparano una dopo l'altra (3 alla volta) e compaiono man mano.
export default function Elenco({ genere, padre, onElenco, onCompara, selezione }) {
  const voci = (genere === 'tutte' ? [...(padre.figli || []), ...(padre.elevate || [])] : genere === 'elevate' ? padre.elevate : genere === 'auct' ? auctVersoAltre(padre).map((x) => ({ nome: x.binomio })) : padre.figli) || [];
  const { tr } = useLingua();
  const [risultati, setRisultati] = useState({});

  useEffect(() => {
    let attuale = true;
    let prossimo = 0;
    setRisultati({});
    async function lavora() {
      while (attuale) {
        const i = prossimo++;
        if (i >= voci.length) return;
        let taxa = [];
        try {
          const r = await fetch('/api/cerca?esatto=1&q=' + encodeURIComponent(voci[i].nome));
          const d = await r.json();
          if (d.trovato) taxa = d.taxa || [];
        } catch (e) {
          taxa = [];
        }
        if (!attuale) return;
        setRisultati((prima) => ({ ...prima, [i]: taxa }));
      }
    }
    lavora();
    lavora();
    lavora();
    return () => {
      attuale = false;
    };
  }, [genere, padre.colKey]);

  const fatte = Object.keys(risultati).length;
  // nella pagina delle auct. una voce può portare alla stessa specie della scheda in alto (es. puberula = sinonimo di pusilla): non si ripete
  const viste = new Set(genere === 'auct' ? [padre.colKey] : []);
  const schede = voci.flatMap((v, i) =>
    (risultati[i] || [])
      .filter((t) => {
        if (viste.has(t.colKey)) return false;
        viste.add(t.colKey); // la stessa specie non compare due volte (due nomi dell'elenco possono portare alla stessa scheda)
        return true;
      })
      .map((t) => ({ t, chiave: i + '-' + t.colKey }))
  );

  return (
    <div>
      {fatte < voci.length && (
        <p className="mt-4 text-sm text-gray-500">
          {tr('el_prep', { f: fatte, n: voci.length })}
        </p>
      )}
{genere !== 'figli' && genere !== 'tutte' && (
        <>
          <p className="mt-6 text-xs font-semibold uppercase tracking-wide text-gray-500">{tr('el_cercata')}</p>
          <Scheda key={'padre-' + padre.colKey} t={padre} apertaSubito onElenco={onElenco} onCompara={onCompara} selezionata={selezione?.colKey === padre.colKey} senzaElenchi />
        </>
      )}
      <p className={(genere === 'figli' ? 'mt-6' : 'mt-8') + ' text-xs font-semibold uppercase tracking-wide text-gray-500'}>
        {genere === 'tutte' ? tr('t_tutte') : genere === 'elevate' ? tr('t_elevate') : genere === 'auct' ? tr('el_auct_head') : tr('t_figli')}
      </p>
      {schede.map(({ t, chiave }, indice) => (
        <Scheda key={chiave} t={t} apertaSubito={indice < SCHEDE_SUBITO || t.caratteriPronti > 0} onElenco={onElenco} onCompara={onCompara} selezionata={selezione?.colKey === t.colKey} />
      ))}
      {genere === 'auct' && fatte === voci.length && schede.length === 0 && (
        <p className="mt-4 rounded border border-amber-300 bg-amber-50 p-3 text-sm">
          {tr('el_auct_vuoto')}
        </p>
      )}
      {genere !== 'auct' && fatte === voci.length && Object.values(risultati).some((r) => r.length === 0) && (
        <p className="mt-4 text-sm text-gray-500">{tr('el_non_trovate')}</p>
      )}
    </div>
  );
}
