'use client';

import { useState } from 'react';
import Caratteri from './Caratteri';

const MASSIMO_SINONIMI_CERCATI = 1000; // si cerca sotto tutti i sinonimi: la prima volta ci vuole tempo, poi è tutto salvato

// Nome con l'autore al posto giusto: un autonimo si scrive "Salvia rosmarinus Spenn. subsp. rosmarinus"
export function NomeTaxon({ t }) {
  const m = String(t.nomeLatino || '').match(/^(\S+ \S+) (subsp\.|var\.|f\.) (\S+)$/);
  if (m && t.autoreDellaSpecie) {
    return (
      <>
        <span className="italic">{m[1]}</span> <span className="text-gray-600">{t.autore}</span> {m[2]}{' '}
        <span className="italic">{m[3]}</span>
      </>
    );
  }
  return (
    <>
      <span className="italic">{t.nomeLatino || t.nome}</span> <span className="text-gray-600">{t.autore}</span>
    </>
  );
}

// Le specie segnalate con auct. che NON sono già sinonimi della specie della scheda (solo per quelle ha senso il tasto con le schede)
export function auctVersoAltre(t) {
  const gia = new Set([String(t.nome || '').toLowerCase(), ...(t.sinonimi || []).map((s) => String(s.nome || '').toLowerCase())]);
  return (t.auctItalia || []).filter((x) => !gia.has(String(x.binomio).toLowerCase()));
}

// Una scheda. Quelle "aperta" mostrano subito i caratteri; le altre hanno un pulsante che li prepara quando serve.
export default function Scheda({ t, apertaSubito, onElenco, onCompara, selezionata, senzaElenchi, visti }) {
  const [aperta, setAperta] = useState(apertaSubito);
  const sinonimi = t.sinonimi || [];
  const giaInPagina = (x) => !!visti && visti.has(String(x.binomio).toLowerCase()); // la specie e' gia' una scheda di questa pagina
  const auctDaAprire = auctVersoAltre(t).filter((x) => !giaInPagina(x));
  const figli = t.figli || [];
  const elevate = t.elevate || [];
  const etichette = (t.daCandidati || []).filter((e) => String(e).replace(/ \(sinonimo secondo GBIF Backbone\)$/, '') !== t.nomeCompleto); // non ripetere il nome della scheda stessa
  const daCercare = sinonimi.filter((x) => x.cercabile).map((x) => x.nome).slice(0, MASSIMO_SINONIMI_CERCATI);
  const etichettaStato = (x) =>
    x.stato === 'MISAPPLIED' ? ' (applicato erroneamente)' : x.stato === 'AMBIGUOUS_SYNONYM' ? ' (ambiguo)' : x.stato === 'PROPARTE_SYNONYM' ? ' (in parte)' : '';

  return (
    <section className="mt-6 rounded border border-gray-200 bg-white p-4">
      <h2 className="text-xl">
        <NomeTaxon t={t} />
      </h2>
      <p className="mt-1 text-sm text-gray-600">
        {t.rango?.toLowerCase()} · {t.famiglia}
      </p>
      {((!senzaElenchi && (elevate.length > 0 || figli.length > 0 || auctDaAprire.length > 0)) || onCompara) && (
        <div className="mt-3 flex flex-wrap gap-2">
          {onCompara && (
            <button
              type="button"
              onClick={() => onCompara(t)}
              className={'rounded border px-3 py-1.5 text-sm font-semibold ' + (selezionata ? 'border-amber-500 bg-amber-100 text-amber-900' : 'border-gray-400 text-gray-700 hover:border-amber-500')}
            >
              {selezionata ? 'Scelta: scegline un\'altra' : 'Compara'}
            </button>
          )}
          {!senzaElenchi && elevate.length > 0 && (
            <button type="button" onClick={() => onElenco(t, 'elevate')} className="rounded bg-green-800 px-3 py-1.5 text-sm text-white hover:bg-green-700">
              Ora riconosciute come specie a sé ({elevate.length}) →
            </button>
          )}
          {!senzaElenchi && auctDaAprire.length > 0 && (
            <button type="button" onClick={() => onElenco(t, 'auct')} className="rounded bg-amber-700 px-3 py-1.5 text-sm text-white hover:bg-amber-600">
              Usato con auct.: schede delle specie a cui porta ({auctDaAprire.length}) →
            </button>
          )}
          {!senzaElenchi && figli.length > 0 && (
            <button type="button" onClick={() => onElenco(t, 'figli')} className="rounded bg-green-800 px-3 py-1.5 text-sm text-white hover:bg-green-700">
              Sottospecie e varietà ({figli.length}) →
            </button>
          )}
        </div>
      )}
      {etichette.length > 0 && <p className="mt-2 text-sm text-amber-800">Nome accettato per: {etichette.join(' · ')}</p>}
      {t.areale && (t.areale.nativo || t.areale.introdotto) && (
        <div className="mt-2 text-xs text-gray-700">
          {t.areale.nativo && (
            <p>
              <strong>Areale nativo ({t.areale.fonte}):</strong> {t.areale.nativo}
            </p>
          )}
          {t.areale.introdotto && (
            <p className="mt-1">
              <strong>Introdotta in ({t.areale.fonte}):</strong> {t.areale.introdotto}
            </p>
          )}
        </div>
      )}
      {(t.auctItalia || []).length > 0 && (
        <div className="mt-2 text-xs text-gray-600">
          <p>In altre checklist il nome <span className="italic">{t.auctItalia[0].nome_usato}</span> è riferito (auct.) anche a:</p>
          <ul className="mt-1 list-disc pl-5">
            {t.auctItalia.map((x) => (
              <li key={x.binomio}>
                <span className="italic">{x.binomio}</span> {x.autore} — «{x.sensu.join('; ')}» <span className="text-gray-500">({(x.fonti || []).slice(0, 3).join('; ')}{(x.fonti || []).length > 3 ? '…' : ''})</span>
                {!auctVersoAltre(t).includes(x) && <span className="text-gray-500"> · per COL XR è già un sinonimo di questa specie</span>}
                {giaInPagina(x) && <span className="text-gray-500"> · è una delle schede di questa pagina</span>}
              </li>
            ))}
          </ul>
        </div>
      )}
      {(t.auctIrrisolti || []).length > 0 && (
        <details className="mt-2 text-xs text-gray-600">
          <summary className="cursor-pointer">Usi con auct. non assegnati a nessuna specie ({t.auctIrrisolti.length})</summary>
          <ul className="mt-1 list-disc pl-5">
            {t.auctIrrisolti.map((x) => (
              <li key={x.nome + x.sensu}>{x.motivo}</li>
            ))}
          </ul>
        </details>
      )}
      {t.daCandidati?.length === 0 && t.eraSinonimo && (
        <p className="mt-2 text-sm text-amber-800">
          Il nome cercato era un sinonimo: COL XR lo accetta come <span className="italic">{t.nomeLatino || t.nome}</span>.
        </p>
      )}
      {sinonimi.length > 0 && (
        <details className="mt-2 text-sm text-gray-700">
          <summary className="cursor-pointer">Sinonimi secondo COL XR ({sinonimi.length})</summary>
          <ul className="mt-1 list-disc pl-5">
            {sinonimi.map((x) => (
              <li key={x.nomeCompleto}>
                <span className="italic">{x.nome}</span> {x.autore}
                <span className="text-gray-500">{etichettaStato(x)}</span>
              </li>
            ))}
          </ul>
        </details>
      )}
      {t.erroreElevate && <p className="mt-1 text-xs text-gray-400">Specie elevate non disponibili ora: {t.erroreElevate}</p>}
      {t.erroreSinonimi && <p className="mt-1 text-xs text-gray-400">Sinonimi non disponibili ora: {t.erroreSinonimi}</p>}

      {aperta ? (
        <Caratteri key={t.colKey} colKey={t.colKey} sinonimiDaCercare={daCercare} />
      ) : (
        <button type="button" onClick={() => setAperta(true)} className="mt-4 rounded border border-green-800 px-3 py-1 text-sm text-green-800">
          Mostra la scheda (caratteri e disegni)
        </button>
      )}

    </section>
  );
}

export const SCHEDE_SUBITO = 3; // le prime schede si aprono da sole; le schede già pronte nel database si aprono sempre
