// K4Garden 4.0 - DRYADES / FlorItaly (Università di Trieste). Si leggono SOLO nomi e sinonimi (fatti), mai testi o foto.
// Serve a due cose, sempre in secondo piano rispetto a COL XR (che decide il nome accettato):
//   1) se COL XR non conosce un nome, Dryades può dire a quale specie porta (es. Androsace vandellii -> Androsace argentea);
//   2) segnala i nomi usati "auct." / "sensu" / "non" e a quale specie portano: solo un accenno nella scheda.
// Interruttore: DRYADES_ATTIVO=1 (spento se manca).
export const NOME_FONTE = "Dryades (Flora d'Italia)";

const URL_RICERCA = 'https://dryades.units.it/floritaly/index.php';

// Estrae dalla pagina dei risultati le righe "nome usato = [nome accettato]" (sinonimi).
// html: pagina intera. Restituisce [{ usato, id, accettato }]
export function sinonimiDaHtml(html) {
  const corpo = String(html || '')
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<a[^>]*href="[^"]*taxon_page[^"]*id=(\d+)[^"]*"[^>]*>([\s\S]*?)<\/a>/gi, (_m, id, nome) => ` [[${id}|${nome.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim()}]] `)
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ');
  const out = [];
  const re = /([A-ZÀ-Ý×][^=\[\]]*?)\s*=\s*\[\[(\d+)\|([^\]]+)\]\]/g;
  let m;
  while ((m = re.exec(corpo))) {
    // toglie le intestazioni di sezione rimaste davanti (es. "Sinonimi / Synonyms", "Nomi accettati / Accepted names: 1")
    let usato = m[1];
    const hh = [...usato.matchAll(/(Sinonimi(?:\s*\/\s*Synonyms)?|Synonyms|Accepted names?|Nomi accettati)\s*:?\s*\d*/gi)];
    if (hh.length) { const l = hh[hh.length - 1]; usato = usato.slice(l.index + l[0].length); }
    out.push({ usato: usato.trim(), id: m[2], accettato: m[3].trim() });
  }
  return out;
}

const SENSU = /\b(auct|sensu|non|illeg)\b\.?/i;
const bin = (s) => {
  const p = String(s || '').replace(/[×]/g, '').trim().split(/\s+/);
  return p.length >= 2 ? `${p[0]} ${p[1]}`.toLowerCase() : null;
};
const autoreDopo = (nome) => {
  const p = String(nome || '').trim().split(/\s+/);
  return p.slice(2).join(' ');
};

// Trasforma i sinonimi in "segnalazioni auct." dello stesso formato di segnalazioniAuct (gbif.mjs).
// nomiCercati: binomi per cui si vuole sapere se esistono auct. (es. il nome cercato e gli accettati dei pilastri)
export function segnalazioniDaSinonimi(sinonimi, nomiCercati, fonte = NOME_FONTE) {
  const set = new Set(nomiCercati.map((n) => bin(n)).filter(Boolean));
  const per = new Map();
  for (const s of sinonimi) {
    if (!SENSU.test(s.usato)) continue; // solo auct./sensu: le sottospecie elevate le gestiscono i pilastri
    const usato = bin(s.usato);
    if (!usato || !set.has(usato)) continue;
    const corretto = bin(s.accettato);
    if (!corretto || corretto === usato) continue;
    let sensu = s.usato.replace(/^\S+\s+\S+\s*/, '').trim() || 'auct.';
    if (sensu.length > 80) sensu = sensu.slice(0, 77).replace(/\s+\S*$/, '') + '…'; // alcune fonti citano un'opera intera: si accorcia
    const nomeUsato = s.usato.trim().split(/\s+/).slice(0, 2).join(' ');
    const nomeCorretto = s.accettato.trim().split(/\s+/).slice(0, 2).join(' ');
    if (!per.has(corretto)) per.set(corretto, { binomio: nomeCorretto, autore: autoreDopo(s.accettato), nome_usato: nomeUsato, sensu: new Set(), fonti: new Set([fonte]) });
    per.get(corretto).sensu.add(sensu);
  }
  return [...per.values()].map((v) => ({ ...v, sensu: [...v.sensu], fonti: [...v.fonti] }));
}

// Ricerca di un nome su Dryades (POST). Lancia un errore se il sito non risponde.
export async function cercaDryades(nome) {
  const body = new URLSearchParams({ procedure: 'simple_new1', tipo: 'all', taxon: nome, volgo: '', fami: '' });
  const r = await fetch(URL_RICERCA, {
    method: 'POST',
    headers: { 'User-Agent': 'K4Garden/1.0', 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
    signal: AbortSignal.timeout(12000),
  });
  if (!r.ok) throw new Error(`Dryades HTTP ${r.status}`);
  return sinonimiDaHtml(await r.text());
}

// Se GBIF non conosce un nome (errore di battitura, nome antico...), Dryades puo' dire a quale specie accettata porta.
// Ritorna { binomio, autore } oppure null.
export async function accettatoDaDryades(nome) {
  const rows = await cercaDryades(nome);
  const k = bin(nome);
  const hit = rows.find((r) => bin(r.usato) === k && bin(r.accettato) && bin(r.accettato) !== k);
  return hit ? { binomio: hit.accettato.trim().split(/\s+/).slice(0, 2).join(' '), autore: autoreDopo(hit.accettato) } : null;
}

// Segnalazioni auct. di Dryades per un elenco di nomi: si cerca OGNI nome (accettati e sinonimi), 3 alla volta,
// fino a MAX_NOMI nomi e MAX_MS millisecondi. Non lancia. Ritorna { segnalazioni, errore, cercati, saltati }.
const MAX_NOMI = 40;
const MAX_MS = 15000;
export async function auctDryades(nomi) {
  const visti = new Set();
  const lista = [];
  for (const n of nomi) {
    const b = bin(n);
    if (!b || visti.has(b)) continue;
    visti.add(b);
    lista.push(String(n).trim().split(/\s+/).slice(0, 2).join(' '));
  }
  const daCercare = lista.slice(0, MAX_NOMI);
  const inizio = Date.now();
  const tutti = [];
  let errore = null;
  let cercati = 0;
  let i = 0;
  const lavoratore = async () => {
    while (i < daCercare.length && Date.now() - inizio < MAX_MS) {
      const n = daCercare[i++];
      try {
        tutti.push(...(await cercaDryades(n)));
      } catch (e) {
        errore = e.message;
      }
      cercati++;
    }
  };
  await Promise.all([lavoratore(), lavoratore(), lavoratore()]);
  return {
    segnalazioni: segnalazioniDaSinonimi(tutti, lista),
    errore,
    cercati,
    saltati: lista.length - cercati,
  };
}

// Per una scheda: gli usi "auct./sensu/non" del suo nome in Italia e a quale specie portano. Una sola richiesta. Non lancia.
export async function auctPerNome(binomio) {
  try {
    const righe = await cercaDryades(binomio);
    return { segnalazioni: segnalazioniDaSinonimi(righe, [binomio]), errore: null };
  } catch (e) {
    return { segnalazioni: [], errore: e.message };
  }
}
