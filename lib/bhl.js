// K4Garden 4.0 - Biodiversity Heritage Library (BHL): flore antiche, SOLO opere fino al 1929 (pubblico dominio).
// Usa l'interfaccia ufficiale (API) con la chiave BHL_API_KEY (variabile su Vercel). NON salva niente: lo fa chi chiama.
// Il testo di BHL è una scansione letta dal computer (OCR): può avere errori e usa i nomi antichi; per questo si cercano
// anche alcuni sinonimi e i controlli sui caratteri (citazione presente nel testo, ecc.) restano quelli di sempre.
export const API = 'https://www.biodiversitylibrary.org/api3';
const ANNO_MAX = 1929;
const FLORA_RE = /flor|synops|prodrom|handb|enchirid|manual|species|compend|conspect|taschenbuch|excursion|guide|illustr|sp\. pl/i;
// Flore regionali antiche (pubblico dominio) che coprono zone dove le fonti moderne mancano: passano avanti nell'ordine di lettura.
// Caucaso/Anatolia/Iran/Balcani orientali, Russia e Asia centrale, India/Himalaya, Australia, Africa australe e tropicale, Brasile, America, Grecia, Giappone.
const FLORE_REGIONALI = /flora orientalis|flora rossica|flora taurico|flora caucasica|flora altaica|flora sibirica|flora of british india|flora indica|flora australiensis|flora capensis|flora of tropical africa|flora brasiliensis|prodromus systematis|prodromus florae peninsulae balcanicae|conspectus florae graecae|flora graeca|illustrated flora of the northern|flora hawaiiensis|flora japonica|flora of the presidency|flora of the southern|flora of tropical|flora of west tropical|flora vitiensis|flora novae-zelandiae|handbook of the new zealand flora|flora of new south wales|flora of the british west indian/i;
const MARCATORE = { SUBSPECIES: 'subsp.', VARIETY: 'var.', FORM: 'f.' };

const norm = (x) => String(x || '').toLowerCase().replace(/\b(subsp|ssp|var|f|forma|subspecies|varietas)\.?\s+/g, '').replace(/\s+/g, ' ').trim();
const attendi = (ms) => new Promise((r) => setTimeout(r, ms));

// "Festuca ovina duriuscula" + SUBSPECIES -> "Festuca ovina subsp. duriuscula"
export function nomePerBhl(nome, rango) {
  const p = String(nome || '').trim().split(/\s+/);
  if (p.length === 3 && MARCATORE[rango]) return p[0] + ' ' + p[1] + ' ' + MARCATORE[rango] + ' ' + p[2];
  return p.slice(0, 2).join(' ');
}

// risposta di GetNameMetadata -> pagine dove compare il nome (con l'anno del VOLUME)
export function paginePerNome(json, nomeCanonico) {
  const out = [];
  for (const v of Array.isArray(json?.Result) ? json.Result : []) {
    if (!v || norm(v.NameCanonical) !== norm(nomeCanonico)) continue;
    for (const t of v.Titles || []) {
      const titolo = String(t.ShortTitle || t.FullTitleExtended || '').trim();
      const punti = (FLORA_RE.test(titolo) ? 3 : 0) + (FLORE_REGIONALI.test(titolo) ? 4 : 0);
      const anniTitolo = (String(t.PublicationDate || '').match(/\d{4}/g) || []).map(Number);
      for (const it of t.Items || []) {
        // l'anno vale per il VOLUME; se il volume non ne ha uno si accetta solo un'opera in un solo volume
        const anniVol = (String(it.Volume || '').match(/\b(1[5-9]\d{2}|20\d{2})\b/g) || []).map(Number);
        const anno = anniVol.length ? Math.max(...anniVol) : (t.Items || []).length === 1 && anniTitolo.length ? Math.max(...anniTitolo) : null;
        if (!anno || anno < 1500 || anno > 2100) continue;
        for (const pg of it.Pages || []) {
          if (pg.PageID) out.push({ itemId: it.ItemID || null, pageId: pg.PageID, pageUrl: pg.PageUrl || 'https://www.biodiversitylibrary.org/page/' + pg.PageID, titolo, anno, volume: it.Volume || '', punti, recente: anno > ANNO_MAX });
        }
      }
    }
  }
  return out;
}

// Un'occorrenza del nome è una VOCE di quella specie solo se non sta dentro una lista di sinonimi o un altro elenco:
// negli 100 caratteri prima non deve esserci un altro binomio ("Agrostis virgata Willd. in Rottl. ... Agrostis chinensis Koen.").
const ALTRO_BINOMIO = /\b[A-Z][a-z]{3,}\s+[a-z]{4,}\b/;
function eVoce(testo, posizione) {
  const prima = testo.slice(Math.max(0, posizione - 100), posizione);
  return !ALTRO_BINOMIO.test(prima.replace(/\b(In|The|Flora|Species|Plantarum)\b/g, ''));
}


// ---- controllo dell'AUTORE: «Penstemon ellipticus Greene» non e' «Penstemon ellipticus Coult. & Fisher» ----
const lettere = (x) => String(x || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z]/g, '');
// L'autore scritto subito dopo il nome (fino alla virgola, a un numero o a «Not/non»), oppure null se non c'e' un autore.
export function autoreDopoNome(testo, finoA) {
  const dopo = String(testo).slice(finoA, finoA + 70);
  const m = /^[\s,]*((?:[A-Z(][A-Za-z\u00C0-\u017F'’.\-)]*(?:\s+(?:ex|et|in|&|fil\.?|f\.)\s+|\s+)?){1,5})/.exec(dopo);
  if (!m) return null;
  const a = m[1].replace(/\s+(?:Not|Non)\b.*$/i, '').trim();
  return a.length >= 1 ? a : null;
}
// true = l'autore trovato e' diverso da quello atteso (o il testo dice «non <autore atteso>»)
export function autoreDiverso(testo, finoA, atteso) {
  const ay = lettere(atteso);
  if (!ay) return false; // autore atteso ignoto: non si puo' escludere
  const dopo = String(testo).slice(finoA, finoA + 140);
  const trovato = autoreDopoNome(testo, finoA);
  const ax = lettere(trovato);
  if (ax && ax.length >= 1) {
    const cognomi = String(atteso).split(/[^A-Za-z\u00C0-\u017F]+/).map(lettere).filter((w) => w.length >= 3);
    const uguale = ay.length < 3 ? ax.startsWith(ay) || ax.length < 3 : cognomi.some((w) => ax.includes(w)) || ax.includes(ay) || ay.includes(ax);
    if (!uguale && ax.length >= 3) return true;
  }
  // «Not Coult. & Fisher»: il testo esclude proprio l'autore atteso
  const non = /\b(?:not|non)\s+([A-Z][A-Za-z.&\s'’-]{1,30}?)(?:[,;:]|\s\d{4}|$)/.exec(dopo);
  if (non && trovato) {
    const nx = lettere(non[1]);
    if (nx && (nx.includes(ay) || ay.includes(nx))) return true;
  }
  return false;
}

// il passaggio del testo OCR che parla di QUEL nome: si ferma alla voce successiva (un altro "N. Genere specie"), se c'è
export function passaggio(testoOcr, nome, autore) {
  const t = String(testoOcr || '');
  const basso = t.toLowerCase();
  const parti = String(nome).toLowerCase().split(/\s+/).filter((x) => !/^(subsp|ssp|var|f)\.?$/.test(x));
  const [genere, epiteto] = parti;
  if (!genere || !epiteto) return null;
  const abbreviato = new RegExp('\\b' + genere[0] + '\\.\\s*' + epiteto + '\\b', 'g');
  const posizioni = [];
  const fineNome = new Map(); // posizione -> dove finisce il nome (per leggere l'autore dopo)
  if (parti.length >= 3) {
    const infra = parti[2];
    let da = 0;
    for (;;) {
      const k = basso.indexOf(infra, da);
      if (k < 0) break;
      const prima = basso.slice(Math.max(0, k - 120), k);
      if (prima.includes(epiteto) || new RegExp('\\b' + genere[0] + '\\.').test(prima)) posizioni.push(Math.max(0, k - 150));
      da = k + infra.length;
    }
  } else {
    let da = 0;
    for (;;) {
      const i = basso.indexOf(genere + ' ' + epiteto, da);
      if (i < 0) break;
      posizioni.push(i);
      fineNome.set(i, i + genere.length + 1 + epiteto.length);
      da = i + 1;
    }
    for (const m of basso.matchAll(abbreviato)) { posizioni.push(m.index); fineNome.set(m.index, m.index + m[0].length); }
    posizioni.sort((x, y) => x - y);
  }
  for (const pos of posizioni) {
    // una voce numerata («27. D. diversifolium Rupr.») e' l'inizio della descrizione, anche se subito prima c'e' la fine della voce precedente
    const iniziaNumerata = /(^|\n|\s)\d{1,3}\s?[.)]\s*$/.test(t.slice(Math.max(0, pos - 8), pos));
    if (parti.length < 3 && !iniziaNumerata && !eVoce(t, pos)) continue; // dentro un elenco di sinonimi: non è la descrizione di questa specie
    if (parti.length < 3 && autore && fineNome.has(pos) && autoreDiverso(t, fineNome.get(pos), autore)) continue; // stesso nome ma di un altro autore (omonimo)
    // il passaggio parte dal nome stesso (prima c'è la coda della voce precedente) e finisce alla voce successiva:
    // un titolo numerato (" 12. Genere specie") oppure un altro binomio dello STESSO genere seguito dall'autore ("Campanula rotundifolia, L.")
    const inizio = parti.length >= 3 ? Math.max(0, pos) : pos;
    let fine = Math.min(t.length, inizio + 2400);
    const resto = t.slice(inizio + 150, fine);
    const tagli = [/\s\d{1,4}\.\s+[A-Z][a-z]{3,}\s+[a-z]{3,}/.exec(resto)];
    const stessoGenere = new RegExp('\\b' + genere.charAt(0).toUpperCase() + genere.slice(1) + '\\s+(?!' + epiteto + '\\b)[a-z]{4,}\\b[,.]?\\s+(?:[A-Z]|\\()');
    tagli.push(stessoGenere.exec(resto));
    // intestazione di un'altra voce nello stile linneano: "Genere specie, L. 232" (anche con una lettera sbagliata dalla scansione)
    const altraVoce = new RegExp('\\b[A-Z][A-Za-z]{3,}\\s+(?!' + epiteto + '\\b)[a-z]{4,}\\s*,\\s*[A-Z][A-Za-z]{0,7}\\.?\\s*\\d{1,4}');
    tagli.push(altraVoce.exec(resto));
    const primo = tagli.filter(Boolean).sort((x, y) => x.index - y.index)[0];
    if (primo) fine = inizio + 150 + primo.index;
    const pezzo = t.slice(inizio, fine).replace(/\s+/g, ' ').trim();
    if (pezzo.length >= 150) return pezzo; // le voci delle flore antiche possono essere brevi
  }
  return null;
}

export async function chiedi(url) {
  let ultima = 'errore';
  for (let i = 0; i < 3; i++) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(20000) });
      if (r.status === 429 || r.status >= 500) {
        ultima = 'HTTP ' + r.status;
        await attendi(1500 * (i + 1));
        continue;
      }
      return { r };
    } catch (e) {
      ultima = e.cause?.code || e.message;
      await attendi(1000);
    }
  }
  return { errore: ultima };
}

// nome, rango del taxon + (facoltativo) i suoi sinonimi secondo COL XR [{nome, rango, cercabile}]
// -> { documenti, log, riuscita }
export async function cercaBhl(nome, rango, sinonimi = [], autore = '') {
  const log = [];
  const documenti = [];
  const chiave = process.env.BHL_API_KEY;
  if (!chiave) return { documenti, log: ['manca la variabile BHL_API_KEY'], riuscita: false };
  const inizio = Date.now();
  const principale = nomePerBhl(nome, rango);
  // vecchie flore: il nome accettato di oggi + qualche sinonimo (binomi o sottospecie/varietà)
  const altri = (sinonimi || [])
    .filter((s) => s && s.cercabile)
    .map((s) => nomePerBhl(s.nome, s.rango))
    .filter((n) => n && n.includes(' ') && norm(n) !== norm(principale));
  const nomi = [...new Set([principale, ...altri])].slice(0, 5);
  // autore atteso per ogni nome cercato (serve a non confondere omonimi di autori diversi)
  const autoriPerNome = new Map([[principale, autore || '']]);
  for (const s of sinonimi || []) { const k = nomePerBhl(s?.nome, s?.rango); if (k && !autoriPerNome.has(k)) autoriPerNome.set(k, s.autore || ''); }

  const candidate = [];
  let risposto = false;
  for (const n of nomi) {
    if (Date.now() - inizio > 30000) {
      log.push('tempo quasi finito: gli altri nomi alla prossima volta');
      break;
    }
    const q = await chiedi(API + '?op=GetNameMetadata&name=' + encodeURIComponent(n) + '&format=json&apikey=' + chiave);
    if (q.errore || !q.r.ok) {
      log.push('nome «' + n + '»: ' + (q.errore || 'HTTP ' + q.r.status));
      continue;
    }
    risposto = true;
    let j;
    try {
      j = await q.r.json();
    } catch (e) {
      log.push('nome «' + n + '»: risposta non leggibile');
      continue;
    }
    const pagine = paginePerNome(j, n);
    log.push('«' + n + '»: ' + pagine.length + ' pagine');
    for (const p of pagine) candidate.push({ ...p, nome: n });
  }
  if (!risposto) return { documenti, log, riuscita: false };

  candidate.sort((a, b) => b.punti - a.punti || a.anno - b.anno);
  // al massimo 6 volumi (le flore regionali per prime) e fino a 2 pagine per volume: il nome puo' stare in una chiave o in un indice nella prima pagina e nella descrizione nella seconda
  const perVolume = new Map();
  const scelte = [];
  for (const c of candidate) {
    const k = c.titolo + '|' + c.volume;
    if (!perVolume.has(k) && perVolume.size >= 6) continue;
    const n = perVolume.get(k) || 0;
    if (n >= 2) continue;
    perVolume.set(k, n + 1);
    scelte.push(c);
  }
  const lette = await Promise.all(
    scelte.map(async (c) => {
      const p = await chiedi(API + '?op=GetPageMetadata&pageid=' + c.pageId + '&ocr=t&names=f&format=json&apikey=' + chiave);
      if (p.errore || !p.r.ok) return null;
      try {
        const j = await p.r.json();
        const testo = passaggio(j?.Result?.[0]?.OcrText, c.nome, autoriPerNome.get(c.nome) || '');
        return testo ? { c, testo } : null;
      } catch (e) {
        return null;
      }
    })
  );
  let presi = 0;
  for (const x of lette) {
    if (!x || presi >= 5) continue;
    presi++;
    documenti.push({
      docId: 'bhl-' + x.c.pageId,
      titolo: x.c.titolo + ' (' + x.c.anno + ')' + (x.c.volume ? ' vol. ' + x.c.volume : '') + ', sotto il nome «' + x.c.nome + '»',
      autori: '',
      anno: '',
      url: x.c.pageUrl,
      lingua: null,
      corpo: x.testo,
      licenza: x.c.recente ? 'opera del ' + x.c.anno + ' (BHL): possibile diritto d\'autore, si usano solo i fatti' : 'pubblico dominio (opera del ' + x.c.anno + ', BHL)',
    });
  }
  if (!documenti.length && scelte.length) log.push(scelte.length + ' pagine lette, nessun passaggio utile');
  return { documenti, log, riuscita: true };
}
