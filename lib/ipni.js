// K4Garden 4.0 - IPNI: la citazione ORIGINALE del nome (protologo). Se IPNI da' un collegamento a BHL, si legge la pagina (e la successiva)
// e si estrae il passaggio che descrive la specie, come per le altre fonti. Se non c'e' il collegamento, non si fa niente (il lavoro notturno
// scrive nel registro dove cercare a mano). NON salva niente: lo fa chi chiama.
import { API, chiedi, passaggio, nomePerBhl } from './bhl';

const intestazioni = { 'User-Agent': 'K4Garden/4.0' };

async function pagineVicine(pageId, chiave, quante = 2) {
  // l'ordine delle pagine di un volume: dal GetPageMetadata si ricava l'item, poi l'elenco delle pagine
  const p = await chiedi(API + '?op=GetPageMetadata&pageid=' + pageId + '&ocr=f&names=f&format=json&apikey=' + chiave);
  if (p.errore || !p.r.ok) return [String(pageId)];
  try {
    const j = await p.r.json();
    const itemId = j?.Result?.[0]?.ItemID || j?.Result?.ItemID;
    if (!itemId) return [String(pageId)];
    const q = await chiedi(API + '?op=GetItemMetadata&id=' + itemId + '&pages=t&ocr=f&parts=f&format=json&apikey=' + chiave);
    if (q.errore || !q.r.ok) return [String(pageId)];
    const jj = await q.r.json();
    const r = Array.isArray(jj?.Result) ? jj.Result[0] : jj?.Result;
    const ids = (r?.Pages || []).map((x) => String(x.PageID));
    const i = ids.indexOf(String(pageId));
    return i < 0 ? [String(pageId)] : ids.slice(i, i + quante);
  } catch (e) {
    return [String(pageId)];
  }
}

// -> { documenti, log, riuscita }
function normAutore(a) {
  return String(a || '').toLowerCase().replace(/[^a-z]/g, '');
}
// stesso autore se uno contiene l'altro (es. "Adams" / "Adams"; "Janka ex Boiss." / "Boiss.")
function stessoAutore(a, b) {
  const x = normAutore(a), y = normAutore(b);
  if (!x || !y) return true; // autore ignoto: non si puo' escludere
  return x.includes(y) || y.includes(x);
}
// taglia alla voce numerata successiva ("20. P. capitellata ...")
function tagliaVoce(t) {
  const m = t.slice(60).search(/\s\d{1,3}\s?\.\s+[A-Z][A-Za-z]*\.?\s+[A-Za-z]{3,}/);
  return m < 0 ? t : t.slice(0, m + 60).trim();
}

async function cercaIpniUno(nome, rango, autore) {
  const log = [];
  const documenti = [];
  const chiave = process.env.BHL_API_KEY;
  const principale = nomePerBhl(nome, rango);
  // IPNI scrive i nomi infraspecifici con il rango («Achillea ageratifolia subsp. serbica»): si confronta senza rango da tutte e due le parti
  const senzaRango = (t) => String(t || '').toLowerCase().replace(/\s+(subsp|ssp|var|f)\.?\s+/, ' ').replace(/\s+/g, ' ').trim();
  const cercato = senzaRango(principale);
  const indirizzi = ['https://www.ipni.org/api/1/search?perPage=8&q=', 'https://beta.ipni.org/api/1/search?perPage=8&q='];
  // una sola chiamata a IPNI per la frase q; null se non risponde
  const chiama = async (q) => {
    for (const base of indirizzi) {
      try {
        const c = new AbortController();
        const t = setTimeout(() => c.abort(), 15000);
        const r = await fetch(base + encodeURIComponent(q), { headers: { ...intestazioni, Accept: 'application/json' }, signal: c.signal });
        clearTimeout(t);
        if (r.ok) {
          try { return await r.json(); } catch (e) { log.push('IPNI: risposta non leggibile'); return null; }
        }
        log.push('IPNI ' + base.split('/')[2] + ': HTTP ' + r.status);
      } catch (e) {
        log.push('IPNI ' + base.split('/')[2] + ' non raggiungibile: ' + e.message + (e.cause ? ' (' + (e.cause.code || e.cause.message) + ')' : ''));
      }
    }
    return null;
  };
  let j = await chiama(principale);
  if (!j) return { documenti, log, riuscita: false };
  let tutti = (j.results || []).filter((x) => senzaRango(x.name) === cercato);
  // sottospecie/varieta': se la frase con il rango non trova il nome, si riprova senza rango (solo le parole del nome)
  if (!tutti.length && cercato !== principale.toLowerCase()) {
    const j2 = await chiama(cercato);
    if (j2) tutti = (j2.results || []).filter((x) => senzaRango(x.name) === cercato);
  }
  const trovati = tutti.filter((x) => stessoAutore(x.authors, autore));
  if (tutti.length && !trovati.length) log.push('IPNI: ci sono nomi uguali ma di altri autori (' + tutti.map((x) => x.authors).join('; ') + '), scartati: la scheda e\' di «' + autore + '»');
  if (!trovati.length) {
    log.push('IPNI: nessun nome corrispondente a «' + principale + '»');
    return { documenti, log, riuscita: true };
  }
  for (const x of trovati.slice(0, 3)) {
    const cit = [x.publication || x.reference || '?', x.publicationYear ? '(' + x.publicationYear + ')' : '', x.collation || ''].filter(Boolean).join(' ');
    log.push('IPNI: ' + x.name + ' ' + (x.authors || '') + ' — ' + cit + (x.bhlLink ? ' | collegamento BHL presente' : ' | nessun collegamento BHL'));
    if (!x.bhlLink || !chiave) continue;
    // il collegamento e' spesso un "openurl" che BHL risolve nella pagina: si segue e si legge l'id della pagina
    let pageId = null;
    try {
      const c = new AbortController();
      const t = setTimeout(() => c.abort(), 15000);
      const rr = await fetch(x.bhlLink, { headers: intestazioni, redirect: 'follow', signal: c.signal });
      clearTimeout(t);
      const m = String(rr.url || '').match(/\/page\/(\d+)/) || String(x.bhlLink).match(/\/page\/(\d+)/);
      pageId = m ? m[1] : null;
    } catch (e) {
      log.push('collegamento BHL non seguito: ' + e.message);
    }
    if (!pageId) { log.push('collegamento BHL senza pagina riconoscibile'); continue; }
    const ids = await pagineVicine(pageId, chiave, 2);
    const testi = await Promise.all(
      ids.map(async (id) => {
        const p = await chiedi(API + '?op=GetPageMetadata&pageid=' + id + '&ocr=t&names=f&format=json&apikey=' + chiave);
        if (p.errore || !p.r.ok) return '';
        try {
          const jj = await p.r.json();
          return jj?.Result?.[0]?.OcrText || '';
        } catch (e) {
          return '';
        }
      })
    );
    const ocr = testi.join('\n');
    // l'ortografia antica puo' essere diversa ("Pentstemon" per "Penstemon"): si prova anche la variante
    let grezzo = passaggio(ocr, principale, x.authors);
    if (!grezzo && /^penstemon\b/i.test(principale)) grezzo = passaggio(ocr, principale.replace(/^penstemon/i, 'Pentstemon'), x.authors);
    const pezzo = grezzo ? tagliaVoce(grezzo) : null;
    if (!pezzo) { log.push('pagina ' + pageId + ': il nome non ha una descrizione leggibile'); continue; }
    documenti.push({
      docId: 'ipni-' + pageId,
      titolo: 'Protologo secondo IPNI: ' + cit + ', sotto il nome «' + principale + '»',
      autori: x.authors || '',
      anno: x.publicationYear ? String(x.publicationYear) : '',
      url: 'https://www.biodiversitylibrary.org/page/' + pageId,
      lingua: null,
      corpo: pezzo,
      licenza: x.publicationYear && Number(x.publicationYear) > 1929 ? 'opera del ' + x.publicationYear + ' (BHL): possibile diritto d\'autore, si usano solo i fatti' : 'pubblico dominio (BHL)',
    });
  }
  return { documenti, log, riuscita: true };
}

// Nome della scheda e, se IPNI non ha niente di utile, i sinonimi cercabili secondo COL XR (al massimo 6).
// I testi trovati sotto un sinonimo hanno il titolo «[sin. nome] ...» e il log dice quale nome ha dato il risultato.
export async function cercaIpni(nome, rango, autore, sinonimi = []) {
  const primo = await cercaIpniUno(nome, rango, autore);
  if (!primo.riuscita || primo.documenti.length) return primo;
  const log = [...primo.log];
  const documenti = [];
  const visti = new Set([String(nome).toLowerCase()]);
  let tentati = 0;
  for (const sn of sinonimi || []) {
    if (!sn || !sn.cercabile || !sn.nome || visti.has(String(sn.nome).toLowerCase())) continue;
    if (tentati >= 6) break;
    visti.add(String(sn.nome).toLowerCase());
    tentati++;
    let r;
    try {
      r = await cercaIpniUno(sn.nome, sn.rango, sn.autore);
    } catch (e) {
      log.push('IPNI, sinonimo «' + sn.nome + '»: ' + e.message);
      continue;
    }
    for (const l of r.log || []) log.push('[sin. ' + sn.nome + '] ' + l);
    for (const d of r.documenti || []) documenti.push({ ...d, titolo: '[sin. ' + sn.nome + '] ' + (d.titolo || '') });
  }
  return { documenti, log, riuscita: true };
}
