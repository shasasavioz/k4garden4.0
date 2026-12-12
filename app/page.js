'use client';

import { useEffect, useState } from 'react';
import Confronto, { ScegliDue } from '../components/Confronto';

// Caratteri di un taxon, letti dal database (se mancano, si preparano la prima volta: ci vuole qualche secondo).
function Caratteri({ colKey, sinonimiDaCercare = [] }) {
  const [stato, setStato] = useState('carico'); // carico | fatto | vuoto | errore
  const [lista, setLista] = useState([]);
  const [messaggio, setMessaggio] = useState('');
  const [curatore, setCuratore] = useState(false);
  const [avanzamento, setAvanzamento] = useState('');

  useEffect(() => {
    setCuratore(new URLSearchParams(window.location.search).get('curatore') === '1');
  }, []);

  useEffect(() => {
    let annullato = false;
    async function carica() {
      setStato('carico');
      try {
        let r = await fetch('/api/caratteri?col=' + encodeURIComponent(colKey));
        let d = await r.json();
        if (r.status === 409) {
          // nessun testo salvato: prima si raccolgono le fonti, poi si riprova
          await fetch('/api/fonti?col=' + encodeURIComponent(colKey));
          r = await fetch('/api/caratteri?col=' + encodeURIComponent(colKey));
          d = await r.json();
        }
        if (annullato) return;
        if (r.status === 409) {
          // nessun testo sotto il nome accettato: si prova ancora sotto i sinonimi
          setStato('vuoto');
          setMessaggio('Non ho ancora trovato fonti con una descrizione di questa specie.');
        } else if (d.errore) {
          setStato('errore');
          setMessaggio(d.errore);
          return;
        } else {
          setLista(d.caratteri || []);
          setStato((d.caratteri || []).length ? 'fatto' : 'vuoto');
          if (!(d.caratteri || []).length) setMessaggio('Nessun carattere verificato per ora.');
        }

        // fonti aggiunte dopo la prima volta (Tela Botanica): se il taxon non le ha ancora cercate si cercano ora (se sono già salvate la risposta è immediata)
        let nuovi = 0;
        for (const fonteExtra of ['tela', 'bhl']) {
          if (annullato) return;
          try {
            const rt = await fetch('/api/fonti?col=' + encodeURIComponent(colKey) + '&fonte=' + fonteExtra);
            const dt = await rt.json();
            nuovi += dt.nuoviApprovati || 0;
          } catch (e) {
            // la fonte non risponde: la scheda funziona lo stesso
          }
        }
        if (annullato) return;

        // poi si cerca anche sotto i sinonimi (secondo COL XR): i testi finiscono nella scheda del nome accettato
        for (let i = 0; i < sinonimiDaCercare.length; i++) {
          if (annullato) return;
          setAvanzamento('Cerco anche sotto i sinonimi (' + (i + 1) + '/' + sinonimiDaCercare.length + ')…');
          try {
            const rs = await fetch('/api/fonti?col=' + encodeURIComponent(colKey) + '&sinonimo=' + encodeURIComponent(sinonimiDaCercare[i]));
            const ds = await rs.json();
            nuovi += ds.nuoviApprovati || 0;
          } catch (e) {
            // un sinonimo che non risponde non blocca la scheda
          }
        }
        if (annullato) return;
        if (nuovi > 0) {
          setAvanzamento('Aggiorno i caratteri con i nuovi testi…');
          try {
            const r2 = await fetch('/api/caratteri?col=' + encodeURIComponent(colKey) + '&rifai=1');
            const d2 = await r2.json();
            if (!annullato && (d2.caratteri || []).length) {
              setLista(d2.caratteri);
              setStato('fatto');
            }
          } catch (e) {
            // restano i caratteri di prima
          }
        }
        if (!annullato) setAvanzamento('');
      } catch (e) {
        if (!annullato) {
          setStato('errore');
          setMessaggio('Non riesco a leggere i caratteri.');
        }
      }
    }
    carica();
    return () => {
      annullato = true;
    };
  }, [colKey]);

  if (stato === 'carico') return <p className="mt-4 text-sm text-gray-500">Preparo i caratteri… (la prima volta ci vuole qualche secondo)</p>;
  if (stato !== 'fatto')
    return (
      <div className="mt-4 text-sm text-gray-600">
        <p>{messaggio}</p>
        {avanzamento && <p className="mt-1 text-gray-500">{avanzamento}</p>}
      </div>
    );

  return (
    <>
    {avanzamento && <p className="mt-4 text-sm text-gray-500">{avanzamento}</p>}
    <ul className="mt-4 grid gap-3 sm:grid-cols-2">
      {lista.map((c, i) => (
        <li key={i} className="flex gap-3 rounded border border-gray-200 bg-white p-3">
          {c.svg ? (
            <div className="flex shrink-0 gap-1">
              <div className="h-16 w-16 shrink-0 rounded border border-gray-200 bg-white" dangerouslySetInnerHTML={{ __html: c.svg }} />
              {c.svg2 && <div className="h-16 w-16 shrink-0 rounded border border-gray-200 bg-white" dangerouslySetInnerHTML={{ __html: c.svg2 }} />}
            </div>
          ) : (
            <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded border border-dashed border-gray-300 text-[10px] text-gray-400">
              {c.chiave ? 'da disegnare' : ''}
            </div>
          )}
          <div className="text-sm">
            <div className="text-xs uppercase tracking-wide text-gray-500">{c.organo}</div>
            <div>{c.dettaglio}</div>
            <div className="mt-1 text-xs text-gray-500">
              «{c.citazione}» — {c.fonte || c.fonti_testi?.titolo}
            </div>
            {curatore && (
              <div className="mt-1 break-all text-[10px] text-blue-700">
                {c.chiave ? 'chiave: ' + c.chiave : 'nessun disegno: ' + c.perche}
              </div>
            )}
          </div>
        </li>
      ))}
    </ul>
    </>
  );
}

const MASSIMO_SINONIMI_CERCATI = 1000; // si cerca sotto tutti i sinonimi: la prima volta ci vuole tempo, poi è tutto salvato

// Nome con l'autore al posto giusto: un autonimo si scrive "Salvia rosmarinus Spenn. subsp. rosmarinus"
function NomeTaxon({ t }) {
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
function auctVersoAltre(t) {
  const gia = new Set([String(t.nome || '').toLowerCase(), ...(t.sinonimi || []).map((s) => String(s.nome || '').toLowerCase())]);
  return (t.auctItalia || []).filter((x) => !gia.has(String(x.binomio).toLowerCase()));
}

// Una scheda. Quelle "aperta" mostrano subito i caratteri; le altre hanno un pulsante che li prepara quando serve.
function Scheda({ t, apertaSubito, onElenco, onCompara, selezionata, senzaElenchi }) {
  const [aperta, setAperta] = useState(apertaSubito);
  const sinonimi = t.sinonimi || [];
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
      {((!senzaElenchi && (elevate.length > 0 || figli.length > 0 || auctVersoAltre(t).length > 0)) || onCompara) && (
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
          {!senzaElenchi && auctVersoAltre(t).length > 0 && (
            <button type="button" onClick={() => onElenco(t, 'auct')} className="rounded bg-amber-700 px-3 py-1.5 text-sm text-white hover:bg-amber-600">
              Usato con auct.: schede delle specie a cui porta ({auctVersoAltre(t).length}) →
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

// Pagina con le schede COMPLETE di tutte le specie elevate (o di tutte le sottospecie e varietà) di un taxon.
// Le schede si preparano una dopo l'altra (3 alla volta) e compaiono man mano.
function Elenco({ genere, padre, onElenco, onCompara, selezione }) {
  const voci = (genere === 'elevate' ? padre.elevate : genere === 'auct' ? auctVersoAltre(padre).map((x) => ({ nome: x.binomio })) : padre.figli) || [];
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
        if (genere === 'auct') viste.add(t.colKey);
        return true;
      })
      .map((t) => ({ t, chiave: i + '-' + t.colKey }))
  );

  return (
    <div>
      {fatte < voci.length && (
        <p className="mt-4 text-sm text-gray-500">
          Preparo le schede ({fatte}/{voci.length})…
        </p>
      )}
      <p className="mt-6 text-xs font-semibold uppercase tracking-wide text-gray-500">Specie cercata (per confrontarla)</p>
      <Scheda key={'padre-' + padre.colKey} t={padre} apertaSubito onElenco={onElenco} onCompara={onCompara} selezionata={selezione?.colKey === padre.colKey} senzaElenchi />
      <p className="mt-8 text-xs font-semibold uppercase tracking-wide text-gray-500">
        {genere === 'elevate' ? 'Ora riconosciute come specie a sé' : genere === 'auct' ? 'Specie a cui portano gli usi con auct. in Italia' : 'Sottospecie e varietà ancora riconosciute'}
      </p>
      {schede.map(({ t, chiave }, indice) => (
        <Scheda key={chiave} t={t} apertaSubito={indice < SCHEDE_SUBITO || t.caratteriPronti > 0} onElenco={onElenco} onCompara={onCompara} selezionata={selezione?.colKey === t.colKey} />
      ))}
      {genere === 'auct' && fatte === voci.length && schede.length === 0 && (
        <p className="mt-4 rounded border border-amber-300 bg-amber-50 p-3 text-sm">
          Secondo COL XR i nomi segnalati portano alla stessa specie della scheda in alto (sono suoi sinonimi): non c&apos;è un&apos;altra scheda da mostrare.
        </p>
      )}
      {genere !== 'auct' && fatte === voci.length && schede.length < voci.length && (
        <p className="mt-4 text-sm text-gray-500">Alcune schede non sono state trovate in COL XR.</p>
      )}
    </div>
  );
}

const SCHEDE_SUBITO = 3; // le prime schede si aprono da sole; le schede già pronte nel database si aprono sempre

export default function Home() {
  const [nome, setNome] = useState('');
  const [stato, setStato] = useState('fermo'); // fermo | cerco | fatto | errore
  const [risposta, setRisposta] = useState(null);
  const [suggerimenti, setSuggerimenti] = useState([]);
  const [tendina, setTendina] = useState(false);
  const [vista, setVista] = useState(null); // null = risultato della ricerca; altrimenti { genere, padre } = pagina delle elevate / sottospecie
  const [storia, setStoria] = useState([]); // le pagine precedenti, per il pulsante "Indietro"
  const [selezione, setSelezione] = useState(null); // la prima scheda scelta col tasto "Compara"
  const [confronto, setConfronto] = useState(null); // { a, b }: i due taxa da confrontare
  const [avvisoCompara, setAvvisoCompara] = useState('');
  const [sceltaDue, setSceltaDue] = useState(false); // la pagina "Compara due specie" con le due barre

  // tasto "Compara" di una scheda: la prima si ricorda, alla seconda si apre il confronto
  function comparaScheda(t) {
    if (!selezione) {
      setSelezione(t);
    } else if (selezione.colKey && selezione.colKey === t.colKey) {
      // è la stessa specie (può comparire in due pagine): resta scelta, per toglierla c'è «annulla»
      setAvvisoCompara('È la stessa specie già scelta (codice ' + t.colKey + '): premi «Compara» su un\'altra scheda.');
    } else {
      setAvvisoCompara('');
      setConfronto({ a: selezione, b: t });
      window.scrollTo?.({ top: 0 });
      setSelezione(null);
    }
  }

  // clic su una scheda: si va alla pagina con le schede delle specie elevate (o delle sottospecie e varietà) di quel taxon
  function apriElenco(padre, genere) {
    setStoria((s) => [...s, vista]);
    setVista({ genere, padre });
    window.scrollTo?.({ top: 0 });
  }

  function indietro() {
    const prima = storia[storia.length - 1];
    setStoria((s) => s.slice(0, -1));
    setVista(prima || null);
    window.scrollTo?.({ top: 0 });
  }

  // barra a tendina: dopo 3 lettere propone i nomi (senza autore, con subsp. e var.)
  useEffect(() => {
    const q = nome.trim();
    if (q.length < 3) {
      setSuggerimenti([]);
      setTendina(false);
      return;
    }
    let attuale = true;
    const timer = setTimeout(async () => {
      try {
        const r = await fetch('/api/suggerisci?q=' + encodeURIComponent(q));
        const lista = await r.json();
        if (!attuale) return;
        setSuggerimenti(Array.isArray(lista) ? lista : []);
        setTendina(Array.isArray(lista) && lista.length > 0);
      } catch (e) {
        if (attuale) setSuggerimenti([]);
      }
    }, 250);
    return () => {
      attuale = false;
      clearTimeout(timer);
    };
  }, [nome]);

  function inviaForm(evento) {
    evento.preventDefault();
    setStoria([]);
    setVista(null);
    setTendina(false);
    eseguiRicerca(nome);
  }

  async function eseguiRicerca(testo) {
    const q = String(testo || '').trim();
    if (q.length < 3) return;
    setNome(q);
    setTendina(false);
    setStato('cerco');
    setRisposta(null);
    try {
      const r = await fetch('/api/cerca?q=' + encodeURIComponent(q));
      const dati = await r.json();
      setRisposta(dati);
      setStato(dati.errore ? 'errore' : 'fatto');
    } catch (e) {
      setRisposta({ errore: 'Non riesco a contattare il server.' });
      setStato('errore');
    }
  }

  return (
    <main className="mx-auto max-w-2xl p-6">
      <h1 className="text-3xl font-semibold">K4Garden 4.0</h1>
      <p className="mt-1 text-sm text-gray-600">Scrivi il nome di una pianta: COL XR decide il nome accettato.</p>

      <form onSubmit={inviaForm} className="mt-6 flex gap-2">
        <input
          value={nome}
          autoComplete="off"
          onFocus={() => suggerimenti.length > 0 && setTendina(true)}
          onChange={(e) => setNome(e.target.value)}
          placeholder="es. Potentilla pusilla"
          className="flex-1 rounded border border-gray-300 px-3 py-2"
        />
        <button className="rounded bg-green-800 px-4 py-2 text-white" disabled={stato === 'cerco'}>
          {stato === 'cerco' ? 'Cerco…' : 'Cerca'}
        </button>
      </form>

      <button
        type="button"
        onClick={() => setSceltaDue(true)}
        className="mt-3 w-full rounded border border-gray-400 px-4 py-2 text-sm font-semibold text-gray-700 hover:border-amber-500"
      >
        Compara due specie
      </button>
      {selezione && (
        <p className="fixed inset-x-3 bottom-3 z-40 mx-auto max-w-xl rounded border border-amber-400 bg-amber-50 p-3 text-xs text-amber-900 shadow-lg">
          Scelta: <span className="italic">{selezione.nomeLatino || selezione.nome}</span>. Premi «Compara» su un&apos;altra scheda per confrontarle.{' '}
          {avvisoCompara && <strong>{avvisoCompara} </strong>}
          <button type="button" onClick={() => { setSelezione(null); setAvvisoCompara(''); }} className="underline">
            annulla
          </button>
        </p>
      )}

      {tendina && suggerimenti.length > 0 && (
        <ul className="mt-1 overflow-hidden rounded border border-green-700 bg-white shadow">
          {suggerimenti.map((x) => (
            <li key={x.nome}>
              <button
                type="button"
                onClick={() => {
                  setTendina(false);
                  setStoria([]);
                  setVista(null);
                  eseguiRicerca(x.nome);
                }}
                className="flex w-full flex-col px-3 py-2 text-left text-sm hover:bg-green-50"
              >
                <span className="italic font-semibold">{x.nome}</span>
                <span className="text-[11px] text-gray-500">
                  {x.famiglia}
                  {x.stato && x.stato !== 'ACCEPTED' ? ' · ' + x.stato.toLowerCase().replace(/_/g, ' ') : ''}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}

      {!vista && stato === 'errore' && (
        <p className="mt-6 rounded border border-red-300 bg-red-50 p-3 text-sm text-red-800">
          {risposta?.errore}
        </p>
      )}

      {!vista && stato === 'fatto' && risposta && !risposta.trovato && (
        <p className="mt-6 rounded border border-yellow-300 bg-yellow-50 p-3 text-sm">
          COL XR non ha una corrispondenza esatta per «{risposta.cercato}». Controlla l&apos;ortografia.
        </p>
      )}

      {vista && (
        <div>
          <button type="button" onClick={indietro} className="mt-4 rounded border border-gray-400 px-3 py-1 text-sm text-gray-700">
            ← Indietro
          </button>
          <button type="button" onClick={() => setSceltaDue(true)} className="mt-4 ml-2 rounded border border-gray-400 px-3 py-1 text-sm text-gray-700">
            Compara due specie
          </button>
          <h2 className="mt-4 text-lg">
            {vista.genere === 'elevate' ? 'Ora riconosciute come specie a sé · ' : vista.genere === 'auct' ? 'Usi con auct. in Italia · ' : 'Sottospecie e varietà ancora riconosciute · '}
            <span className="italic">{vista.padre.nomeLatino || vista.padre.nome}</span>
          </h2>
          {vista.genere === 'elevate' && (vista.padre.figli || []).length > 0 && (
            <button
              type="button"
              onClick={() => apriElenco(vista.padre, 'figli')}
              className="mt-3 rounded bg-green-800 px-3 py-1.5 text-sm text-white hover:bg-green-700"
            >
              Sottospecie e varietà di <span className="italic">{vista.padre.nomeLatino || vista.padre.nome}</span> ({vista.padre.figli.length}) →
            </button>
          )}
          <Elenco key={vista.genere + vista.padre.colKey} genere={vista.genere} padre={vista.padre} onElenco={apriElenco} onCompara={comparaScheda} selezione={selezione} />
        </div>
      )}

      {!vista && stato === 'fatto' && risposta?.viaDryades && (
        <p className="mt-6 rounded border border-amber-300 bg-amber-50 p-3 text-sm">
          COL XR non conosce «{risposta.viaDryades.usato}». Dryades (Flora d&apos;Italia) lo porta a <span className="italic">{risposta.viaDryades.accettato}</span>: ecco la scheda decisa da COL XR.
        </p>
      )}

      {!vista && stato === 'fatto' && risposta?.trovato && risposta.taxa?.length > 1 && (
        <p className="mt-6 rounded border border-blue-200 bg-blue-50 p-3 text-sm">
          Per «{risposta.cercato}» COL XR conosce {risposta.taxa.length} taxa diversi: ecco le schede di tutti.
        </p>
      )}

      {!vista &&
        stato === 'fatto' &&
        risposta?.trovato &&
        (risposta.taxa || []).map((t, i) => (
          <Scheda key={t.colKey} t={t} apertaSubito={i < SCHEDE_SUBITO || t.caratteriPronti > 0} onElenco={apriElenco} onCompara={comparaScheda} selezionata={selezione?.colKey === t.colKey} />
        ))}

      {!vista && stato === 'fatto' && risposta?.infoNome && (
        <section className="mt-8 rounded border border-gray-300 bg-gray-50 p-4 text-sm text-gray-700">
          {risposta.infoNome.auct.length > 0 && (
            <div>
              <h3 className="font-semibold">
                In altre checklist il nome <span className="italic">{risposta.infoNome.nome}</span> è riferito (auct.) anche a:
              </h3>
              <ul className="mt-1 list-disc pl-5">
                {risposta.infoNome.auct.map((x) => (
                  <li key={x.binomio}>
                    <button
                      type="button"
                      onClick={() => {
                        setStoria([]);
                        setVista(null);
                        setNome(x.binomio);
                        eseguiRicerca(x.binomio);
                      }}
                      className="italic text-green-800 underline"
                    >
                      {x.binomio}
                    </button>{' '}
                    {x.autore} — «{x.sensu.join('; ')}» <span className="text-xs text-gray-500">({(x.fonti || []).slice(0, 3).join('; ')})</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {(risposta.infoNome.pareri || []).length > 0 && (
            <div className={risposta.infoNome.auct.length > 0 ? 'mt-4' : ''}>
              <h3 className="font-semibold">Altri pareri sul nome (la scheda resta quella di COL XR)</h3>
              <ul className="mt-1 list-disc pl-5">
                {risposta.infoNome.pareri.map((p) => (
                  <li key={p.fonte + p.nome}>
                    {p.fonte} considera <span className="italic">{p.nome}</span> un sinonimo di <span className="italic">{p.accettato}</span>.
                  </li>
                ))}
              </ul>
            </div>
          )}
          {(risposta.infoNome.nonAssegnati.length > 0 || risposta.infoNome.auctIrrisolti.length > 0) && (
            <div className={risposta.infoNome.auct.length > 0 ? 'mt-4' : ''}>
              <h3 className="font-semibold">Binomi irrisolti o non accettati (nessuna specie li accetta)</h3>
              <ul className="mt-1 list-disc pl-5">
                {risposta.infoNome.nonAssegnati.map((x) => (
                  <li key={x.nome + x.autore + x.stato}>
                    <span className="italic">{x.nome}</span> {x.autore} — {x.fonte}
                    {x.pubblicazione ? ': ' + x.pubblicazione : ''}
                    <span className="block text-xs text-gray-500">{x.motivo}</span>
                  </li>
                ))}
                {risposta.infoNome.auctIrrisolti.map((x) => (
                  <li key={x.nome + x.sensu}>{x.motivo}</li>
                ))}
              </ul>
            </div>
          )}
          <p className="mt-3 text-xs text-gray-500">Sono segnalazioni delle checklist: la scheda e il nome accettato li decide sempre COL XR.</p>
        </section>
      )}

      {confronto && <Confronto a={confronto.a} b={confronto.b} onChiudi={() => setConfronto(null)} />}
      {sceltaDue && !confronto && (
        <ScegliDue
          onChiudi={() => setSceltaDue(false)}
          onConfronta={(a, b) => {
            setSceltaDue(false);
            setConfronto({ a, b });
          }}
        />
      )}
    </main>
  );
}
