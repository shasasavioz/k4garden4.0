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

// POWO (Kew): l'indirizzo si costruisce dal codice IPNI, senza cercare per nome.
export async function parerePowo(ipni, fine = Date.now() + 50000) {
  const url = `https://powo.science.kew.org/api/2/taxon/urn:lsid:ipni.org:names:${ipni}`;
  try {
    const r = await scarica(url, Math.min(20000, Math.max(3000, fine - Date.now())), { Accept: 'application/json' });
    if (r.status === 404) return { esito: 'nessuno' };
    if (r.status !== 200) return { esito: 'errore', http: r.status };
    const j = JSON.parse(r.testo);
    let stato = 'altro';
    let acc = null;
    if (j.accepted && typeof j.accepted === 'object') {
      stato = 'synonym';
      acc = `${j.accepted.name || ''} ${j.accepted.author || ''}`.trim();
    } else if (j.accepted === true || /accepted/i.test(String(j.taxonomicStatus || ''))) stato = 'accepted';
    else if (/synonym/i.test(String(j.taxonomicStatus || '')) || j.synonym === true) stato = 'synonym';
    return {
      esito: 'ok', fonte_id: j.fqId || `urn:lsid:ipni.org:names:${ipni}`, nome: `${j.name || ''} ${j.author || ''}`.trim(), stato, accettato_nome: acc,
      frase: j.taxonomicStatus || null, fonte_parere: null, url: `https://powo.science.kew.org/taxon/urn:lsid:ipni.org:names:${ipni}`, chiavi: Object.keys(j).slice(0, 25),
    };
  } catch (e) {
    return { esito: 'errore', messaggio: String(e && e.message ? e.message : e) };
  }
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
  return { ...riga, da_memoria: false, chiavi: nuova.chiavi, candidati: nuova.candidati, trovati_in_ricerca: nuova.trovati_in_ricerca };
}
