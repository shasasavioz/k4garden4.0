// scripts/raccogli-testi.js
// Lavoro notturno: per le schede con meno di 3 caratteri ripete la ricerca dei TESTI (Plazi, WFO, Tela Botanica, BHL) per le fonti che non hanno ancora un esito valido (segnaposto scaduti)
// chiamando l'app stessa (/api/fonti). I testi finiscono in "fonti_testi". NON crea caratteri: li crea Gemini la prima volta che qualcuno apre la scheda.
// Variabili (in GitHub: Settings > Secrets and variables > Actions): NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, APP_BASE_URL
// Facoltative: TARGET_TAXA (codici COL o nomi separati da virgola), MAX_TAXA (default 40)
const { createClient } = require('@supabase/supabase-js');

// dell'indirizzo conta solo https://xxxx.supabase.co: eventuali "/", "/rest/v1" o spazi in coda si tolgono
let URL_SB = String(process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim();
try { URL_SB = new URL(URL_SB).origin; } catch (e) { /* resta com'e': il controllo sotto lo segnala */ }
const CHIAVE_SB = process.env.SUPABASE_SERVICE_ROLE_KEY;
const APP = String(process.env.APP_BASE_URL || '').replace(/\/+$/, '');
const TARGET = String(process.env.TARGET_TAXA || '').split(',').map((s) => s.trim()).filter(Boolean);
// al massimo tante ricerche con AI (chiavi dicotomiche a ritroso) per notte: tiene fermo il costo
const MAX_AI = Number(process.env.MAX_AI) >= 0 && process.env.MAX_AI !== undefined && process.env.MAX_AI !== '' ? Number(process.env.MAX_AI) : 20;
let usateAI = 0;
const MAX_TAXA = Number(process.env.MAX_TAXA) > 0 ? Number(process.env.MAX_TAXA) : 40;
const MINIMO_CARATTERI = 3;
const INIZIO = Date.now();
const LIMITE_MS = 40 * 60 * 1000; // il lavoro in GitHub ha 45 minuti: ci fermiamo prima

if (!URL_SB || !CHIAVE_SB || !APP) {
  console.error('Mancano variabili: servono NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY e APP_BASE_URL (solo i NOMI sono qui, i valori stanno nei Secrets di GitHub).');
  process.exit(1);
}
const sb = createClient(URL_SB, CHIAVE_SB, { auth: { persistSession: false } });
const pausa = (ms) => new Promise((r) => setTimeout(r, ms));

async function tutteLeRighe(tabella, colonne, filtro) {
  const fuori = [];
  for (let da = 0; ; da += 1000) {
    let q = sb.from(tabella).select(colonne).range(da, da + 999);
    if (filtro) q = filtro(q);
    const { data, error } = await q;
    if (error) throw new Error(tabella + ': ' + error.message);
    fuori.push(...data);
    if (data.length < 1000) break;
  }
  return fuori;
}

async function chiama(percorso) {
  const c = new AbortController();
  const t = setTimeout(() => c.abort(), 90000);
  try {
    const r = await fetch(APP + percorso, { signal: c.signal, cache: 'no-store' });
    const testo = await r.text();
    let json = null;
    try { json = JSON.parse(testo); } catch (e) { /* risposta non JSON */ }
    return { ok: r.ok, stato: r.status, json };
  } catch (e) {
    return { ok: false, stato: 0, json: null, errore: e.message };
  } finally {
    clearTimeout(t);
  }
}

// Citazione originale di un nome secondo IPNI (rivista, anno, pagine, eventuale collegamento a BHL): serve per sapere DOVE cercare a mano il protologo.
async function citazioneIpni(nome) {
  const c = new AbortController();
  const t = setTimeout(() => c.abort(), 20000);
  try {
    const r = await fetch('https://www.ipni.org/api/1/search?perPage=6&q=' + encodeURIComponent(nome), { signal: c.signal, headers: { 'User-Agent': 'K4Garden/4.0' } });
    if (!r.ok) return 'IPNI non risponde (HTTP ' + r.status + ')';
    const j = await r.json();
    const trovati = (j.results || []).filter((x) => String(x.name || '').toLowerCase() === nome.toLowerCase().replace(/\s+(subsp|ssp|var|f)\.\s+/, ' ')).slice(0, 2);
    if (!trovati.length) return 'IPNI: nessun nome corrispondente';
    return trovati.map((x) => [x.name, x.authors, '—', x.publication || x.reference || '?', x.publicationYear ? '(' + x.publicationYear + ')' : '', x.collation || '', x.bhlLink ? 'BHL: ' + x.bhlLink : '', x.id ? 'https://ipni.org/n/' + String(x.id).replace(/^urn:lsid:ipni.org:names:/, '') : ''].filter(Boolean).join(' ')).join(' || ');
  } catch (e) {
    return 'IPNI non raggiungibile: ' + e.message;
  } finally {
    clearTimeout(t);
  }
}

async function haTestiApprovati(taxonId) {
  const { count } = await sb.from('fonti_testi').select('id', { count: 'exact', head: true }).eq('taxon_id', taxonId).eq('stato', 'approvato');
  return (count || 0) > 0;
}

async function scegliTaxa() {
  const taxa = await tutteLeRighe('taxa', 'id, col_key, nome_accettato, rango');
  const conTarget = TARGET.length > 0;
  let scelti = taxa.filter((t) => ['SPECIES', 'SUBSPECIES', 'VARIETY'].includes(String(t.rango || '').toUpperCase()));
  if (conTarget) {
    const voglio = new Set(TARGET.map((x) => x.toLowerCase()));
    return taxa.filter((t) => voglio.has(String(t.col_key).toLowerCase()) || voglio.has(String(t.nome_accettato).toLowerCase()));
  }
  const caratteri = await tutteLeRighe('caratteri', 'taxon_id', (q) => q.eq('esteso', false));
  const quanti = new Map();
  for (const c of caratteri) quanti.set(c.taxon_id, (quanti.get(c.taxon_id) || 0) + 1);
  scelti = scelti.filter((t) => (quanti.get(t.id) || 0) < MINIMO_CARATTERI);

  // le piu' trascurate per prime: l'app stessa (/api/fonti) ricerca solo le fonti con segnaposto scaduto, le altre le legge dalla memoria
  const righe = await tutteLeRighe('fonti_testi', 'taxon_id, preso_il, fonte');
  const ultimo = new Map();
  // "aperta": la scheda e' stata aperta davvero da qualcuno (all'apertura l'app cerca Plazi e WFO; il lavoro notturno non le cerca mai)
  const aperta = new Set();
  for (const r of righe) {
    const ms = Date.parse(r.preso_il || '') || 0;
    if (ms > (ultimo.get(r.taxon_id) || 0)) ultimo.set(r.taxon_id, ms);
    if (['PLAZI', 'WFO'].includes(String(r.fonte || '').toUpperCase())) aperta.add(r.taxon_id);
  }
  // solo le schede che qualcuno ha provato ad aprire e che sono rimaste con meno di 3 caratteri (quelle mai aperte non si toccano)
  scelti = scelti.filter((t) => aperta.has(t.id));
  scelti.sort((a, b) => (ultimo.get(a.id) || 0) - (ultimo.get(b.id) || 0));
  return scelti;
}

async function main() {
  const coda = await scegliTaxa();
  const lavoro = coda.slice(0, MAX_TAXA);
  console.log('Schede da completare: ' + coda.length + '; ne elaboro ' + lavoro.length + '.');
  const rapporto = { fatti: 0, nuoviTesti: 0, errori: 0 };
  const daFareAMano = [];
  for (const t of lavoro) {
    if (Date.now() - INIZIO > LIMITE_MS) { console.log('Tempo quasi finito: mi fermo, riprendo domani.'); break; }
    const col = encodeURIComponent(t.col_key);
    let nuovi = 0;
    let errori = 0;
    let citazioneDaApp = null; // citazione IPNI letta dall'app (Vercel raggiunge IPNI, il server di GitHub spesso no)
    // fonti nuove: Tela Botanica (altre in arrivo) e BHL (che l'app rilegge dalla memoria, e la rifa solo quando il segnaposto e' scaduto: 14 giorni o nuova versione della ricerca). Plazi e WFO si fanno all'apertura della scheda. Plazi, WFO e BHL le cerca gia' l'app quando si apre la scheda.
    const percorsi = ['/api/fonti?col=' + col + '&fonte=tela', '/api/fonti?col=' + col + '&fonte=bhl'];
    // chiavi dicotomiche lette a ritroso (usa l'AI): dopo BHL, con tetto per notte
    if (usateAI < MAX_AI) percorsi.push('/api/fonti?col=' + col + '&fonte=chiavi');
    // protologo secondo IPNI (se IPNI da' il collegamento a BHL): costo zero
    percorsi.push('/api/fonti?col=' + col + '&fonte=ipni');
    for (const percorso of percorsi) {
      const r = await chiama(percorso);
      if (!r.ok || !r.json) { errori++; console.log('  ' + t.nome_accettato + ' ' + percorso + ': nessuna risposta utile (' + (r.stato || r.errore) + ')'); }
      else {
        nuovi += Number(r.json.nuoviApprovati) || 0;
        for (const f of r.json.fonti || []) {
          if (f.errore) errori++;
          // dettaglio per capire cosa e' successo: esito di ogni fonte
          if (f.fonte === 'BHL-CHIAVE' && !f.dallaCache && !f.errore) { const m = (f.log || []).join(' ').match(/all'AI ne vanno (\d+)/); if (m && Number(m[1]) > 0) usateAI++; } // si conta solo quando l'AI e' stata davvero chiamata
          const stato = f.errore ? 'AVVISO: ' + f.errore : f.dallaCache ? 'gia\' in memoria' : 'cercata ora';
          if (f.fonte === 'IPNI') { const riga = (f.log || []).find((x) => /^IPNI: .+ — /.test(x)); const bhl = (f.log || []).join(' ; ').match(/collegamento BHL[^;]*/); if (riga) citazioneDaApp = riga.replace(/^IPNI: /, '') + (bhl ? ' | ' + bhl[0] : ''); }
          const testi = (f.testi || []).filter((t) => t.doc_id !== '__nessuno__');
          console.log('    ' + f.fonte + ': ' + stato + (testi.length ? ' (' + testi.length + ' testi: ' + testi.map((t) => t.stato).join(', ') + ')' : '') + ((f.log || []).length ? ' | ' + f.log.join(' ; ') : ''));
        }
      }
      await pausa(1500);
    }
    rapporto.fatti++;
    rapporto.nuoviTesti += nuovi;
    if (errori) rapporto.errori++;
    console.log(t.nome_accettato + ' (' + t.col_key + '): nuovi testi approvati ' + nuovi + (errori ? ', con ' + errori + ' avvisi' : ''));
    // ancora niente (nemmeno da prima): si segna dove cercare a mano il testo originale (protologo) secondo IPNI
    if (nuovi > 0 || (await haTestiApprovati(t.id))) {
      try { await sb.from('da_fare_a_mano').delete().eq('taxon_id', t.id); } catch (e) { /* niente */ }
    }
    if (nuovi === 0 && !(await haTestiApprovati(t.id))) {
      const ipni = citazioneDaApp || (await citazioneIpni(t.nome_accettato));
      console.log('    DA FARE A MANO: ' + ipni);
      daFareAMano.push(t.nome_accettato + ' (' + t.col_key + '): ' + ipni);
      try {
        await sb.from('da_fare_a_mano').upsert({ taxon_id: t.id, col_key: t.col_key, nome: t.nome_accettato, citazione: ipni, aggiornato: new Date().toISOString() }, { onConflict: 'taxon_id' });
      } catch (e) { /* la tabella e' un di piu': il riepilogo resta */ }
      await pausa(800);
    }
  }
  if (daFareAMano.length && process.env.GITHUB_STEP_SUMMARY) {
    try {
      require('fs').appendFileSync(process.env.GITHUB_STEP_SUMMARY, '## Schede ancora senza testi: dove cercare il testo originale\n\n' + daFareAMano.map((x) => '- ' + x).join('\n') + '\n');
    } catch (e) { /* il riepilogo e' un di piu' */ }
  }
  console.log('Fine. Schede elaborate: ' + rapporto.fatti + ', nuovi testi approvati: ' + rapporto.nuoviTesti + ', schede con avvisi: ' + rapporto.errori + '.');
}

main().catch((e) => { console.error('Errore: ' + e.message); process.exit(1); });
