import { stessoAutoreIpni, stessiCognomi, cognomiAutore } from './ancoraIpni';
// K4Garden 4.0 - pareri delle fonti sul nome: chi lo accetta, chi lo considera sinonimo.
// Funzioni pure (si provano senza rete) + letture di WFO (portale, come la 2.0) e di POWO (per codice IPNI).
// NON decide niente: riporta solo cio' che la fonte dice.

const testoPlain = (h) =>
  String(h || '')
    .replace(/<(script|style|noscript)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&#?\w+;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

const norm = (x) => String(x || '').toLowerCase().replace(/\b(ssp|subsp)\.?\s+/g, 'subsp. ').replace(/\s+/g, ' ').trim();

export function statoDaFrase(frase) {
  const f = String(frase || '').toLowerCase();
  if (/synonym/.test(f)) return 'synonym';
  if (/accepted/.test(f)) return 'accepted';
  if (/unplaced/.test(f)) return 'unplaced';
  return 'altro';
}

// Risultati della pagina di ricerca del portale: [{wfo, nome, status}]
// Nel "Status: Synonym of <link al nome accettato>" il link interno spezza il testo: non e' un nuovo risultato.
export function risultatiRicerca(html) {
  const marcato = String(html || '').replace(/<a\b[^>]*href="\/taxon\/(wfo-\d{10})[^"]*"[^>]*>/gi, ' @@$1@@ ');
  const pezzi = testoPlain(marcato).split('@@');
  const gruppi = [];
  let cur = null;
  const testo0 = (pezzi[0] || '').trim();
  for (let i = 1; i < pezzi.length; i += 2) {
    const id = pezzi[i];
    const t = pezzi[i + 1] || '';
    if (cur && !/Rank:/.test(cur.txt)) cur.txt += ' ' + t; // risultato non ancora completo: e' un link interno
    else {
      cur = { id, txt: t };
      gruppi.push(cur);
    }
  }
  const out = [];
  const visti = new Set();
  for (const g of gruppi) {
    if (visti.has(g.id)) continue;
    const m = g.txt.replace(/\s+/g, ' ').match(/^(.*?)\s*Status:\s*(Accepted Name|Synonym of .+?|Unplaced|Deprecated)\s+Rank:/i);
    if (!m) continue;
    visti.add(g.id);
    out.push({ wfo: g.id, nome: m[1].trim(), status: m[2].trim() });
  }
  void testo0;
  return out;
}

// Pagina di un nome sul portale
export function leggiPaginaWfo(html) {
  const t = testoPlain(html);
  const codici = new Set();
  for (const m of t.matchAll(/IPNI record:\s*(\d+-\d+)/g)) codici.add(m[1]);
  for (const m of String(html || '').matchAll(/ipni\.org(?:\/n\/|:names:)(\d+-\d+)/g)) codici.add(m[1]);
  const mf = t.match(/This name is (.{3,220}?)(?: by [A-Z][a-z]+ae\b| \. |$)/);
  const frase = mf ? 'This name is ' + mf[1].trim() : null;
  const stato = statoDaFrase(frase);
  const mAcc = frase && frase.match(/synonym of (.+)$/i);
  const mFonte = t.match(/The record derives from (.+?) \(data supplied on ([\d-]+)\)/);
  return {
    ipni: [...codici],
    frase,
    stato,
    accettato_nome: mAcc ? mAcc[1].trim() : null,
    fonte_parere: mFonte ? `${mFonte[1]} ${mFonte[2]}` : null,
  };
}

const intest = { 'User-Agent': 'Mozilla/5.0 (compatible; K4Garden/1.0)', Accept: 'text/html' };

async function scarica(url, ms, extra) {
  const r = await fetch(url, { headers: { ...intest, ...(extra || {}) }, signal: AbortSignal.timeout(ms), cache: 'no-store' });
  return { status: r.status, testo: await r.text() };
}

// Legge WFO. Ritorna {esito:'ok'|'nessuno'|'errore', ...}. "errore" = la fonte non ha risposto (si usa la memoria).
export async function parereWfo(nome, ipni, fine = Date.now() + 50000) {
  const restano = () => Math.max(3000, fine - Date.now());
  let ricerca = null;
  for (let i = 0; i < 2 && !ricerca; i++) {
    try {
      const r = await scarica(`https://www.worldfloraonline.org/search?query=${encodeURIComponent(nome)}`, Math.min(22000, restano()));
      if (r.status === 200) ricerca = r.testo;
    } catch (e) {
      /* secondo tentativo: la seconda richiesta di solito e' istantanea */
    }
  }
  if (!ricerca) return { esito: 'errore' };
  const nomeNorm = norm(nome);
  const cand = risultatiRicerca(ricerca).filter((x) => norm(x.nome).startsWith(nomeNorm)).slice(0, 4);
  for (const c of cand) {
    try {
      const r = await scarica(`https://www.worldfloraonline.org/taxon/${c.wfo}`, Math.min(22000, restano()));
      if (r.status !== 200) continue;
      const p = leggiPaginaWfo(r.testo);
      if (ipni ? p.ipni.includes(ipni) : true) {
        const stSyn = c.status.match(/^Synonym of (.+)$/i);
        return { esito: 'ok', fonte_id: c.wfo, nome: c.nome, stato: statoDaFrase(c.status), accettato_nome: stSyn ? stSyn[1].trim() : null, frase: c.status, fonte_parere: p.fonte_parere, url: `https://www.worldfloraonline.org/taxon/${c.wfo}`, ipni_pagina: p.ipni };
      }
    } catch (e) {
      /* pagina non letta: si prova la successiva */
    }
  }
  return { esito: 'nessuno', candidati: cand.map((c) => c.wfo + ' ' + c.status), trovati_in_ricerca: risultatiRicerca(ricerca).length };
}

// WCVP (Kew) letto tramite GBIF (come nella 2.0): dataset "The World Checklist of Vascular Plants".
const WCVP_GBIF = 'f382f0ce-323a-4091-bb9f-add557f3a9a2';
export async function parereWcvp(ipni, nome, autore, fine = Date.now() + 50000) {
  const ms = () => Math.min(15000, Math.max(3000, fine - Date.now()));
  try {
    // il codice di WCVP su GBIF NON e' il codice IPNI: si confronta nome + autore (l'autore si prende da IPNI se manca)
    let aut = String(autore || '').trim();
    if (!aut) {
      try {
        const ri = await scarica(`https://www.ipni.org/api/1/n/${ipni}`, ms(), { Accept: 'application/json' });
        if (ri.status === 200) aut = String(JSON.parse(ri.testo).authors || '').trim();
      } catch (e) {
        /* senza autore non si decide */
      }
    }
    if (!aut) return { esito: 'errore', messaggio: 'autore non noto' };
    const cerca = String(nome).trim().replace(/^./, (c) => c.toUpperCase());
    const url = `https://api.gbif.org/v1/species?datasetKey=${WCVP_GBIF}&name=${encodeURIComponent(cerca)}&limit=40`;
    const r = await scarica(url, ms(), { Accept: 'application/json' });
    if (r.status !== 200) return { esito: 'errore', messaggio: `GBIF HTTP ${r.status}` };
    let voci = (JSON.parse(r.testo).results || []).filter((x) => x.datasetKey === WCVP_GBIF || !x.datasetKey);
    let via = 'nome';
    if (!voci.length) {
      // seconda ricerca: testo libero nel dataset WCVP (trova anche nomi che la ricerca per nome esatto non vede)
      const r2 = await scarica(`https://api.gbif.org/v1/species/search?datasetKey=${WCVP_GBIF}&q=${encodeURIComponent(cerca)}&limit=40`, ms(), { Accept: 'application/json' });
      if (r2.status === 200) {
        const base = String(cerca).toLowerCase();
        voci = (JSON.parse(r2.testo).results || []).filter((x) => String(x.canonicalName || '').toLowerCase() === base);
        via = 'testo libero';
      }
    }
    const auteDi = (x) => String(x.authorship || String(x.scientificName || '').replace(String(x.canonicalName || ''), '')).trim();
    const v = voci.find((x) => stessoAutoreIpni(aut, auteDi(x))) || voci.find((x) => stessiCognomi(aut, auteDi(x))) || null;
    if (!v) return { esito: 'nessuno', visti: voci.length, via, autori_visti: voci.map(auteDi).slice(0, 5), autore_cercato: aut };
    const st = String(v.taxonomicStatus || '').toUpperCase();
    const stato = st === 'ACCEPTED' ? 'accepted' : /SYNONYM/.test(st) ? 'synonym' : 'altro';
    return {
      esito: 'ok', fonte_id: String(v.key), nome: `${v.scientificName || ''}`.trim(), stato, accettato_nome: stato === 'synonym' ? v.accepted || null : null,
      frase: v.taxonomicStatus || null, fonte_parere: 'WCVP (via GBIF)', url: `https://www.gbif.org/species/${v.key}`,
    };
  } catch (e) {
    return { esito: 'errore', messaggio: String(e && e.message ? e.message : e) };
  }
}


// ---------------------------------------------------------------- prova su un elenco di nomi (senza codice IPNI): tre pilastri affiancati
const COL_XR_GBIF = '7ddf754f-d193-4cc9-b351-99906754a03b';
const DUE = (n) => norm(n).split(' ').slice(0, 2).join(' ');
// la sottospecie/varieta' nominale ("pulsatilla halleri subsp. halleri") e' la specie stessa: si confrontano come uguali
const senzaAutonimo = (t) => {
  if (!t) return t;
  const p = t.split(' ');
  return p.length === 4 && RANGHI.test(p[2]) && p[1] === p[3] ? p[0] + ' ' + p[1] : t;
};
const destinazione = (stato, nome, accettato) => senzaAutonimo(stato === 'accepted' ? soloNome(nome) : accettato ? soloNome(accettato) : null);

export async function elencoPareri(nome, fine = Date.now() + 50000, dettagli = false) {
  const ms = () => Math.min(22000, Math.max(3000, fine - Date.now()));
  const cap = String(nome).trim().replace(/^./, (c) => c.toUpperCase());
  const due = DUE(cap);
  const ultimo = norm(cap).split(' ').slice(-1)[0];
  const tipo = soloNome(cap);
  const peso = (n) => Number(norm(n).includes(ultimo));

  const wfo = (async () => {
    let html = null;
    for (let i = 0; i < 2 && !html; i++) {
      try {
        const r = await scarica(`https://www.worldfloraonline.org/search?query=${encodeURIComponent(cap)}`, ms());
        if (r.status === 200) html = r.testo;
      } catch (e) {
        /* secondo tentativo */
      }
    }
    if (!html) return { errore: true, righe: [] };
    const lista = risultatiRicerca(html).filter((x) => norm(x.nome).startsWith(due));
    lista.sort((a, b) => peso(b.nome) - peso(a.nome));
    const righe = lista.slice(0, 8).map((x) => {
      const d = daCand(x);
      return { testo: `${d.nome} ${d.dett} -> ${x.status}`, nome: d.nome, aut: d.dett, stato: d.stato, target: destinazione(d.stato, d.nome, d.accettato) };
    });
    return { righe };
  })();

  const gbif = async (chiave) => {
    try {
      const r = await scarica(`https://api.gbif.org/v1/species/search?datasetKey=${chiave}&q=${encodeURIComponent(due)}&limit=80`, ms(), { Accept: 'application/json' });
      if (r.status !== 200) return { errore: true, righe: [] };
      const voci = (JSON.parse(r.testo).results || []).filter((x) => norm(x.canonicalName || '').startsWith(due));
      voci.sort((a, b) => peso(b.canonicalName) - peso(a.canonicalName));
      const righe = voci.slice(0, 8).map((x) => {
        const st = String(x.taxonomicStatus || '').toUpperCase();
        const stato = st === 'ACCEPTED' ? 'accepted' : /SYNONYM|MISAPPLIED/.test(st) ? 'synonym' : 'altro';
        // il nome con il marcatore di rango ("subsp.") si legge dal nome scientifico completo: il nome canonico di GBIF non lo ha
        const nomeRango = soloNome(x.scientificName || x.canonicalName);
        return { testo: `${x.scientificName} -> ${x.taxonomicStatus}${x.accepted ? ' di ' + x.accepted : ''}`, nome: nomeRango, aut: x.authorship || '', stato, target: senzaAutonimo(stato === 'accepted' ? nomeRango : x.accepted ? soloNome(x.accepted) : null) };
      });
      return { righe };
    } catch (e) {
      return { errore: true, righe: [] };
    }
  };

  const [W, P, C] = await Promise.all([wfo, gbif(WCVP_GBIF), gbif(COL_XR_GBIF)]);
  const esatte = (X) => X.righe.filter((r) => soloNome(r.nome) === tipo && r.target);

  // si raggruppa per AUTORE (omonimi con autori diversi sono nomi diversi): prima gli autori di Catalogue of Life e WCVP, poi si assegnano le voci di WFO
  const gruppi = [];
  const uguale = (a, b) => compat(a) === compat(b) || (a && b && stessiCognomi(a, b) && stessiCognomi(b, a));
  for (const [pil, X] of [['COL', C], ['WCVP', P]]) {
    for (const e of esatte(X)) {
      let g = gruppi.find((q) => uguale(q.rep, e.aut));
      if (!g) gruppi.push((g = { rep: e.aut, D: { COL: new Set(), WFO: new Set(), WCVP: new Set() } }));
      g.D[pil].add(e.target);
    }
  }
  for (const e of esatte(W)) {
    const c = compat(e.aut);
    let best = null;
    let bestLen = 0;
    for (const g of gruppi) {
      const cogs = cognomiAutore(g.rep);
      if (cogs.length && cogs.every((k) => c.includes(k))) {
        const len = cogs.join('').length;
        if (len > bestLen) {
          best = g;
          bestLen = len;
        }
      }
    }
    if (!best && gruppi.length === 1) best = gruppi[0];
    if (!best) gruppi.push((best = { rep: e.aut.slice(0, 40), D: { COL: new Set(), WFO: new Set(), WCVP: new Set() } }));
    best.D.WFO.add(e.target);
  }
  const perAutore = [];
  let discordano = false;
  let concordano = false;
  for (const g of gruppi) {
    const pieni = Object.entries(g.D).filter(([, v]) => v.size);
    const liste = pieni.map(([, v]) => [...v].sort().join(' | '));
    const uguali = pieni.length > 1 && liste.every((x) => x === liste[0]);
    const esito = pieni.length < 2 ? 'solo una fonte' : uguali ? 'CONCORDANO' : 'DISCORDANO';
    if (esito === 'DISCORDANO') discordano = true;
    if (esito === 'CONCORDANO') concordano = true;
    const mancanti = Object.keys(g.D).filter((k) => !g.D[k].size);
    perAutore.push(`${g.rep || '(senza autore)'}: ` + ['COL', 'WFO', 'WCVP'].map((k) => `${k}=${g.D[k].size ? [...g.D[k]].join(' | ') : '-'}`).join('; ') + ` => ${esito}`);
    void mancanti;
  }
  const rispondono = Object.entries({ COL: C, WFO: W, WCVP: P }).filter(([, X]) => X.errore).map(([k]) => k + ' (non risponde)');
  const esito = !gruppi.length ? 'DA GUARDARE (nessuna fonte lo conosce)' : discordano ? 'DISCORDANO' : concordano ? 'CONCORDANO' : 'DA GUARDARE (una sola fonte lo conosce)';
  const out = { nome: cap, esito, perAutore };
  if (rispondono.length) out.nonRispondono = rispondono;
  if (dettagli || esito !== 'CONCORDANO') out.voci = { COL: C.righe.map((x) => x.testo), WFO: W.righe.map((x) => x.testo), WCVP: P.righe.map((x) => x.testo) };
  return out;
}

// ---------------------------------------------------------------- "Secondo WFO" per una scheda (cerca per nome + autore)
const RANGHI = /^(subsp|ssp|var|f|forma|subvar|subf|subforma|nothosubsp|convar)\.?$/i;
const compat = (x) => String(x || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9×]/g, '');
// "Betula pendula subsp. pendula (Roth) X" -> "betula pendula subsp. pendula" (solo il nome, senza autori)
export function soloNome(x) {
  const p = String(x || '').trim().split(/\s+/);
  const out = [p[0], p[1]];
  if (RANGHI.test(p[2] || '') && p[3]) out.push(p[2].replace(/^ssp/i, 'subsp'), p[3]);
  return norm(out.filter(Boolean).join(' '));
}
async function candidatiWfo(nome, fine) {
  let html = null;
  for (let i = 0; i < 2 && !html; i++) {
    try {
      const r = await scarica(`https://www.worldfloraonline.org/search?query=${encodeURIComponent(nome)}`, Math.min(22000, Math.max(3000, fine - Date.now())));
      if (r.status === 200) html = r.testo;
    } catch (e) {
      /* secondo tentativo */
    }
  }
  if (!html) return null;
  const n = norm(nome);
  return risultatiRicerca(html).filter((x) => norm(x.nome).startsWith(n));
}
// La parte "nome" di un testo di WFO (senza autori), con le maiuscole originali
function partiNome(x) {
  const p = String(x || '').trim().split(/\s+/);
  let k = 2;
  if (RANGHI.test(p[2] || '') && p[3]) k = 4;
  return p.slice(0, k).join(' ');
}
const daCand = (c) => {
  const m = c.status.match(/^Synonym of (.+)$/i);
  const base = partiNome(c.nome);
  const resto = c.nome.slice(base.length).trim();
  return { wfo: c.wfo, nome: base, dett: resto.length > 46 ? resto.slice(0, 46) + '…' : resto, stato: statoDaFrase(c.status), accettato: m ? m[1].trim() : null, frase: c.status, url: `https://www.worldfloraonline.org/taxon/${c.wfo}` };
};
// La voce di WFO per il nome della scheda (con l'autore dato dal Catalogue of Life)
export async function parereWfoPerNome(nome, autore, fine = Date.now() + 50000) {
  const cand = await candidatiWfo(nome, fine);
  if (!cand) return { esito: 'errore' };
  const a = compat(autore);
  const n = compat(nome);
  let c = null;
  if (a) c = cand.find((x) => compat(x.nome).startsWith(n + a)) || null;
  else c = cand.find((x) => /^(unknown)?$/.test(compat(x.nome).slice(n.length))) || (cand.length === 1 ? cand[0] : null);
  if (!c) return { esito: 'nessuno' };
  const d = daCand(c);
  return { esito: 'ok', fonte_id: d.wfo, nome: d.nome, stato: d.stato, accettato_nome: d.accettato, frase: d.frase, url: d.url, fonte_parere: null };
}
// Tutte le voci di WFO per un nome cercato dall'utente (omonimi con autori diversi): fino a 3
export async function vociWfoPerNome(nome, fine = Date.now() + 50000) {
  const cand = await candidatiWfo(nome, fine);
  if (!cand) return { esito: 'errore' };
  const lista = cand.slice(0, 3).map(daCand);
  return lista.length ? { esito: 'ok', fonte_id: null, nome, stato: 'altro', frase: JSON.stringify(lista), url: null } : { esito: 'nessuno' };
}

// Con memoria: se la fonte non risponde mostra l'ultima risposta salvata; se non c'e', niente.
export async function conMemoria(sb, fonte, ipni, leggi, { rifai = false, giorni = 30 } = {}) {
  const { data: vecchia } = await sb.from('pareri_fonti').select('*').eq('fonte', fonte).eq('ipni_id', ipni).maybeSingle();
  const durata = vecchia && vecchia.esito === 'nessuno' ? 1 : giorni;
  const fresca = vecchia && Date.now() - new Date(vecchia.controllato_il).getTime() < durata * 86400000;
  if (vecchia && fresca && !rifai) return { ...vecchia, da_memoria: true };
  const nuova = await leggi();
  if (nuova.esito === 'errore') return vecchia ? { ...vecchia, da_memoria: true, fonte_non_risponde: true } : { esito: 'errore', fonte_non_risponde: true, dettaglio: nuova.messaggio || nuova.http || null };
  const riga = {
    fonte, ipni_id: ipni, esito: nuova.esito, fonte_id: nuova.fonte_id || null, nome: nuova.nome || null, stato: nuova.stato || null,
    accettato_nome: nuova.accettato_nome || null, frase: nuova.frase || null, fonte_parere: nuova.fonte_parere || null, url: nuova.url || null, controllato_il: new Date().toISOString(),
  };
  await sb.from('pareri_fonti').upsert(riga, { onConflict: 'fonte,ipni_id' });
  return { ...riga, da_memoria: false, chiavi: nuova.chiavi, candidati: nuova.candidati, trovati_in_ricerca: nuova.trovati_in_ricerca, visti: nuova.visti, via: nuova.via, autori_visti: nuova.autori_visti, autore_cercato: nuova.autore_cercato, esempio_taxonID: nuova.esempio_taxonID, tentativi: nuova.tentativi };
}
