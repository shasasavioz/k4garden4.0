// K4Garden 4.0 - ANCORA IPNI: ogni testo ricorda anche il codice IPNI del nome con cui e' scritto (colonna ipni_id, per esempio "295165-1").
// Il codice IPNI non cambia mai: la grafia (oycoviensis / oycowiensis), il rango e le fusioni tra taxa delle altre fonti non lo toccano.
// Qui sta SOLO la scelta del nome giusto tra i risultati di IPNI (funzione pura, senza rete, facile da provare).

const senzaRango = (t) =>
  String(t || '')
    .toLowerCase()
    .replace(/×/g, ' x ')
    .replace(/\s+(subsp|ssp|var|subvar|f|fo|forma|nothosubsp|nothovar|prol|agg)\.?\s+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

const soloLettere = (a) => String(a || '').toLowerCase().replace(/[^a-z\u00c0-\u024f]/g, '');

// Autori confrontati per UGUAGLIANZA (non "uno contiene l'altro": "L." sarebbe dentro "Lam." e sbaglierebbe).
// Forme accettate: l'autore intero, quello dopo la parentesi ("(Ugr.) Grey-Wilson" -> "Grey-Wilson"), quello dopo "ex" ("Boiss. ex Willk." -> "Willk.").
function formeAutore(a) {
  const s = String(a || '').trim();
  const forme = [s];
  const m = s.match(/^\(.*?\)\s*(.+)$/);
  if (m) forme.push(m[1]);
  for (const f of [...forme]) {
    const e = f.split(/\s+ex\s+/i);
    if (e.length > 1) forme.push(e[e.length - 1]);
  }
  return forme.map(soloLettere).filter(Boolean);
}
export function stessoAutoreIpni(a, b) {
  const x = formeAutore(a), y = formeAutore(b);
  if (!x.length || !y.length) return false; // autore vuoto: NON si accetta (il nome da solo non basta)
  return x.some((f) => y.includes(f));
}

// il codice "295165-1" dall'identificativo che IPNI restituisce ("urn:lsid:ipni.org:names:295165-1" oppure "/n/295165-1")
export function codiceIpni(x) {
  const t = String((x && (x.fqId || x.id || x.url)) || '');
  const m = t.match(/(\d+-\d+)\s*$/);
  return m ? m[1] : null;
}

// risultati di IPNI + nome_origine ("betula oycoviensis") + autore_origine ("Besser") -> { stato, ipni_id }
// stato: 'ok' (un solo nome corrisponde), 'nessuno' (IPNI non ha quel nome con quell'autore), 'ambiguo' (piu' nomi diversi), 'senza_autore'
export function scegliIpni(risultati, nomeOrigine, autoreOrigine) {
  if (!String(autoreOrigine || '').trim()) return { stato: 'senza_autore', ipni_id: null, candidati: [] };
  const cercato = senzaRango(nomeOrigine);
  const stessi = (risultati || []).filter((x) => senzaRango(x.name) === cercato && stessoAutoreIpni(x.authors, autoreOrigine));
  const codici = [...new Set(stessi.map(codiceIpni).filter(Boolean))];
  const candidati = stessi.map((x) => ({ id: codiceIpni(x), nome: x.name, autori: x.authors }));
  if (codici.length === 1) return { stato: 'ok', ipni_id: codici[0], candidati };
  if (codici.length === 0) return { stato: 'nessuno', ipni_id: null, candidati };
  return { stato: 'ambiguo', ipni_id: null, candidati };
}
