'use client';
// K4Garden 4.0 - "Compara": due taxa fianco a fianco. Solo dati delle schede (caratteri verificati, con fonte e disegno): nessun testo scritto dall'AI.
// I caratteri della stessa cosa (stesso organo e stessa caratteristica, per esempio "foglia: peli stellati") stanno sulla stessa riga; i mancanti restano "non documentato".
import { useEffect, useRef, useState } from 'react';

const ORGANI = {
  plant: 'Pianta', stem: 'Fusto', leaf: 'Foglia', leaflet: 'Fogliolina', stipule: 'Stipola', petiole: 'Picciolo', sheath: 'Guaina', ligule: 'Ligula',
  frond: 'Fronda', pinna: 'Pinna', rachis: 'Rachide', flower: 'Fiore', inflorescence: 'Infiorescenza', spikelet: 'Spighetta', floret: 'Fiorellino',
  bract: 'Brattea', involucre: 'Involucro', epicalyx: 'Calicetto', calyx: 'Calice', sepal: 'Sepalo', corolla: 'Corolla', petal: 'Petalo', spur: 'Sperone',
  stamen: 'Stame', anther: 'Antera', carpel: 'Carpello', ovary: 'Ovario', style: 'Stilo', stigma: 'Stimma', receptacle: 'Ricettacolo', pedicel: 'Pedicello',
  peduncle: 'Peduncolo', lemma: 'Lemma', palea: 'Palea', glume: 'Gluma', awn: 'Resta', fruit: 'Frutto', seed: 'Seme', cone: 'Cono', root: 'Radice',
  bulb: 'Bulbo', tuber: 'Tubero', rhizome: 'Rizoma', hair: 'Peli', bud: 'Gemma', scale: 'Squama', bark: 'Corteccia', spine: 'Spina', gland: 'Ghiandola',
};
const ORDINE = Object.keys(ORGANI);

const MASSIMO_SINONIMI_COMPARA = 25; // la scheda aperta li cerca tutti; qui, con la persona che aspetta, i primi (il resto lo completa la scheda quando la apri)

// Se la specie non ha ancora testi (o non ha caratteri) la ricerca parte da qui, come quando si apre la scheda: fonti, Tela, BHL, sinonimi.
async function raccogliFonti(t, avanza) {
  const col = encodeURIComponent(t.colKey);
  const nome = t.nomeLatino || t.nome || '';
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
  let nuovi = await passo('/api/fonti?col=' + col, 'Cerco le fonti di ' + nome + '…');
  for (const fonte of ['tela', 'bhl']) nuovi += await passo('/api/fonti?col=' + col + '&fonte=' + fonte, 'Cerco altre fonti di ' + nome + ' (' + fonte + ')…');
  const sinonimi = (t.sinonimi || []).filter((x) => x.cercabile).map((x) => x.nome).slice(0, MASSIMO_SINONIMI_COMPARA);
  for (let i = 0; i < sinonimi.length; i++) {
    nuovi += await passo('/api/fonti?col=' + col + '&sinonimo=' + encodeURIComponent(sinonimi[i]), 'Cerco ' + nome + ' sotto i sinonimi (' + (i + 1) + '/' + sinonimi.length + ')…');
  }
  return nuovi;
}

async function caricaCaratteri(t, avanza = () => {}) {
  const colKey = t.colKey;
  try {
    let r = await fetch('/api/caratteri?col=' + encodeURIComponent(colKey));
    let d = await r.json();
    // la specie non ha mai avuto la scheda aperta: la ricerca parte adesso, poi si preparano i caratteri
    if (r.status === 409 || (r.ok && !(d.caratteri || []).length)) {
      const nuovi = await raccogliFonti(t, avanza);
      if (nuovi > 0 || r.status === 409) {
        avanza('Preparo i caratteri di ' + (t.nomeLatino || t.nome || '') + '…');
        r = await fetch('/api/caratteri?col=' + encodeURIComponent(colKey) + '&rifai=1');
        d = await r.json();
      }
    }
    if (r.status === 409) return { caratteri: [], nota: 'Non ho ancora trovato fonti con una descrizione.' };
    if (d.errore) return { caratteri: [], nota: d.errore };
    let caratteri = d.caratteri || [];
    // Compara usa TUTTI i caratteri che i testi salvati permettono (la scheda ne mostra 8): la prima volta ci vuole qualche secondo, poi sono salvati
    if (caratteri.length) {
      avanza('Cerco tutti i caratteri di ' + (t.nomeLatino || t.nome || '') + '…');
      try {
        const rt = await fetch('/api/caratteri?col=' + encodeURIComponent(colKey) + '&tutti=1');
        const dt = await rt.json();
        if (rt.ok && (dt.caratteri || []).length >= caratteri.length) caratteri = dt.caratteri;
      } catch (e) {
        // se non risponde, restano quelli della scheda
      }
    }
    return { caratteri, nota: caratteri.length ? null : 'Nessun carattere verificato per ora.' };
  } catch (e) {
    return { caratteri: [], nota: 'Non riesco a leggere i caratteri.' };
  }
}

const pulisci = (x) => String(x || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

const ASPETTI = { colour: 'colore', size: 'dimensioni', hairs: 'peli', margin: 'margine e denti', count: 'numero', shape: 'forma' };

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
function organoRiga(c) {
  const dalDisegno = c.chiave ? String(c.chiave).split(' + ')[0].split('--').slice(-2)[0] : null;
  const o = String(dalDisegno || c.organo || '').toLowerCase();
  return o === 'leaflet' || o === 'hair' ? 'leaf' : o;
}

function chiaveRiga(c) {
  return organoRiga(c) + '--' + aspetto(c);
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
  if (!lista.length) return <p className="text-xs italic text-gray-400">non documentato</p>;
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
            <p>{c.dettaglio}</p>
            <p className="mt-0.5 text-[10px] text-gray-500">«{c.citazione}» — {c.fonte}</p>
          </div>
        </div>
      ))}
    </div>
  );
}

function Testata({ t }) {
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
          <strong>Sinonimi:</strong> {t.sinonimi.slice(0, 8).map((s) => s.nome).join('; ')}
          {t.sinonimi.length > 8 ? ' …' : ''}
        </p>
      )}
    </div>
  );
}

export default function Confronto({ a, b, onChiudi }) {
  const [dati, setDati] = useState(null);
  const [avanzamento, setAvanzamento] = useState({ a: '', b: '' });

  useEffect(() => {
    let attuale = true;
    setDati(null);
    setAvanzamento({ a: '', b: '' });
    (async () => {
      const [x, y] = await Promise.all([
        caricaCaratteri(a, (m) => attuale && setAvanzamento((p) => ({ ...p, a: m }))),
        caricaCaratteri(b, (m) => attuale && setAvanzamento((p) => ({ ...p, b: m }))),
      ]);
      if (attuale) setDati({ x, y });
    })();
    return () => {
      attuale = false;
    };
  }, [a.colKey, b.colKey]);

  const righe = dati ? costruisciRighe(dati.x.caratteri, dati.y.caratteri) : [];
  const insieme = righe.filter((r) => r.a.length && r.b.length).length;

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-white">
      <div className="mx-auto max-w-3xl p-4">
        <div className="flex items-center justify-between">
          <button type="button" onClick={onChiudi} className="rounded border border-gray-400 px-3 py-1 text-sm text-gray-700">
            ← Indietro
          </button>
          <h2 className="text-sm font-semibold text-green-800">Compara due specie</h2>
        </div>

        <div className="sticky top-0 z-10 mt-4 grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-2 border-b border-gray-300 bg-white pb-2 pt-2">
          <div className="min-w-0 border-t-4 border-green-700 pt-1"><Testata t={a} /></div>
          <div className="min-w-0 border-t-4 border-blue-700 pt-1"><Testata t={b} /></div>
        </div>

        {!dati && (
          <div className="mt-4 text-sm text-gray-500">
            <p>Preparo il confronto… (se una specie non ha ancora la scheda pronta la ricerca parte adesso e ci vuole un po')</p>
            {avanzamento.a && <p className="mt-1 text-xs">{avanzamento.a}</p>}
            {avanzamento.b && <p className="mt-1 text-xs">{avanzamento.b}</p>}
          </div>
        )}

        {dati && (
          <div className="mt-3 space-y-2">
            {(dati.x.nota || dati.y.nota) && (
              <p className="rounded border border-amber-300 bg-amber-50 p-2 text-xs text-amber-900">
                {dati.x.nota && <span>Prima specie: {dati.x.nota} </span>}
                {dati.y.nota && <span>Seconda specie: {dati.y.nota}</span>}
              </p>
            )}
            {righe.length > 0 && (
              <p className="text-xs text-gray-600">
                {insieme} {insieme === 1 ? 'aspetto confrontabile' : 'aspetti confrontabili'} (stesso organo e stesso aspetto nelle due specie, anche con valori diversi): sono in alto, in verde.
              </p>
            )}
            {righe.map((r) => (
              <div key={r.k} className={'rounded border p-2 ' + (r.a.length && r.b.length ? 'border-green-700 bg-green-50' : 'border-gray-200 bg-gray-50')}>
                <p className="mb-1 text-[10px] uppercase tracking-wide text-gray-500">
                  {ORGANI[r.organo] || r.organo}
                  {ASPETTI[r.aspetto] ? ' · ' + ASPETTI[r.aspetto] : ''}
                </p>
                <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-2">
                  <div className="min-w-0 rounded border-t-4 border-green-700 bg-white p-2"><Cella lista={r.a} /></div>
                  <div className="min-w-0 rounded border-t-4 border-blue-700 bg-white p-2"><Cella lista={r.b} /></div>
                </div>
              </div>
            ))}
            {righe.length === 0 && <p className="text-sm italic text-gray-500">Nessun carattere documentato per nessuna delle due specie.</p>}
            <p className="pt-2 text-[10px] text-gray-500">Solo dati delle schede, con la loro fonte: nessun testo scritto dall&apos;AI. I caratteri mancanti restano «non documentato».</p>
          </div>
        )}
      </div>
    </div>
  );
}

// Una barra di ricerca a tendina per scegliere una specie (nomi senza autore, con subsp. e var.)
function BarraSpecie({ etichetta, valore, onScelta }) {
  const [testo, setTesto] = useState(valore || '');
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
        const r = await fetch('/api/suggerisci?q=' + encodeURIComponent(q));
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
        placeholder="Scrivi un nome (anche un sinonimo)"
        className="mt-1 w-full rounded border border-gray-300 px-3 py-2 text-sm"
      />
      {valore && <p className="mt-1 pl-1 text-[11px] text-green-800">Scelta: {valore}</p>}
      {aperta && lista.length > 0 && (
        <ul className="absolute z-50 mt-1 max-h-64 w-full overflow-y-auto rounded border border-green-700 bg-white shadow">
          {lista.map((x) => (
            <li key={x.nome}>
              <button
                type="button"
                onClick={() => {
                  appenaScelta.current = true;
                  setTesto(x.nome);
                  setAperta(false);
                  onScelta(x.nome);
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
    </div>
  );
}

// La pagina "Compara due specie" con le due barre: poi risolve i due nomi nel taxon accettato (decide COL XR) e apre il confronto.
export function ScegliDue({ onConfronta, onChiudi }) {
  const [a, setA] = useState(null);
  const [b, setB] = useState(null);
  const [stato, setStato] = useState('');

  async function risolvi(nome) {
    const r = await fetch('/api/cerca?esatto=1&q=' + encodeURIComponent(nome));
    const d = await r.json();
    return d.trovato ? d.taxa[0] : null;
  }

  async function confronta() {
    setStato('Cerco le due specie…');
    try {
      const [x, y] = await Promise.all([risolvi(a), risolvi(b)]);
      if (!x || !y) {
        setStato('COL XR non ha trovato ' + (!x ? '«' + a + '»' : '«' + b + '»') + '.');
        return;
      }
      setStato('');
      onConfronta(x, y);
    } catch (e) {
      setStato('Non riesco a contattare il server.');
    }
  }

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-white">
      <div className="mx-auto max-w-3xl p-4">
        <div className="flex items-center justify-between">
          <button type="button" onClick={onChiudi} className="rounded border border-gray-400 px-3 py-1 text-sm text-gray-700">
            ← Indietro
          </button>
          <h2 className="text-sm font-semibold text-green-800">Compara due specie</h2>
        </div>
        <p className="mt-3 text-xs text-gray-600">Scegli due specie dalla tendina. Se scrivi un sinonimo, si confronta la specie con il nome attuale (decide COL XR).</p>
        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <BarraSpecie etichetta="Prima specie" valore={a} onScelta={setA} />
          <BarraSpecie etichetta="Seconda specie" valore={b} onScelta={setB} />
        </div>
        <button
          type="button"
          disabled={!a || !b}
          onClick={confronta}
          className="mt-4 rounded bg-green-800 px-5 py-2 text-sm font-semibold text-white disabled:opacity-40"
        >
          Confronta
        </button>
        {stato && <p className="mt-3 text-xs text-gray-600">{stato}</p>}
      </div>
    </div>
  );
}
