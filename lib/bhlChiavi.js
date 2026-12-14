// K4Garden 4.0 - chiavi dicotomiche di BHL lette "al contrario" (flore antiche e recenti: dei testi recenti si usano solo i fatti).
// Una chiave porta a ogni specie con una serie di coppie di righe: l'ultima riga nomina la specie, quelle prima dicono i suoi caratteri.
// Qui si parte dalla riga che nomina la specie e si risale la catena dei numeri. L'AI SEGUE i numeri (le scansioni sono rovinate),
// ma ogni riga restituita deve esistere IDENTICA nel testo della pagina (controllo fisso): niente parafrasi, niente invenzioni.
// Costa una chiamata a Gemini per pagina-chiave: si usa solo di notte / su richiesta (&fonte=chiavi), con al massimo 3 pagine per taxon.
import { API, chiedi, paginePerNome, nomePerBhl, passaggio } from './bhl';
import { chiediGemini } from './gemini';

const MAX_PAGINE_AI = 4;
const MAX_PAGINE_LETTE = 240;
const MAX_CARATTERI_PAGINA = 9000;
const senzaSpazi = (t) => String(t || '').toLowerCase().replace(/[\s­-]+/g, '');
const norm = (x) => String(x || '').toLowerCase().replace(/\b(subsp|ssp|var|f|forma|subspecies|varietas)\.?\s+/g, '').replace(/\s+/g, ' ').trim();

export const rigaConNome = (t, re) => String(t).split('\n').find((riga) => riga.trim().length >= 40 && re.test(riga));
export function rigaDelNome(ocr, nome) {
  const [g, e] = String(nome).toLowerCase().split(/\s+/).filter((x) => !/^(subsp|ssp|var|f)\.?$/.test(x));
  if (!g || !e) return '';
  return (rigaConNome(ocr, new RegExp('(' + g + '|' + g[0] + '\\.?\\s*)\\s*' + e + '\\b', 'i')) || '').trim().slice(0, 110);
}

// quante volte lo stesso numero apre DUE righe (le coppie di una chiave: «1. ... / 1. ...»); un elenco di specie ha numeri tutti diversi
export function coppieChiave(t) {
  const conta = {};
  for (const m of String(t).matchAll(/(?:^|\n)\s*(\d{1,2})\s?[.)]\s*[A-Za-z(]/g)) conta[m[1]] = (conta[m[1]] || 0) + 1;
  return Object.values(conta).filter((n) => n >= 2).length;
}

// la pagina somiglia a una chiave? (molte righe numerate) e nomina il taxon (anche abbreviato "A. grandiflorum")
export function sembraChiaveCon(ocr, nome) {
  const t = String(ocr || '');
  if (coppieChiave(t) < 2) return false;
  const [g, e] = String(nome).toLowerCase().split(/\s+/).filter((x) => !/^(subsp|ssp|var|f)\.?$/.test(x));
  if (!g || !e) return false;
  // il nome puo' stare in qualunque punto di una riga lunga (nelle chiavi di Linneo e' all'inizio, nelle moderne in fondo), non in un titolo o in una voce d'indice
  const abbr = g[0] + '\\.?\\s*';
  const re = new RegExp('(' + g + '|' + abbr + ')\\s*' + e + '\\b', 'i');
  return !!rigaConNome(t, re);
}

// Controlla le righe restituite dall'AI: ognuna deve stare nel testo (senza contare spazi e a capo), e l'ultima deve nominare il taxon.
// Per sottospecie/varieta' l'ultima riga deve nominare ANCHE l'epiteto infraspecifico (non si sale alla specie).
export function verificaRighe(righe, ocr, nome) {
  const pagina = senzaSpazi(ocr);
  const parti = String(nome).toLowerCase().split(/\s+/).filter((x) => !/^(subsp|ssp|var|f)\.?$/.test(x));
  const epiteto = parti[1];
  const infra = parti[2] || null;
  const buone = [];
  let scartata = '';
  for (const r of Array.isArray(righe) ? righe : []) {
    const testo = String(r?.testo || '').replace(/\s+/g, ' ').trim();
    if (testo.length < 15 || testo.length > 600) continue;
    if (!pagina.includes(senzaSpazi(testo))) {
      scartata = scartata || testo.slice(0, 70);
      continue;
    }
    buone.push({ n: String(r.n || '').slice(0, 6), testo });
  }
  if (buone.length < 1) return { ok: false, motivo: 'nessuna riga verificata nel testo (l\'AI ne ha date ' + (Array.isArray(righe) ? righe.length : 0) + ')' + (scartata ? ' (non trovata: «' + scartata + '»)' : '') };
  const ultima = senzaSpazi(buone[buone.length - 1].testo);
  if (!ultima.includes(senzaSpazi(epiteto))) return { ok: false, motivo: "l'ultima riga non nomina «" + epiteto + '»' };
  if (infra && !ultima.includes(senzaSpazi(infra))) return { ok: false, motivo: "taxon infraspecifico: l'ultima riga non nomina «" + infra + '» (non si usano le righe della specie)' };
  return { ok: true, righe: buone };
}

// vero se il nome cercato e' di rango infraspecifico (tre parole oltre al genere: subsp./var.)
const nomeInfra = (n) => String(n).toLowerCase().split(/\s+/).filter((x) => !/^(subsp|ssp|var|f)\.?$/.test(x)).length >= 3;

function prompt(nome, ocr, infraspecifico) {
  return (
    'Below is the OCR text of one page of an old botanical flora (scan errors are possible). It may contain a dichotomous key.\n' +
    'TARGET TAXON: "' + nome + '".\n' +
    'Task: if a key on this page ends (a couplet lead) at the target taxon, reconstruct the path BACKWARDS: return the lead lines on the path, in order from the first couplet to the line naming the taxon.\n' +
    'Rules:\n' +
    '- Copy each line VERBATIM from the text (same words, same order, same spelling, even if the scan is wrong). Never paraphrase, translate or complete.\n' +
    '- One entry per couplet: ONLY the lead that the path takes, never the alternative lead.\n' +
    '- Follow the couplet numbers: the line naming the taxon points to nothing or to a number; the lead that points TO that number is the previous step.\n' +
    '- If part of the path is on another page (not in this text), return only the lines that are here. Never guess.\n' +
    (infraspecifico
      ? '- The target is a subspecies/variety: return ONLY the part of the key that separates the infraspecific taxa of the same species, ending at the line naming the target. Do NOT include lines that lead to the species itself or lines above the species. If you cannot tell, return trovato=false.\n'
      : '- If the target is only named in a list, an index, or a synonym list (not at the end of a key lead), return trovato=false.\n') +
    '- If the taxon is not at the end of a key lead on this page, return trovato=false.\n' +
    'Return ONLY JSON: {"trovato":true|false,"motivo":"max 12 words, in Italian, why not found (e.g. only a description, key of other genus, path continues on previous page)","righe":[{"n":"couplet number as printed","testo":"verbatim line"}]}\n\n' +
    'TEXT:\n' + ocr.slice(0, MAX_CARATTERI_PAGINA)
  );
}

// Le chiavi scrivono i nomi abbreviati («S. sclarea») e l'indice dei nomi di BHL le trova male. Per questo si parte dalle flore
// (soprattutto quelle regionali) dove la specie e' descritta, e si leggono le pagine che PRECEDONO la descrizione: li c'e' la chiave del genere.
// pagineItem = elenco ordinato degli id pagina del volume; pagineSpecie = id delle pagine dove la specie e' descritta.
export function paginePrecedenti(pagineItem, pagineSpecie, quante = 10) {
  const ids = (pagineItem || []).map((x) => String(x));
  const out = [];
  const visti = new Set();
  for (const sp of (pagineSpecie || []).slice(0, 3)) {
    const i = ids.indexOf(String(sp));
    if (i < 0) continue;
    for (let k = Math.max(0, i - quante); k < i; k++) if (!visti.has(ids[k])) { visti.add(ids[k]); out.push(ids[k]); }
  }
  return out;
}

// -> { documenti, log, riuscita }
export async function cercaChiaviBhl(nome, rango, sinonimi = [], opzioni = {}) {
  // opzioni.senzaAI: non chiama l'AI (solo voci numerate); opzioni.tempoMax: millisecondi di lettura; opzioni.maxPagine: pagine da leggere
  const tempoMax = opzioni.tempoMax || 32000;
  const maxPagine = opzioni.maxPagine || MAX_PAGINE_LETTE;
  const log = [];
  const documenti = [];
  const chiave = process.env.BHL_API_KEY;
  if (!chiave) return { documenti, log: ['manca la variabile BHL_API_KEY'], riuscita: false };
  const inizio = Date.now();
  const principale = nomePerBhl(nome, rango);
  // i sinonimi sono quelli del taxon stesso secondo COL XR (per una sottospecie: i SUOI sinonimi, non quelli della specie).
  // Nei testi antichi una sottospecie compare spesso come specie o con un altro nome: l'ultima riga deve nominare il nome cercato.
  const altri = (sinonimi || []).filter((s) => s && s.cercabile).map((s) => nomePerBhl(s.nome, s.rango)).filter((n) => n && n.includes(' ') && norm(n) !== norm(principale));
  const nomi = [...new Set([principale, ...altri])].slice(0, 4);

  const candidate = [];
  let risposto = false;
  for (const n of nomi) {
    if (Date.now() - inizio > (opzioni.senzaAI ? 10000 : 20000)) break;
    const q = await chiedi(API + '?op=GetNameMetadata&name=' + encodeURIComponent(n) + '&format=json&apikey=' + chiave);
    if (q.errore || !q.r.ok) {
      log.push('nome «' + n + '»: ' + (q.errore || 'HTTP ' + q.r.status));
      continue;
    }
    risposto = true;
    try {
      const pagine = paginePerNome(await q.r.json(), n);
      log.push('«' + n + '»: ' + pagine.length + ' pagine');
      // un nome con migliaia di pagine (es. «Festuca ovina», un sinonimo generico) non dice nulla di preciso: nella ricerca veloce si salta
      if (opzioni.senzaNomiGrandi && pagine.length > 800) { log.push('«' + n + '» ha troppe pagine: salto'); continue; }
      for (const p of pagine) candidate.push({ ...p, nome: n });
    } catch (e) {
      log.push('nome «' + n + '»: risposta non leggibile');
    }
  }
  if (!risposto) return { documenti, log, riuscita: false };

  candidate.sort((a, b) => b.punti - a.punti || a.anno - b.anno);
  // pagine vicine (prima della descrizione) nei volumi di flora: li sta la chiave del genere, anche se il nome e' abbreviato
  const perItem = new Map();
  for (const c of candidate) {
    if (!c.itemId || !c.punti) continue;
    if (!perItem.has(c.itemId) && perItem.size >= 6) continue;
    const e = perItem.get(c.itemId) || { c, pagine: [] };
    e.pagine.push(c.pageId);
    perItem.set(c.itemId, e);
  }
  const vicine = [];
  await Promise.all(
    [...perItem.entries()].map(async ([itemId, e]) => {
      const q = await chiedi(API + '?op=GetItemMetadata&id=' + itemId + '&pages=t&ocr=f&parts=f&format=json&apikey=' + chiave);
      if (q.errore || !q.r.ok) return;
      try {
        const j = await q.r.json();
        const r = Array.isArray(j?.Result) ? j.Result[0] : j?.Result;
        const ordinate = (r?.Pages || []).map((p) => p.PageID);
        for (const id of paginePrecedenti(ordinate, e.pagine, 10)) vicine.push({ ...e.c, pageId: id, pageUrl: 'https://www.biodiversitylibrary.org/page/' + id, vicina: true });
      } catch (err) {}
    })
  );
  if (vicine.length) log.push(vicine.length + ' pagine che precedono le descrizioni nelle flore');
  candidate.unshift(...vicine);

  // si leggono TUTTE le pagine candidate (a gruppi di 12, con un tempo massimo): leggere costa solo tempo, l'AI e' chiamata solo per le pagine che sembrano una chiave
  const viste = new Set();
  const scelte = candidate.filter((c) => (viste.has(c.pageId) ? false : viste.add(c.pageId))).slice(0, maxPagine);
  const lette = [];
  const conteggi = { coppie: 0, nome: 0 };
  const esempi = [];
  const voci = [];
  const vociVuote = [];
  let lettePagine = 0;
  for (let i = 0; i < scelte.length; i += 12) {
    if (Date.now() - inizio > tempoMax) {
      log.push('tempo finito: lette ' + lettePagine + ' pagine su ' + scelte.length);
      break;
    }
    const gruppo = scelte.slice(i, i + 12);
    const esiti = await Promise.all(
      gruppo.map(async (c) => {
        const p = await chiedi(API + '?op=GetPageMetadata&pageid=' + c.pageId + '&ocr=t&names=f&format=json&apikey=' + chiave);
        if (p.errore || !p.r.ok) return null;
        try {
          const ocr = (await p.r.json())?.Result?.[0]?.OcrText || '';
          const coppie = coppieChiave(ocr);
          const riga = rigaDelNome(ocr, c.nome);
          if (coppie >= 2) conteggi.coppie++;
          if (riga) conteggi.nome++;
          if (riga && coppie < 2 && esempi.length < 4) esempi.push('pagina ' + c.pageId + ' (coppie ' + coppie + '): ' + riga);
          // voce numerata con il nome abbreviato («16. P. algida (Adams) foliis...»): e' la descrizione, che l'indice di BHL non trova
          const [gg, ee] = String(c.nome).toLowerCase().split(/\s+/).filter((x) => !/^(subsp|ssp|var|f)\.?$/.test(x));
          if (gg && ee && !c.nome.includes(' subsp') && new RegExp('(^|\\n)\\s*\\d{1,3}\\s?[.)]?\\s*(' + gg + '|' + gg[0] + '\\.)\\s*' + ee + '\\b', 'i').test(ocr)) {
            const testo = passaggio(ocr, c.nome);
            if (testo) voci.push({ c, testo });
            else if (vociVuote.length < 3) vociVuote.push('pagina ' + c.pageId + ': ' + rigaDelNome(ocr, c.nome));
          }
          return sembraChiaveCon(ocr, c.nome) ? { c, ocr } : null;
        } catch (e) {
          return null;
        }
      })
    );
    lettePagine += gruppo.length;
    lette.push(...esiti);
  }
  log.push(lettePagine + ' pagine lette su ' + candidate.length + ': ' + conteggi.coppie + ' con coppie di chiave, ' + conteggi.nome + ' con una riga lunga che nomina il taxon');
  for (const x of esempi) log.push('nome senza chiave, ' + x);
  const pagineChiave = lette.filter(Boolean).sort((x, y) => coppieChiave(y.ocr) - coppieChiave(x.ocr)).slice(0, MAX_PAGINE_AI);
  log.push(lette.filter(Boolean).length + ' sembrano una chiave; all\'AI ne vanno ' + pagineChiave.length);
  for (const x of vociVuote) log.push('voce numerata ma passaggio non estratto, ' + x);
  // descrizioni trovate leggendo le pagine vicine (senza AI)
  const giaVoci = new Set();
  for (const v of voci) {
    if (giaVoci.size >= 3 || giaVoci.has(v.c.pageId)) continue;
    giaVoci.add(v.c.pageId);
    documenti.push({
      docId: 'bhlvoce-' + v.c.pageId,
      titolo: v.c.titolo + ' (' + v.c.anno + ')' + (v.c.volume ? ' vol. ' + v.c.volume : '') + ', voce numerata «' + v.c.nome + '»',
      autori: '',
      anno: '',
      url: v.c.pageUrl,
      lingua: null,
      corpo: v.testo,
      licenza: v.c.recente ? 'opera del ' + v.c.anno + ' (BHL): possibile diritto d\'autore, si usano solo i fatti' : 'pubblico dominio (opera del ' + v.c.anno + ', BHL)',
    });
  }
  if (giaVoci.size) log.push(giaVoci.size + ' voci numerate con il nome abbreviato (descrizioni, senza AI)');
  if (!pagineChiave.length || opzioni.senzaAI) return { documenti, log, riuscita: true };

  const risposte = await Promise.all(
    pagineChiave.map(async ({ c, ocr }) => {
      const r = await chiediGemini(prompt(c.nome, ocr, nomeInfra(c.nome)), { maxToken: 2048 });
      return { c, ocr, r };
    })
  );
  for (const { c, ocr, r } of risposte) {
    if (r.errore) {
      log.push('pagina ' + c.pageId + ': AI non risponde (' + r.errore + ')');
      continue;
    }
    if (!r.json?.trovato) {
      log.push('pagina ' + c.pageId + ': nessuna chiave che porta a «' + c.nome + '» | AI: ' + String(r.json?.motivo || '?').slice(0, 120) + ' | riga: ' + rigaDelNome(ocr, c.nome));
      continue;
    }
    const v = verificaRighe(r.json.righe, ocr, c.nome);
    if (!v.ok) {
      log.push('pagina ' + c.pageId + ': scartata (' + v.motivo + ')');
      continue;
    }
    documenti.push({
      docId: 'bhlkey-' + c.pageId,
      titolo: c.titolo + ' (' + c.anno + ')' + (c.volume ? ' vol. ' + c.volume : '') + ', chiave dicotomica letta a ritroso fino a «' + c.nome + '»',
      autori: '',
      anno: '',
      url: c.pageUrl,
      lingua: null,
      corpo: 'Dalla chiave dicotomica, il percorso che porta a ' + c.nome + ': ' + v.righe.map((x) => (x.n ? x.n + '. ' : '') + x.testo).join(' | '),
      licenza: c.recente ? 'opera del ' + c.anno + ' (BHL): possibile diritto d\'autore, si usano solo i fatti' : 'pubblico dominio (opera del ' + c.anno + ', BHL)',
    });
    log.push('pagina ' + c.pageId + ': ' + v.righe.length + ' righe verificate');
  }
  return { documenti, log, riuscita: true };
}
