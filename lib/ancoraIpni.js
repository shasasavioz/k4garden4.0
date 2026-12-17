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

const senzaAccenti = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const soloLettere = (a) => senzaAccenti(a).toLowerCase().replace(/[^a-z\u00c0-\u024f]/g, '');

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

// Terzo livello (piu' largo, segnato 'ok_forma'): i COGNOMI degli autori, senza iniziali ("J.M.Coult." -> "coult"), senza "f./fil." ("Hook.fil." = "Hook.f."),
// con abbreviazioni ("Bobr." = "Bobrov") e senza accenti. Vale se tutti i cognomi cercati compaiono tra quelli di IPNI (IPNI puo' averne di piu').
export function cognomiAutore(a) {
  const t = senzaAccenti(a).replace(/[()]/g, ' & ').replace(/\s+ex\s+/gi, ' & ').replace(/,/g, ' & ');
  return t
    .split('&')
    .map((x) => x.trim())
    .map((x) => x.replace(/(?<=[.\s])(?:fil|f)\.?$/i, '')) // filius ("L.fil." = "L.f.": prima delle iniziali, altrimenti "L." sparisce)
    .map((x) => x.replace(/^(?:[A-Za-z]{1,2}\.)+(?=[A-Za-z])/, '').replace(/\s+/g, '')) // iniziali
    .map((x) => x.toLowerCase().replace(/[^a-z]/g, ''))
    .filter(Boolean);
}
const cognomeUguale = (a, b) => a === b || (Math.min(a.length, b.length) >= 3 && (a.startsWith(b) || b.startsWith(a)));
export function stessiCognomi(cercato, ipni) {
  const x = cognomiAutore(cercato), y = cognomiAutore(ipni);
  if (!x.length || !y.length) return false;
  return x.every((c) => y.some((d) => cognomeUguale(c, d)));
}

// risultati di IPNI + nome_origine ("betula oycoviensis") + autore_origine ("Besser") -> { stato, ipni_id, candidati }
// stato: 'ok'           un solo nome corrisponde
//        'ok_forma'     come 'ok', ma l'autore e' scritto in forma un po' diversa (iniziali, "f.", abbreviazioni): da rivedere a campione
//        'isonimi'      piu' registrazioni IPNI dello STESSO nome con lo STESSO autore (lo stesso nome pubblicato due volte): ipni_id = i codici separati da virgola
//        'ambiguo'      nomi diversi (per esempio subsp. e var. con lo stesso nome senza rango): non si sceglie
//        'nessuno'      IPNI non ha quel nome con quell'autore
//        'senza_autore' senza autore non si cerca
// Prima si cerca l'autore IDENTICO ("(Lindl.) Rydb." non e' "Rydb."); solo se non c'e', le forme piu' larghe (dopo la parentesi, dopo "ex").
export function scegliIpni(risultati, nomeOrigine, autoreOrigine) {
  if (!String(autoreOrigine || '').trim()) return { stato: 'senza_autore', ipni_id: null, candidati: [] };
  const cercato = senzaRango(nomeOrigine);
  const stessoNome = (risultati || []).filter((x) => senzaRango(x.name) === cercato);
  const identico = stessoNome.filter((x) => soloLettere(x.authors) === soloLettere(autoreOrigine));
  let gruppo = identico.length ? identico : stessoNome.filter((x) => stessoAutoreIpni(x.authors, autoreOrigine));
  let largo = false;
  if (!gruppo.length) {
    gruppo = stessoNome.filter((x) => stessiCognomi(autoreOrigine, x.authors));
    largo = gruppo.length > 0;
  }
  const candidati = gruppo.map((x) => ({ id: codiceIpni(x), nome: x.name, autori: x.authors }));
  const codici = [...new Set(gruppo.map(codiceIpni).filter(Boolean))];
  if (codici.length === 0) return { stato: 'nessuno', ipni_id: null, candidati };
  if (codici.length === 1) return { stato: largo ? 'ok_forma' : 'ok', ipni_id: codici[0], candidati };
  const nomi = new Set(gruppo.map((x) => String(x.name || '').toLowerCase().replace(/\s+/g, ' ').trim()));
  if (nomi.size === 1 && identico.length && !largo) return { stato: 'isonimi', ipni_id: codici.join(','), candidati };
  return { stato: 'ambiguo', ipni_id: null, candidati };
}
