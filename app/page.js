'use client';

import { contaFigli, chiaveFigli } from '../lib/etichettaFigli';
import { useEffect, useState } from 'react';
import Confronto, { ScegliDue } from '../components/Confronto';
import Scheda, { SCHEDE_SUBITO } from '../components/Scheda';
import Elenco from '../components/Elenco';
import PulsantiHome from '../components/PulsantiHome';
import { useLingua } from '../lib/i18n';

// Gli usi con auct. che hanno gia' una scheda in questa pagina non si ripetono nel riquadro in fondo
function auctFuori(risposta) {
  const visti = new Set((risposta?.taxa || []).map((x) => String(x.nome).toLowerCase()));
  return (risposta?.infoNome?.auct || []).filter((x) => !visti.has(String(x.binomio).toLowerCase()));
}

export default function Home() {
  const { tr, tj } = useLingua();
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
      setAvvisoCompara(tr('stessa_specie', { codice: t.colKey }));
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
      setRisposta({ errore: tr('err_server') });
      setStato('errore');
    }
  }

  return (
    <div style={{ backgroundImage: "linear-gradient(to bottom, rgba(255,255,255,0.3) 0, rgba(255,255,255,0.3) 300px, #ffffff 640px), url('/sfondo-paradisea.svg')", backgroundRepeat: 'no-repeat', backgroundSize: '100% 640px, auto 640px', backgroundPosition: 'top, center top', minHeight: '100vh' }}>
    <main className="mx-auto max-w-2xl p-6">
      <h1 className="text-3xl font-semibold">K4Garden 4.0</h1>
      <PulsantiHome />
      <p className="mt-1 text-sm text-gray-600">{tr('h_sub')}</p>

      <form onSubmit={inviaForm} className="mt-6 flex gap-2">
        <input
          value={nome}
          autoComplete="off"
          onFocus={() => suggerimenti.length > 0 && setTendina(true)}
          onChange={(e) => setNome(e.target.value)}
          className="flex-1 rounded border border-gray-300 px-3 py-2"
        />
        <button className="rounded bg-green-800 px-4 py-2 text-white" disabled={stato === 'cerco'}>
          {stato === 'cerco' ? tr('cerco') : tr('cerca')}
        </button>
      </form>

      <button
        type="button"
        onClick={() => setSceltaDue(true)}
        className="mt-3 w-full rounded border border-gray-400 px-4 py-2 text-sm font-semibold text-gray-700 hover:border-amber-500"
      >
        {tr('compara_due')}
      </button>
      {selezione && (
        <p className="fixed inset-x-3 bottom-3 z-40 mx-auto max-w-xl rounded border border-amber-400 bg-amber-50 p-3 text-xs text-amber-900 shadow-lg">
          {tj('scelta_msg', { nome: <span className="italic">{selezione.nomeLatino || selezione.nome}</span> })}{' '}
          {avvisoCompara && <strong>{avvisoCompara} </strong>}
          <button type="button" onClick={() => { setSelezione(null); setAvvisoCompara(''); }} className="underline">
            {tr('annulla')}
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
          {tr('no_corr', { x: risposta.cercato })}
        </p>
      )}

      {vista && (
        <div>
          <button type="button" onClick={indietro} className="mt-4 rounded border border-gray-400 px-3 py-1 text-sm text-gray-700">
            {tr('indietro')}
          </button>
          <button type="button" onClick={() => setSceltaDue(true)} className="mt-4 ml-2 rounded border border-gray-400 px-3 py-1 text-sm text-gray-700">
            {tr('compara_due')}
          </button>
          <h2 className="mt-4 text-lg">
            {(vista.genere === 'tutte' ? tr('t_tutte') : vista.genere === 'elevate' ? tr('t_elevate') : vista.genere === 'auct' ? tr('t_auct') : tr('t_figli')) + ' · '}
            <span className="italic">{vista.padre.nomeLatino || vista.padre.nome}</span>
          </h2>
          {vista.genere === 'elevate' && (vista.padre.figli || []).length > 0 && (
            <button
              type="button"
              onClick={() => apriElenco(vista.padre, 'figli')}
              className="mt-3 rounded bg-green-800 px-3 py-1.5 text-sm text-white hover:bg-green-700"
            >
              {(() => { const c = contaFigli(vista.padre.figli); return tj(chiaveFigli('btn_figli_di', c), { nome: <span className="italic">{vista.padre.nomeLatino || vista.padre.nome}</span>, n: vista.padre.figli.length, s: c.s, v: c.v }); })()}
            </button>
          )}
          <Elenco key={vista.genere + vista.padre.colKey} genere={vista.genere} padre={vista.padre} onElenco={apriElenco} onCompara={comparaScheda} selezione={selezione} />
        </div>
      )}

      {!vista && stato === 'fatto' && risposta?.viaDryades && (
        <p className="mt-6 rounded border border-amber-300 bg-amber-50 p-3 text-sm">
          {tj('via_dryades', { usato: risposta.viaDryades.usato, acc: <span className="italic">{risposta.viaDryades.accettato}</span> })}
        </p>
      )}

      {!vista && stato === 'fatto' && risposta?.trovato && risposta.taxa?.length > 1 && (
        <p className="mt-6 rounded border border-blue-200 bg-blue-50 p-3 text-sm">
          {tr('piu_taxa', { x: risposta.cercato, n: risposta.taxa.length })}
        </p>
      )}

      {!vista &&
        stato === 'fatto' &&
        risposta?.trovato &&
        (risposta.taxa || []).map((t, i) => (
          <Scheda key={t.colKey} visti={new Set((risposta.taxa || []).map((x) => String(x.nome).toLowerCase()))} t={t} apertaSubito={i < SCHEDE_SUBITO || t.caratteriPronti > 0} onElenco={apriElenco} onCompara={comparaScheda} selezionata={selezione?.colKey === t.colKey} />
        ))}

      {!vista && stato === 'fatto' && risposta?.infoNome && (auctFuori(risposta).length > 0 || (risposta.infoNome.pareri || []).length > 0 || (risposta.infoNome.nonAssegnati || []).length > 0 || (risposta.infoNome.auctIrrisolti || []).length > 0) && (
        <section className="mt-8 rounded border border-gray-300 bg-gray-50 p-4 text-sm text-gray-700">
          {auctFuori(risposta).length > 0 && (
            <div>
              <h3 className="font-semibold">
                {tj('auct_titolo', { nome: <span className="italic">{risposta.infoNome.nome}</span> })}
              </h3>
              <ul className="mt-1 list-disc pl-5">
                {auctFuori(risposta).map((x) => (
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
            <div className={auctFuori(risposta).length > 0 ? 'mt-4' : ''}>
              <h3 className="font-semibold">{tr('pareri_titolo')}</h3>
              <ul className="mt-1 list-disc pl-5">
                {risposta.infoNome.pareri.map((p) => (
                  <li key={p.fonte + p.nome}>
                    {tj('parere', { fonte: p.fonte, nome: <span className="italic">{p.nome}</span>, acc: <span className="italic">{p.accettato}</span> })}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {(risposta.infoNome.nonAssegnati.length > 0 || risposta.infoNome.auctIrrisolti.length > 0) && (
            <div className={auctFuori(risposta).length > 0 ? 'mt-4' : ''}>
              <h3 className="font-semibold">{tr('irrisolti_titolo')}</h3>
              <ul className="mt-1 list-disc pl-5">
                {risposta.infoNome.nonAssegnati.map((x) => (
                  <li key={x.nome + x.autore + x.stato}>
                    <span className="italic">{x.nome}</span> {x.autore} — {x.fonte}
                    {x.pubblicazione ? ': ' + x.pubblicazione : ''}
                    <span className="block text-xs text-gray-500">{tr('mo_' + (['DOUBTFUL', 'MISAPPLIED', 'PROPARTE_SYNONYM', 'SYNONYM'].includes(x.stato) ? x.stato : 'default'))}</span>
                  </li>
                ))}
                {risposta.infoNome.auctIrrisolti.map((x) => (
                  <li key={x.nome + x.sensu}>{tr('mo_auct', { nome: x.nome, sensu: x.sensu, fonti: (x.fonti || []).slice(0, 4).join('; ') })}</li>
                ))}
              </ul>
            </div>
          )}
          <p className="mt-3 text-xs text-gray-500">{tr('nota_check')}</p>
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
    </div>
  );
}
