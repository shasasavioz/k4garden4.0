// scripts/rifai-bulgaria.js
// Lavoro manuale: per ogni scheda che ha un testo dalla flora bulgara (fonte FLORA_BG) ricostruisce il testo con il glossario aggiornato
// (/api/fonti?...&fonte=bg&rifai=1) e poi rifa' i caratteri (/api/caratteri?...&rifai=1). Si lancia a mano da GitHub (Actions > "Rifai le schede bulgare").
// Variabili (Secrets di GitHub): NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, APP_BASE_URL. Facoltativa: TARGET_TAXA (codici COL separati da virgola).
const { createClient } = require('@supabase/supabase-js');

let URL_SB = String(process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim();
try { URL_SB = new URL(URL_SB).origin; } catch (e) { /* resta com'e' */ }
const CHIAVE_SB = process.env.SUPABASE_SERVICE_ROLE_KEY;
const APP = String(process.env.APP_BASE_URL || '').replace(/\/+$/, '');
const TARGET = String(process.env.TARGET_TAXA || '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
if (!URL_SB || !CHIAVE_SB || !APP) {
  console.error('Mancano variabili: servono NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY e APP_BASE_URL (i valori stanno nei Secrets di GitHub).');
  process.exit(1);
}
const sb = createClient(URL_SB, CHIAVE_SB, { auth: { persistSession: false } });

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
    try { json = JSON.parse(testo); } catch (e) { /* non JSON */ }
    return { ok: r.ok, stato: r.status, json };
  } catch (e) {
    return { ok: false, stato: 0, json: null, errore: e.message };
  } finally {
    clearTimeout(t);
  }
}

async function main() {
  const righe = await tutteLeRighe('fonti_testi', 'taxon_id, fonte, doc_id');
  const conBg = new Set(righe.filter((r) => String(r.fonte || '').toUpperCase() === 'FLORA_BG' && r.doc_id !== '__nessuno__').map((r) => r.taxon_id));
  const taxa = (await tutteLeRighe('taxa', 'id, col_key, nome_accettato')).filter((t) => conBg.has(t.id));
  const lavoro = TARGET.length ? taxa.filter((t) => TARGET.includes(String(t.col_key).toLowerCase())) : taxa;
  console.log('Schede con testo dalla flora bulgara: ' + taxa.length + '; ne rifaccio ' + lavoro.length + '.');
  let bene = 0;
  const problemi = [];
  for (const t of lavoro) {
    const col = encodeURIComponent(t.col_key);
    const a = await chiama('/api/fonti?col=' + col + '&fonte=bg&rifai=1');
    const testi = a.json && a.json.fonti ? a.json.fonti.reduce((n, f) => n + ((f.testi || []).filter((x) => x.stato === 'approvato').length), 0) : 0;
    if (!a.ok) { problemi.push(t.nome_accettato + ': testo bulgaro non rifatto (' + (a.stato || a.errore) + ')'); console.log('✗ ' + t.nome_accettato + ': testo non rifatto'); continue; }
    const b = await chiama('/api/caratteri?col=' + col + '&rifai=1');
    if (!b.ok || !b.json) { problemi.push(t.nome_accettato + ': caratteri non rifatti (' + (b.stato || b.errore) + ')'); console.log('✗ ' + t.nome_accettato + ': testo rifatto (' + testi + ' voci), caratteri NO'); continue; }
    const n = Array.isArray(b.json.caratteri) ? b.json.caratteri.length : (b.json.salvati || 0);
    const scelti = b.json.sceltaDisegni ? b.json.sceltaDisegni.scelti : '-';
    console.log('✓ ' + t.nome_accettato + ' (' + t.col_key + '): voci bulgare ' + testi + ', caratteri ' + n + ', disegni scelti dall\'AI ' + scelti);
    bene++;
  }
  console.log('\nFinito: ' + bene + ' schede su ' + lavoro.length + ' rifatte.');
  if (problemi.length) console.log('DA RIPROVARE:\n- ' + problemi.join('\n- '));
}

main().catch((e) => { console.error(e); process.exit(1); });
