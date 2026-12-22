'use client';
// K4Garden 4.0 - "Compara": due taxa fianco a fianco. Solo dati delle schede (caratteri verificati, con fonte e disegno): nessun testo scritto dall'AI.
// I caratteri della stessa cosa (stesso organo e stessa caratteristica, per esempio "foglia: peli stellati") stanno sulla stessa riga; i mancanti restano "non documentato".
import { nomeConRango } from '../lib/etichettaFigli';
import { useEffect, useRef, useState } from 'react';
import { useLingua, tt } from '../lib/i18n';
import { useTraduzioni } from '../lib/useTraduzioni';

const ORGANI_CHIAVI = {
  plant: 'Pianta', stem: 'Fusto', leaf: 'Foglia', leaflet: 'Fogliolina', stipule: 'Stipola', petiole: 'Picciolo', sheath: 'Guaina', ligule: 'Ligula',
  frond: 'Fronda', pinna: 'Pinna', rachis: 'Rachide', flower: 'Fiore', inflorescence: 'Infiorescenza', spikelet: 'Spighetta', floret: 'Fiorellino',
  bract: 'Brattea', involucre: 'Involucro', epicalyx: 'Calicetto', calyx: 'Calice', sepal: 'Sepalo', corolla: 'Corolla', petal: 'Petalo', spur: 'Sperone',
  stamen: 'Stame', anther: 'Antera', carpel: 'Carpello', ovary: 'Ovario', style: 'Stilo', stigma: 'Stimma', receptacle: 'Ricettacolo', pedicel: 'Pedicello',
  peduncle: 'Peduncolo', lemma: 'Lemma', palea: 'Palea', glume: 'Gluma', awn: 'Resta', fruit: 'Frutto', seed: 'Seme', cone: 'Cono', root: 'Radice',
  bulb: 'Bulbo', tuber: 'Tubero', rhizome: 'Rizoma', hair: 'Peli', bud: 'Gemma', scale: 'Squama', bark: 'Corteccia', spine: 'Spina', gland: 'Ghiandola',
};
const ORDINE = Object.keys(ORGANI_CHIAVI);

const MASSIMO_SINONIMI_COMPARA = 25; // la scheda aperta li cerca tutti; qui, con la persona che aspetta, i primi (il resto lo completa la scheda quando la apri)

// Carica i caratteri a stadi e li CONSEGNA man mano (consegna({ caratteri, nota, finito })): la persona vede subito quello che c'è, il resto arriva dopo.
async function caricaCaratteri(t, avanza = () => {}, consegna = () => {}) {
  const colKey = t.colKey;
  const col = encodeURIComponent(colKey);
  const nome = t.nomeLatino || t.nome || '';
  let caratteri = [];
  const dai = (nota = null, finito = false) => consegna({ caratteri, nota, finito });
  const passo = async (url, messaggio) => {
    avanza(messaggio);
    try {
      const r = await fetch(url);
      const d = await r.json();
      return d.nuoviApprovati || 0;
    } catch (e) {
      return 0; // una fonte che non risponde non blocca il confronto
    }
  };
  const preparaCaratteri = async () => {
    avanza(tt('cf_prep', { nome }));
    const r = await fetch('/api/caratteri?col=' + col + '&rifai=1');
    const d = await r.json();
    if (r.ok && (d.caratteri || []).length) {
      caratteri = d.caratteri;
      dai();
    }
    return r.status;
  };
  try {
    const r = await fetch('/api/caratteri?col=' + col);
    const d = await r.json();
    if (r.ok && (d.caratteri || []).length) {
      caratteri = d.caratteri;
      dai(); // quelli della scheda, subito
    } else {
      // la specie non ha ancora la scheda: la ricerca parte adesso, e i caratteri si mostrano appena ci sono (senza aspettare tutte le fonti)
      await passo('/api/fonti?col=' + col, tt('cf_fonti', { nome }));
      await preparaCaratteri();
      let nuovi = 0;
      for (const fonte of ['tela', 'bhl']) nuovi += await passo('/api/fonti?col=' + col + '&fonte=' + fonte, tt('cf_altre', { nome, fonte }));
      const sinonimi = (t.sinonimi || []).filter((x) => x.cercabile).map((x) => x.nome).slice(0, MASSIMO_SINONIMI_COMPARA);
      for (let k = 0; k < sinonimi.length; k++) {
        nuovi += await passo('/api/fonti?col=' + col + '&sinonimo=' + encodeURIComponent(sinonimi[k]), tt('cf_sin', { nome, i: k + 1, n: sinonimi.length }));
      }
      if (nuovi > 0 || !caratteri.length) await preparaCaratteri();
    }
    // tutti gli altri caratteri che i testi salvati permettono (la scheda ne mostra 8): la prima volta ci vuole qualche secondo, poi sono salvati
    if (caratteri.length) {
      avanza(tt('cf_tutti', { nome }));
      try {
        const rt = await fetch('/api/caratteri?col=' + col + '&tutti=1');
        const dt = await rt.json();
        if (rt.ok && (dt.caratteri || []).length >= caratteri.length) caratteri = dt.caratteri;
      } catch (e) {
        // se non risponde, restano quelli della scheda
      }
    }
    avanza('');
    dai(caratteri.length ? null : tt('cf_nessuna_desc'), true);
  } catch (e) {
    avanza('');
    dai(tt('ca_err'), true);
  }
}

const pulisci = (x) => String(x || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

const ASPETTI = { colour: 1, size: 1, hairs: 1, margin: 1, count: 1, shape: 1 }; // i nomi stanno nel dizionario (asp_...)

// L'ASPETTO di un carattere (colore, dimensioni, peli, margine, numero, forma...): due specie si confrontano sullo stesso organo e lo stesso aspetto
// ANCHE se i valori sono diversi (foglia ovata vs foglia ellittica = stessa riga: è proprio quello che si vuole confrontare).
function aspetto(c) {
  const feat = c.chiave ? String(c.chiave).split(' + ')[0].split('--').slice(-1)[0] || '' : ''; // l'ultima parte della chiave (anche se la chiave è generica: organo--caratteristica)
  const t = (feat + ' ' + String(c.caratteristica || '')).toLowerCase();
  if (/colou?r|yellow|white|red|pink|purple|blue|orange|violet|lila/.test(t)) return 'colour';
  if (/length|width|diameter|size|height|\btall\b|\blong\b|\bwide\b|\bmm\b|\bcm\b|\bdm\b/.test(t)) return 'size';
  if (/hair|pubes|glabr|tomen|stellat|villo|wool|cilia|hirsut|scab|gland|indument|smooth/.test(t)) return 'hairs';
  if (/teeth|tooth|margin|serrat|dentat|crenat|entire|lobe|segment/.test(t)) return 'margin';
  if (/leaflet|count|number/.test(t)) return 'count';
  if (/shape|form|ovate|elliptic|lanceol|linear|oblong|orbicul|cordate|obovate|spathul|filiform|globose|ovoid|cylindric|conduplic|involute|folded|flat/.test(t)) return 'shape';
  return pulisci(c.caratteristica) || 'altro';
}

// l'organo della riga: dalla chiave del disegno se c'è, altrimenti quello del carattere (fogliolina e peli contano come foglia)
// organi che hanno un nome loro e non si confrontano mai con l'organo a cui il disegno li assomiglia (picciolo != fusto, stipola != brattea)
const ORGANI_PROPRI = new Set(['petiole', 'rachis', 'pedicel', 'peduncle', 'inflorescence', 'stipule', 'sheath', 'ligule', 'pinna', 'frond']);

function organoRiga(c) {
  const proprio = String(c.organo || '').toLowerCase();
  if (ORGANI_PROPRI.has(proprio)) return proprio;
  const dalDisegno = c.chiave ? String(c.chiave).split(' + ')[0].split('--').slice(-2)[0] : null;
  const o = String(dalDisegno || c.organo || '').toLowerCase();
  return o === 'leaflet' || o === 'hair' ? 'leaf' : o;
}

function chiaveRiga(c) {
  return organoRiga(c) + '--' + aspetto(c);
}

const numeri = (x) => (String(x || '').match(/\d+(?:[.,]\d+)?/g) || []).join('-');
const firma = (c) => (c.chiave ? String(c.chiave).toLowerCase() : pulisci(c.dettaglio)) + '#' + numeri(c.dettaglio);
function sonoUguali(r) {
  const fa = new Set(r.a.map(firma));
  const fb = new Set(r.b.map(firma));
  return fa.size === fb.size && [...fa].every((x) => fb.has(x));
}

function costruisciRighe(listaA, listaB) {
  const righe = new Map();
  const aggiungi = (lista, lato) => {
    for (const c of lista) {
      const k = chiaveRiga(c);
      if (!righe.has(k)) righe.set(k, { k, organo: organoRiga(c), aspetto: aspetto(c), a: [], b: [] });
      righe.get(k)[lato].push(c);
    }
  };
  aggiungi(listaA, 'a');
  aggiungi(listaB, 'b');
  const tutte = [...righe.values()];
  const posizione = (r) => {
    const i = ORDINE.indexOf(r.organo);
    return i < 0 ? 999 : i;
  };
  // prima le righe che hanno qualcosa in tutte e due (il vero confronto), poi le altre; dentro, per organo
  return tutte.sort((x, y) => (y.a.length > 0 && y.b.length > 0) - (x.a.length > 0 && x.b.length > 0) || posizione(x) - posizione(y));
}

function Cella({ lista }) {
  const { tr } = useLingua();
  const dett = useTraduzioni(lista);
  if (!lista.length) return <p className="text-xs italic text-gray-400">{tr('cf_non_doc')}</p>;
  return (
    <div className="space-y-2">
      {lista.map((c, i) => (
        <div key={i} className="min-w-0">
          {c.svg ? (
            <div className="mb-1 flex gap-1">
              <div className="h-16 w-16 overflow-hidden rounded border border-gray-200 bg-white [&>svg]:h-full [&>svg]:w-full" dangerouslySetInnerHTML={{ __html: c.svg }} />
              {c.svg2 && <div className="h-16 w-16 overflow-hidden rounded border border-gray-200 bg-white [&>svg]:h-full [&>svg]:w-full" dangerouslySetInnerHTML={{ __html: c.svg2 }} />}
            </div>
          ) : null}
          <div className="min-w-0 break-words text-xs">
            <p>{dett(c)}</p>
            <p className="mt-0.5 text-[10px] text-gray-500">
              «{c.citazione}» —{' '}
              {/^https?:\/\//.test(String(c.fonti_testi?.url || '')) ? (
                <a href={c.fonti_testi.url} target="_blank" rel="noopener noreferrer" className="text-blue-700 underline hover:text-blue-900">
                  {c.fonte}
                </a>
              ) : (
                c.fonte
              )}
            </p>
          </div>
        </div>
      ))}
    </div>
  );
}

function Testata({ t }) {
  const { tr } = useLingua();
  const m = String(t.nomeLatino || '').match(/^(\S+ \S+) (subsp\.|var\.|f\.) (\S+)$/);
  return (
    <div className="min-w-0">
      <p className="text-sm">
        {m && t.autoreDellaSpecie ? (
          <>
            <span className="italic font-semibold">{m[1]}</span> <span className="text-gray-600">{t.autore}</span> {m[2]} <span className="italic font-semibold">{m[3]}</span>
          </>
        ) : (
          <>
            <span className="italic font-semibold">{t.nomeLatino || t.nome}</span> <span className="text-gray-600">{t.autore}</span>
          </>
        )}
      </p>
      <p className="text-[11px] text-gray-500">
        {t.rango?.toLowerCase()} · {t.famiglia}
      </p>
      {(t.sinonimi || []).length > 0 && (
        <p className="mt-1 text-[11px] text-gray-600">
          <strong>{tr('cf_sinonimi')}</strong> {t.sinonimi.slice(0, 8).map((s) => nomeConRango(s.nome, s.rango)).join('; ')}
          {t.sinonimi.length > 8 ? ' …' : ''}
        </p>
      )}
    </div>
  );
}

export default function Confronto({ a, b, onChiudi }) {
  const { tr } = useLingua();
  const organoNome = (o) => { const k = 'o_' + o; const v = tr(k); return v === k ? o : v; };
  const vuoto = { caratteri: [], nota: null, finito: false };
  const [lati, setLati] = useState({ a: vuoto, b: vuoto });
  const [avanzamento, setAvanzamento] = useState({ a: '', b: '' });

  useEffect(() => {
    let attuale = true;
    setLati({ a: vuoto, b: vuoto });
    setAvanzamento({ a: '', b: '' });
    caricaCaratteri(a, (m) => attuale && setAvanzamento((p) => ({ ...p, a: m })), (x) => attuale && setLati((p) => ({ ...p, a: x })));
    caricaCaratteri(b, (m) => attuale && setAvanzamento((p) => ({ ...p, b: m })), (x) => attuale && setLati((p) => ({ ...p, b: x })));
    return () => {
      attuale = false;
    };
  }, [a.colKey, b.colKey]);

  // si mostra SOLO quello che si può confrontare (stesso organo e stesso aspetto in tutte e due); il resto sta in una sezione chiusa
  const tutteRighe = costruisciRighe(lati.a.caratteri, lati.b.caratteri);
  const comuni = tutteRighe.filter((r) => r.a.length && r.b.length);
  const righe = comuni.filter((r) => !sonoUguali(r));
  const uguali = comuni.length - righe.length;
  const soloUna = tutteRighe.length - comuni.length;
  const insieme = righe.length;
  const frase = (k, it, v) => { const x = tr(k, v); return x === k ? it : x; };
  const finito = lati.a.finito && lati.b.finito;

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-white">
      <div className="mx-auto max-w-3xl p-4">
        <div className="flex items-center justify-between">
          <button type="button" onClick={onChiudi} className="rounded border border-gray-400 px-3 py-1 text-sm text-gray-700">
            {tr('indietro')}
          </button>
          <h2 className="text-sm font-semibold text-green-800">{tr('compara_due')}</h2>
        </div>

        <div className="sticky top-0 z-10 mt-4 grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-2 border-b border-gray-300 bg-white pb-2 pt-2">
          <div className="min-w-0 border-t-4 border-green-700 pt-1"><Testata t={a} /></div>
          <div className="min-w-0 border-t-4 border-blue-700 pt-1"><Testata t={b} /></div>
        </div>

        {!finito && (
          <div className="mt-3 rounded border border-blue-200 bg-blue-50 p-2 text-xs text-blue-900">
            <p>{tr('cf_cerco')}</p>
            {avanzamento.a && <p className="mt-1">{tr('cf_prima')}: {avanzamento.a}</p>}
            {avanzamento.b && <p className="mt-1">{tr('cf_seconda')}: {avanzamento.b}</p>}
          </div>
        )}

        <div className="mt-3 space-y-2">
          {(lati.a.nota || lati.b.nota) && (
            <p className="rounded border border-amber-300 bg-amber-50 p-2 text-xs text-amber-900">
              {lati.a.nota && <span>{tr('cf_prima')}: {lati.a.nota} </span>}
              {lati.b.nota && <span>{tr('cf_seconda')}: {lati.b.nota}</span>}
            </p>
          )}
                   {insieme > 0 && (
            <p className="text-xs text-gray-600">
              {insieme === 1 ? frase('cf_div1', 'Un aspetto in cui le due schede dicono cose diverse.') : frase('cf_divn', insieme + ' aspetti in cui le due schede dicono cose diverse.', { n: insieme })}
              {uguali > 0 ? ' ' + (uguali === 1 ? frase('cf_ug1', 'Un altro aspetto è uguale nelle due schede e non lo mostro.') : frase('cf_ugn', uguali + ' altri aspetti sono uguali nelle due schede e non li mostro.', { n: uguali })) : ''}
            </p>
          )}
          {righe.map((r) => (
            <div key={r.k} className="rounded border border-green-700 bg-green-50 p-2">
              <p className="mb-1 text-[10px] uppercase tracking-wide text-gray-500">
                {organoNome(r.organo)}
                {ASPETTI[r.aspetto] ? ' · ' + tr('asp_' + r.aspetto) : ''}
              </p>
              <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-2">
                <div className="min-w-0 rounded border-t-4 border-green-700 bg-white p-2"><Cella lista={r.a} /></div>
                <div className="min-w-0 rounded border-t-4 border-blue-700 bg-white p-2"><Cella lista={r.b} /></div>
              </div>
            </div>
          ))}
                    {finito && insieme === 0 && <p className="text-sm italic text-gray-500">{uguali > 0 ? frase('cf_nessuna_diff', 'Negli aspetti che le due schede hanno in comune non trovo differenze.') : tr('cf_nessun_comune')}</p>}
          {finito && soloUna > 0 && (
            <p className="pt-1 text-[10px] text-gray-500">
              {soloUna === 1 ? tr('cf_solo1') : tr('cf_solon', { n: soloUna })}
            </p>
          )}
          <p className="pt-2 text-[10px] text-gray-500">{tr('cf_nota_ai')}</p>
        </div>
      </div>
    </div>
  );
}

// Una barra di ricerca a tendina per scegliere una specie (nome e AUTORE, con subsp. e var.: due omonimi con autori diversi si distinguono)
function BarraSpecie({ etichetta, valore, onScelta }) {
  const { tr } = useLingua();
  const [testo, setTesto] = useState(valore ? valore.nome + (valore.autore ? ' ' + valore.autore : '') : '');
  const [lista, setLista] = useState([]);
  const [aperta, setAperta] = useState(false);
  const appenaScelta = useRef(false);

  useEffect(() => {
    if (appenaScelta.current) {
      appenaScelta.current = false;
      return;
    }
    const q = testo.trim();
    if (q.length < 3) {
      setLista([]);
      setAperta(false);
      return;
    }
    let attuale = true;
    const timer = setTimeout(async () => {
      try {
        const r = await fetch('/api/suggerisci?autori=1&q=' + encodeURIComponent(q));
        const l = await r.json();
        if (!attuale) return;
        setLista(Array.isArray(l) ? l : []);
        setAperta(Array.isArray(l) && l.length > 0);
      } catch (e) {
        if (attuale) setLista([]);
      }
    }, 250);
    return () => {
      attuale = false;
      clearTimeout(timer);
    };
  }, [testo]);

  return (
    <div className="relative">
      <label className="block pl-1 text-xs font-medium text-gray-700">{etichetta}</label>
      <input
        value={testo}
        autoComplete="off"
        onChange={(e) => {
          setTesto(e.target.value);
          onScelta(null);
        }}
        onFocus={() => lista.length > 0 && setAperta(true)}
        placeholder={tr('cf_ph')}
        className="mt-1 w-full rounded border border-gray-300 px-3 py-2 text-sm"
      />
      {valore && <p className="mt-1 pl-1 text-[11px] text-green-800">{tr('cf_scelta', { nome: valore.nome + ' ' + valore.autore })}</p>}
      {aperta && lista.length > 0 && (
        <ul className="absolute z-50 mt-1 max-h-64 w-full overflow-y-auto rounded border border-green-700 bg-white shadow">
          {lista.map((x) => (
            <li key={x.nome + '|' + x.autore}>
              <button
                type="button"
                onClick={() => {
                  appenaScelta.current = true;
                  setTesto(x.nome + (x.autore ? ' ' + x.autore : ''));
                  setAperta(false);
                  onScelta({ nome: x.nome, autore: x.autore || '' });
                }}
                className="flex w-full flex-col px-3 py-2 text-left text-sm hover:bg-green-50"
              >
                <span><span className="italic font-semibold">{x.nome}</span> <span className="text-gray-600">{x.autore}</span></span>
                <span className="text-[11px] text-gray-500">
                  {x.famiglia}
                  {x.stato && x.stato !== 'ACCEPTED' ? ' · ' + x.stato.toLowerCase().replace(/_/g, ' ') : ''}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// La pagina "Compara due specie" con le due barre: poi risolve i due nomi nel taxon accettato (decide COL XR) e apre il confronto.
export function ScegliDue({ onConfronta, onChiudi }) {
  const { tr } = useLingua();
  const [a, setA] = useState(null);
  const [b, setB] = useState(null);
  const [stato, setStato] = useState('');

  // il nome si cerca CON l'autore; tra le schede restituite si prende quella del nome scelto (non la prima della lista)
  async function risolvi(scelta) {
    const r = await fetch('/api/cerca?esatto=1&q=' + encodeURIComponent(scelta.nome + (scelta.autore ? ' ' + scelta.autore : '')));
    const d = await r.json();
    return d.trovato ? (d.taxa || []).find((t) => t.principale) || d.taxa[0] : null;
  }

  async function confronta() {
    setStato(tr('cf_cerco_due'));
    try {
      const [x, y] = await Promise.all([risolvi(a), risolvi(b)]);
      if (!x || !y) {
        setStato(tr('cf_non_trovato', { nome: !x ? a.nome : b.nome }));
        return;
      }
      setStato('');
      onConfronta(x, y);
    } catch (e) {
      setStato(tr('err_server'));
    }
  }

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-white">
      <div className="mx-auto max-w-3xl p-4">
        <div className="flex items-center justify-between">
          <button type="button" onClick={onChiudi} className="rounded border border-gray-400 px-3 py-1 text-sm text-gray-700">
            {tr('indietro')}
          </button>
          <h2 className="text-sm font-semibold text-green-800">{tr('compara_due')}</h2>
        </div>
        <p className="mt-3 text-xs text-gray-600">{tr('cf_scegli_due')}</p>
        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <BarraSpecie etichetta={tr('cf_prima')} valore={a} onScelta={setA} />
          <BarraSpecie etichetta={tr('cf_seconda')} valore={b} onScelta={setB} />
        </div>
        <button
          type="button"
          disabled={!a || !b}
          onClick={confronta}
          className="mt-4 rounded bg-green-800 px-5 py-2 text-sm font-semibold text-white disabled:opacity-40"
        >
          {tr('confronta')}
        </button>
        {stato && <p className="mt-3 text-xs text-gray-600">{stato}</p>}
      </div>
    </div>
  );
}
