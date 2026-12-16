// Carica dati/flora-bulgaria.jsonl nella tabella flora_bulgaria di Supabase (si lancia una volta, dal workflow "Carica flora bulgara").
// Variabili: NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY. Rifa tutto da zero (cancella e ricarica), quindi si puo' rilanciare.
const fs = require('fs');
const path = require('path');
const { createClient } = require('@supabase/supabase-js');

async function main() {
  const url = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL || '').origin;
  const chiave = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!chiave) throw new Error('manca SUPABASE_SERVICE_ROLE_KEY');
  const db = createClient(url, chiave, { auth: { persistSession: false } });
  const file = path.join(__dirname, '..', 'dati', 'flora-bulgaria.jsonl');
  const righe = fs.readFileSync(file, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
  // sottospecie e varieta' che il libro tiene dentro la voce della specie (file creato leggendo il PDF del libro)
  const fileSub = path.join(__dirname, '..', 'dati', 'flora-bulgaria-sottospecie.jsonl');
  if (fs.existsSync(fileSub)) {
    const gia = new Set(righe.map((r) => String(r.nome).toLowerCase().replace(/\s+/g, ' ').trim()));
    for (const l of fs.readFileSync(fileSub, 'utf8').split('\n').filter(Boolean)) {
      const r = JSON.parse(l);
      if (!gia.has(String(r.nome).toLowerCase().replace(/\s+/g, ' ').trim())) righe.push(r);
    }
  }
  const norm = (s) => String(s || '').toLowerCase().replace(/\s+/g, ' ').trim();
  const record = righe.map((r) => ({
    nome: r.nome,
    nome_chiave: norm(r.nome),
    genere: r.genere,
    autore: r.autore || null,
    nome_bg: r.nome_bg || null,
    sinonimi: r.sinonimi || [],
    infra: !!r.infra,
    voce: r.voce,
    chiave: r.chiave || null,
  }));
  console.log('Righe da caricare: ' + record.length);
  const { error: e0 } = await db.from('flora_bulgaria').delete().gte('id', 0);
  if (e0) throw new Error('non riesco a svuotare la tabella (esiste? hai eseguito l\'SQL?): ' + e0.message);
  let fatte = 0;
  for (let i = 0; i < record.length; i += 400) {
    const blocco = record.slice(i, i + 400);
    const { error } = await db.from('flora_bulgaria').insert(blocco);
    if (error) throw new Error('errore al blocco ' + i + ': ' + error.message);
    fatte += blocco.length;
    console.log('Caricate ' + fatte + ' / ' + record.length);
  }
  const { count } = await db.from('flora_bulgaria').select('id', { count: 'exact', head: true });
  console.log('Fatto. Nella tabella ci sono ' + count + ' voci.');
}
main().catch((e) => { console.error('ERRORE: ' + e.message); process.exit(1); });
