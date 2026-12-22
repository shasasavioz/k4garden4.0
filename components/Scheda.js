'use client';

import { contaFigli, chiaveFigli, nomeConRango } from '../lib/etichettaFigli';
import { useEffect, useState, useSyncExternalStore } from 'react';
import Caratteri from './Caratteri';
import Discordanza, { useTrattamento, NomeLatino } from './Discordanza';
import { chiave } from '../lib/trattamento';
import { cognomiAutore } from '../lib/ancoraIpni';
import { useLingua } from '../lib/i18n';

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
// Le schede aperte in questa pagina (nome + cognomi dell'autore): una scheda chiusa non si propone se la stessa e' gia' aperta da un'altra parte
const APERTE = new Map();
const ASCOLTATORI = new Set();
let VERSIONE = 0;
const avvisa = () => {
  VERSIONE += 1;
  ASCOLTATORI.forEach((f) => f());
};
const ascolta = (f) => {
  ASCOLTATORI.add(f);
  return () => ASCOLTATORI.delete(f);
};
function registra(id) {
  APERTE.set(id, (APERTE.get(id) || 0) + 1);
  avvisa();
  return () => {
    const n = (APERTE.get(id) || 1) - 1;
    if (n > 0) APERTE.set(id, n);
    else APERTE.delete(id);
    avvisa();
  };
}
const idNome = (nome, aut) => chiave(nome) + '|' + cognomiAutore(aut).join(',');
// stesso nome e stesso autore; se uno dei due non ha l'autore (una sottospecie nominale) vale il nome da solo
const stessoId = (x, y) => {
  const [k, c] = x.split('|');
  const [k2, c2] = y.split('|');
  return k === k2 && (!c || !c2 || c === c2);
};
const apertaInPagina = (nome, aut) => {
  const id = idNome(nome, aut);
  for (const altro of APERTE.keys()) if (stessoId(id, altro)) return true;
  return false;
};

export default function Scheda({ t, apertaSubito, onElenco, onCompara, selezionata, senzaElenchi, visti, tinta, antenati = [] }) {
  const { tr, tj } = useLingua();
  const [aperta, setAperta] = useState(apertaSubito);
  // finche' e' aperta, la scheda si segna come «gia' in pagina»: le schede chiuse dello stesso nome non si riproporranno
  const idProprio = idNome(t.nomeLatino || t.nome, t.autore);
  useEffect(() => (aperta ? registra(idProprio) : undefined), [aperta, idProprio]);
  const { gruppi: gruppiBase, altri: altriBase } = useTrattamento(t.colKey, t.daCandidati, aperta);
  // un nome che nasce da un sinonimo ma e' LO STESSO nome della scheda (cambia solo l'autore di combinazione) non e' un altro taxon: va nel riquadro, non in riga rossa
  const chiaveScheda = chiave(t.nomeLatino || t.nome);
  const nomiFonti = [...gruppiBase, ...altriBase.filter((a) => chiave(a.nome) === chiaveScheda)];
  // i nomi gia' aperti sopra questa scheda nella pagina (nome + cognomi dell'autore) non si riproporranno ne' in riga rossa ne' come scheda chiusa
  const propri = [...antenati, idNome(t.nomeLatino || t.nome, t.autore)];
  const giaSopra = (x) => propri.some((p) => stessoId(idNome(x.nome, x.aut), p));
  const altriTutti = altriBase.filter((a) => chiave(a.nome) !== chiaveScheda);
  const altriTaxon = altriTutti.filter((a) => !giaSopra(a));
  // il riquadro «Trattamento discordante» scrive già il nome della scheda: il titolo non si ripete
  // il nome della scheda si scrive nel riquadro con il SUO nome (una sottospecie nominale non diventa il nome della specie), e il titolo non si ripete
  const nomeScheda = t.nomeLatino || t.nome;
  const gruppiRiquadro = nomiFonti.map((g) => (chiave(g.nome) === chiave(nomeScheda) ? { ...g, nome: nomeScheda } : g));
  const titoloNascosto = false; // il titolo della scheda resta sempre: il riquadro dice che ogni nome ha la sua scheda
  // sinonimi che alcune fonti portano a un altro taxon (asterisco rosso)
  const sinonimiAltrove = new Set(altriTutti.flatMap((a) => a.vie).map((v) => chiave(v)));
  const sinonimi = t.sinonimi || [];
  const giaInPagina = (x) => !!visti && visti.has(String(x.binomio).toLowerCase()); // la specie e' gia' una scheda di questa pagina
  const auctDaAprire = auctVersoAltre(t).filter((x) => !giaInPagina(x));
  const figli = t.figli || [];
  const elevate = t.elevate || [];
  const etichette = (t.daCandidati || []).filter((e) => String(e).replace(/ \(sinonimo secondo (?:GBIF Backbone|WCVP \(Kew\))\)$/, '') !== t.nomeCompleto); // non ripetere il nome della scheda stessa
  // sinonimi con asterisco rosso (un'altra fonte li porta a un altro taxon): i loro testi vanno nella scheda di quell'altro nome, non qui
  const escludiSin = sinonimi.filter((x) => x.cercabile && sinonimiAltrove.has(chiave(x.nome))).map((x) => x.nome);
  const daCercare = sinonimi.filter((x) => x.cercabile && !escludiSin.includes(x.nome)).map((x) => x.nome).slice(0, MASSIMO_SINONIMI_CERCATI);
  const etichettaStato = (x) =>
    x.stato === 'MISAPPLIED' ? tr('st_misapplied') : x.stato === 'AMBIGUOUS_SYNONYM' ? tr('st_ambiguous') : x.stato === 'PROPARTE_SYNONYM' ? tr('st_proparte') : '';

  return (
    <section className={'mt-6 rounded border p-4 ' + (tinta === 'rossa' ? 'border-red-300 bg-red-50' : tinta === 'gialla' || gruppiRiquadro.length >= 2 ? 'border-amber-300 bg-amber-50' : 'border-gray-200 bg-white')}>
      <Discordanza gruppi={gruppiRiquadro} />
      {!titoloNascosto && (
        <h2 className="text-xl">
          <NomeTaxon t={t} />
        </h2>
      )}
      {t.famiglia && <p className="mt-1 text-sm text-gray-600">{tr('sc_famiglia', { f: t.famiglia })}</p>}
      {altriTaxon.map((a) => (
        <p key={a.nome + '|' + a.aut} className="mt-1 text-xs text-red-600">
          * {tr('td_altrove', { fonti: a.fonti.join(', ') })} <NomeLatino nome={a.nome} /> {a.aut}
        </p>
      ))}
      {((!senzaElenchi && (elevate.length > 0 || figli.length > 0 || auctDaAprire.length > 0)) || onCompara) && (
        <div className="mt-3 flex flex-wrap gap-2">
          {onCompara && (
            <button
              type="button"
              onClick={() => onCompara(t)}
              className={'rounded border px-3 py-1.5 text-sm font-semibold ' + (selezionata ? 'border-amber-500 bg-amber-100 text-amber-900' : 'border-gray-400 text-gray-700 hover:border-amber-500')}
            >
              {selezionata ? tr('sc_scelta') : tr('compara')}
            </button>
          )}
          {!senzaElenchi && elevate.length > 0 && (
            <button type="button" onClick={() => onElenco(t, 'tutte')} className="rounded bg-green-800 px-3 py-1.5 text-sm text-white hover:bg-green-700">
              {tr('sc_tutte', { n: elevate.length + figli.length })}
            </button>
          )}
          {!senzaElenchi && auctDaAprire.length > 0 && (
            <button type="button" onClick={() => onElenco(t, 'auct')} className="rounded bg-amber-700 px-3 py-1.5 text-sm text-white hover:bg-amber-600">
              {tr('sc_auct', { n: auctDaAprire.length })}
            </button>
          )}
          {!senzaElenchi && elevate.length === 0 && figli.length > 0 && (
            <button type="button" onClick={() => onElenco(t, 'figli')} className="rounded bg-green-800 px-3 py-1.5 text-sm text-white hover:bg-green-700">
              {(() => { const c = contaFigli(figli); return tr(chiaveFigli('sc_figli', c), { n: figli.length, s: c.s, v: c.v }); })()}
            </button>
          )}
        </div>
      )}
      {etichette.length > 0 && <p className="mt-2 text-sm text-amber-800">{tr('sc_accettato_per', { lista: etichette.join(' · ') })}</p>}
      {t.areale && (t.areale.nativo || t.areale.introdotto) && (
        <div className="mt-2 text-xs text-gray-700">
          {t.areale.nativo && (
            <p>
              <strong>{tr('sc_nativo', { fonte: t.areale.fonte })}</strong> {t.areale.nativo}
            </p>
          )}
          {t.areale.introdotto && (
            <p className="mt-1">
              <strong>{tr('sc_introdotta', { fonte: t.areale.fonte })}</strong> {t.areale.introdotto}
            </p>
          )}
        </div>
      )}
      {(t.auctItalia || []).length > 0 && (
        <div className="mt-2 text-xs text-gray-600">
          <p>{tj('auct_titolo', { nome: <span className="italic">{t.auctItalia[0].nome_usato}</span> })}</p>
          <ul className="mt-1 list-disc pl-5">
            {t.auctItalia.map((x) => (
              <li key={x.binomio}>
                <span className="italic">{x.binomio}</span> {x.autore} — «{x.sensu.join('; ')}» <span className="text-gray-500">({(x.fonti || []).slice(0, 3).join('; ')}{(x.fonti || []).length > 3 ? '…' : ''})</span>
                {!auctVersoAltre(t).includes(x) && <span className="text-gray-500">{tr('sc_gia_sin')}</span>}
                {giaInPagina(x) && <span className="text-gray-500">{tr('sc_gia_pagina')}</span>}
              </li>
            ))}
          </ul>
        </div>
      )}
      {(t.auctIrrisolti || []).length > 0 && (
        <details className="mt-2 text-xs text-gray-600">
          <summary className="cursor-pointer">{tr('sc_auct_irr', { n: t.auctIrrisolti.length })}</summary>
          <ul className="mt-1 list-disc pl-5">
            {t.auctIrrisolti.map((x) => (
              <li key={x.nome + x.sensu}>{tr('mo_auct', { nome: x.nome, sensu: x.sensu, fonti: (x.fonti || []).slice(0, 4).join('; ') })}</li>
            ))}
          </ul>
        </details>
      )}
      {t.daCandidati?.length === 0 && t.eraSinonimo && (
        <p className="mt-2 text-sm text-amber-800">
          {tj('sc_era_sin', { nome: <span className="italic">{t.nomeLatino || t.nome}</span> })}
        </p>
      )}
      {sinonimi.length > 0 && (
        <details className="mt-2 text-sm text-gray-700">
          <summary className="cursor-pointer">{t.secondo ? tr('sc_sinonimi_fonte', { fonte: t.secondo, n: sinonimi.length }) : tr(sinonimi.every((x) => x.fonte === 'GBIF Backbone') ? 'sc_sinonimi_bb' : 'sc_sinonimi', { n: sinonimi.length })}</summary>
          <ul className="mt-1 list-disc pl-5">
            {sinonimi.map((x) => (
              <li key={x.nomeCompleto}>
                <span className="italic">{nomeConRango(x.nome || x.nomeCompleto, x.rango)}</span> {x.autore}
                {sinonimiAltrove.has(chiave(x.nomeCompleto || x.nome)) && <span className="text-red-600"> *</span>}
                <span className="text-gray-500">{etichettaStato(x)}</span>
              </li>
            ))}
          </ul>
        </details>
      )}
      {t.erroreElevate && <p className="mt-1 text-xs text-gray-400">{tr('sc_err_elev', { e: t.erroreElevate })}</p>}
      {t.erroreSinonimi && <p className="mt-1 text-xs text-gray-400">{tr('sc_err_sin', { e: t.erroreSinonimi })}</p>}

      {aperta ? (
        <Caratteri key={t.colKey} colKey={t.colKey} sinonimiDaCercare={daCercare} escludi={escludiSin} />
      ) : (
        <button type="button" onClick={() => setAperta(true)} className="mt-4 rounded border border-green-800 px-3 py-1 text-sm text-green-800">
          {tr('sc_mostra')}
        </button>
      )}

      {/* una scheda chiusa per ogni altro nome del riquadro: quello che una fonte accetta e il Catalogue of Life no */}
      {gruppiRiquadro.length >= 2 &&
        gruppiRiquadro
          .filter((g) => chiave(g.nome) !== chiaveScheda)
          .map((g) => (
            <AltroTaxon key={'fonte-' + g.nome + '|' + g.aut} a={g} tinta="gialla" colKeyQui={t.colKey} antenati={propri} onElenco={onElenco} onCompara={onCompara} />
          ))}

      {altriTaxon.map((a) => (
        <AltroTaxon key={'altro-' + a.nome + '|' + a.aut} a={a} colKeyQui={t.colKey} antenati={propri} onElenco={onElenco} onCompara={onCompara} />
      ))}

    </section>
  );
}

// Scheda CHIUSA di un altro taxon, a cui alcuni sinonimi portano secondo certe fonti: nome, famiglia, chi lo accetta e il pulsante per aprirla
function AltroTaxon({ a, colKeyQui, onElenco, onCompara, tinta = 'rossa', antenati = [] }) {
  const { tr } = useLingua();
  useSyncExternalStore(ascolta, () => VERSIONE, () => 0); // si ridisegna quando un'altra scheda si apre o si chiude
  const [stato, setStato] = useState('chiusa'); // chiusa | carico | aperta | stessa | manca
  const [taxa, setTaxa] = useState([]);
  // un nome che il Catalogue of Life accetta si apre con la sua scheda; uno che accettano solo altre fonti, con la scheda «secondo quella fonte»
  const indirizzo = a.fonti.includes('Catalogue of Life')
    ? '/api/cerca?esatto=1&q=' + encodeURIComponent(a.nome + (a.aut ? ' ' + a.aut : ''))
    : '/api/scheda-fonte?nome=' + encodeURIComponent(a.nome) + '&autore=' + encodeURIComponent(a.aut || '') + '&fonti=' + encodeURIComponent(a.fonti.join(','));
  async function apri() {
    setStato('carico');
    try {
      const r = await fetch(indirizzo);
      const d = await r.json();
      const trovati = d.trovato ? d.taxa || [] : [];
      if (!trovati.length) return setStato('manca');
      if (trovati.every((x) => x.colKey === colKeyQui)) return setStato('stessa'); // per il Catalogue of Life e' la scheda che sta gia' qui sopra
      setTaxa(trovati);
      setStato('aperta');
    } catch (e) {
      setStato('manca');
    }
  }
  // «Compara» anche sulla scheda chiusa: si prende il taxon senza aprire la scheda
  const [attesa, setAttesa] = useState(false);
  async function compara() {
    setAttesa(true);
    try {
      const r = await fetch(indirizzo);
      const d = await r.json();
      const primo = d.trovato ? (d.taxa || [])[0] : null;
      if (primo && onCompara) onCompara(primo);
    } catch (e) {
      // senza risposta non si fa nulla: si può riprovare
    }
    setAttesa(false);
  }
  if (stato === 'aperta') {
    return taxa.map((x) => <Scheda key={x.colKey} t={x} apertaSubito tinta={tinta} antenati={antenati} onElenco={onElenco} onCompara={onCompara} />);
  }
  return (
    <div className={'mt-4 rounded border p-3 ' + (tinta === 'gialla' ? 'border-amber-300 bg-amber-50' : 'border-red-300 bg-red-50')}>
      <p className="text-lg">
        <NomeLatino nome={a.nome} /> <span className="text-gray-600">{a.aut}</span>
      </p>
      {a.fam && <p className="text-sm text-gray-600">{tr('sc_famiglia', { f: a.fam })}</p>}
      <p className="text-xs text-gray-600">{tr('td_accettato', { lista: a.fonti.join(', ') })}</p>
      {stato === 'chiusa' && apertaInPagina(a.nome, a.aut) && <p className="mt-2 text-sm text-gray-500">{tr('td_gia')}</p>}
      {stato === 'chiusa' && !apertaInPagina(a.nome, a.aut) && (
        <div className="mt-2 flex flex-wrap gap-2">
          {onCompara && (
            <button type="button" onClick={compara} disabled={attesa} className="rounded border border-gray-400 px-3 py-1 text-sm font-semibold text-gray-700 hover:border-amber-500">
              {attesa ? tr('td_carico') : tr('compara')}
            </button>
          )}
          <button type="button" onClick={apri} className="rounded border border-green-800 px-3 py-1 text-sm text-green-800">
            {tr('td_apri')}
          </button>
        </div>
      )}
      {stato === 'carico' && <p className="mt-2 text-sm text-gray-500">{tr('td_carico')}</p>}
      {stato === 'stessa' && <p className="mt-2 text-sm text-gray-500">{tr('td_stessa')}</p>}
      {stato === 'manca' && <p className="mt-2 text-sm text-gray-500">{tr('td_nonscheda')}</p>}
    </div>
  );
}

export const SCHEDE_SUBITO = 3; // le prime schede si aprono da sole; le schede già pronte nel database si aprono sempre
