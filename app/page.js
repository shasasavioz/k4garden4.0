'use client';

import { useEffect, useState } from 'react';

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

        // poi si cerca anche sotto i sinonimi (secondo COL XR): i testi finiscono nella scheda del nome accettato
        let nuovi = 0;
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
            <div className="h-16 w-16 shrink-0 rounded border border-gray-200 bg-white" dangerouslySetInnerHTML={{ __html: c.svg }} />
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

// Una scheda "piccola" cliccabile (come nella 2.0): nome, autore, da cosa deriva. Il clic apre la pagina di quel taxon.
function SchedinaTaxon({ nome, autore, dettaglio, onApri }) {
  return (
    <button
      type="button"
      onClick={() => onApri(nome)}
      className="block w-full rounded border border-green-700 bg-green-50 px-3 py-2 text-left text-sm hover:bg-green-100"
    >
      <span className="italic font-semibold">{nome}</span> <span className="text-gray-600">{autore}</span>
      {dettaglio && <span className="block text-xs text-gray-600">{dettaglio}</span>}
    </button>
  );
}

// Una scheda. Quelle "aperta" mostrano subito i caratteri; le altre hanno un pulsante che li prepara quando serve.
function Scheda({ t, apertaSubito, onApri }) {
  const [aperta, setAperta] = useState(apertaSubito);
  const sinonimi = t.sinonimi || [];
  const figli = t.figli || [];
  const elevate = t.elevate || [];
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
      {t.daCandidati?.length > 0 && <p className="mt-2 text-sm text-amber-800">Nome accettato per: {t.daCandidati.join(' · ')}</p>}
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

      {elevate.length > 0 && (
        <div className="mt-5">
          <h3 className="text-sm font-semibold text-gray-800">Ora riconosciute come specie a sé ({elevate.length})</h3>
          <div className="mt-2 grid gap-2 sm:grid-cols-2">
            {elevate.map((x) => (
              <SchedinaTaxon
                key={x.nome}
                nome={x.nome}
                autore={x.autore}
                dettaglio={'ex ' + (x.exInfra || []).slice(0, 2).map((e) => e.nome).join(', ') + (x.famiglia ? ' · ' + x.famiglia : '')}
                onApri={onApri}
              />
            ))}
          </div>
        </div>
      )}

      {figli.length > 0 && (
        <div className="mt-5">
          <h3 className="text-sm font-semibold text-gray-800">Sottospecie e varietà ancora riconosciute ({figli.length})</h3>
          <div className="mt-2 grid gap-2 sm:grid-cols-2">
            {figli.map((f) => (
              <SchedinaTaxon key={f.nome} nome={f.nome} autore={f.autore} dettaglio={f.rango === 'VARIETY' ? 'varietà' : 'sottospecie'} onApri={onApri} />
            ))}
          </div>
        </div>
      )}
    </section>
  );
}

const SCHEDE_SUBITO = 3; // le prime schede si aprono da sole; le schede già pronte nel database si aprono sempre

export default function Home() {
  const [nome, setNome] = useState('');
  const [stato, setStato] = useState('fermo'); // fermo | cerco | fatto | errore
  const [risposta, setRisposta] = useState(null);
  const [suggerimenti, setSuggerimenti] = useState([]);
  const [tendina, setTendina] = useState(false);
  const [storia, setStoria] = useState([]); // le ricerche precedenti, per il pulsante "Indietro"

  // clic su una schedina (specie elevata, sottospecie): si va alla pagina di quel taxon, e si può tornare indietro
  function apri(nomeTaxon) {
    if (risposta?.cercato) setStoria((s) => [...s, risposta.cercato]);
    window.scrollTo?.({ top: 0 });
    eseguiRicerca(nomeTaxon);
  }

  function indietro() {
    const prima = storia[storia.length - 1];
    setStoria((s) => s.slice(0, -1));
    window.scrollTo?.({ top: 0 });
    if (prima) eseguiRicerca(prima);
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

      {tendina && suggerimenti.length > 0 && (
        <ul className="mt-1 overflow-hidden rounded border border-green-700 bg-white shadow">
          {suggerimenti.map((x) => (
            <li key={x.nome}>
              <button
                type="button"
                onClick={() => {
                  setTendina(false);
                  setStoria([]);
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

      {stato === 'errore' && (
        <p className="mt-6 rounded border border-red-300 bg-red-50 p-3 text-sm text-red-800">
          {risposta?.errore}
        </p>
      )}

      {stato === 'fatto' && risposta && !risposta.trovato && (
        <p className="mt-6 rounded border border-yellow-300 bg-yellow-50 p-3 text-sm">
          COL XR non ha una corrispondenza esatta per «{risposta.cercato}». Controlla l&apos;ortografia.
        </p>
      )}

      {storia.length > 0 && (
        <button type="button" onClick={indietro} className="mt-4 rounded border border-gray-400 px-3 py-1 text-sm text-gray-700">
          ← Indietro a «{storia[storia.length - 1]}»
        </button>
      )}

      {stato === 'fatto' && risposta?.trovato && risposta.taxa?.length > 1 && (
        <p className="mt-6 rounded border border-blue-200 bg-blue-50 p-3 text-sm">
          Per «{risposta.cercato}» COL XR conosce {risposta.taxa.length} taxa diversi: ecco le schede di tutti.
        </p>
      )}

      {stato === 'fatto' &&
        risposta?.trovato &&
        (risposta.taxa || []).map((t, i) => (
          <Scheda key={t.colKey} t={t} apertaSubito={i < SCHEDE_SUBITO || t.caratteriPronti > 0} onApri={apri} />
        ))}
    </main>
  );
}
