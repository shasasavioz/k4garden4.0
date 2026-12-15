// K4Garden 4.0 - dai testi salvati ai caratteri verificati.
// L'AI PROPONE; i controlli qui sotto (fissi, uguali per tutti) decidono cosa si salva.

const ORGANI = [
  'plant', 'stem', 'leaf', 'leaflet', 'stipule', 'petiole', 'sheath', 'ligule', 'frond', 'pinna', 'rachis',
  'flower', 'inflorescence', 'spikelet', 'floret', 'bract', 'involucre', 'epicalyx', 'calyx', 'sepal', 'corolla', 'petal', 'spur',
  'stamen', 'anther', 'carpel', 'ovary', 'style', 'stigma', 'receptacle', 'pedicel', 'peduncle',
  'lemma', 'palea', 'glume', 'awn',
  'fruit', 'seed', 'cone', 'sporophyll', 'sorus', 'indusium',
  'root', 'bulb', 'tuber', 'rhizome', 'tendril', 'bud', 'scale', 'bark', 'spine', 'gland', 'hair',
];

// minuscolo, un solo tipo di virgolette e trattini, spazi singoli: per confrontare citazione e testo
export function normalizza(t) {
  return String(t || '')
    .toLowerCase()
    .replace(/[‘’‚‛′]/g, "'")
    .replace(/[“”„‟″]/g, '"')
    .replace(/[‐-―−]/g, '-')
    .replace(/\s+/g, ' ')
    .trim();
}

const RE_GRUPPO = /artengruppe|\baggr?\.|\bagg\.|species group|species complex|\bem\.\s/i;

// Toglie i testi che riguardano un gruppo di specie e quelli che ripetono un altro testo.
// Restituisce { usabili, esclusi: [{docId, motivo}] }
export function sceltaTesti(righe) {
  const esclusi = [];
  let candidati = [];
  for (const r of righe) {
    if (RE_GRUPPO.test(r.titolo || '') || RE_GRUPPO.test(String(r.testo || '').slice(0, 120))) {
      esclusi.push({ docId: r.doc_id, motivo: 'riguarda un gruppo di specie (aggr./em.)' });
    } else {
      candidati.push(r);
    }
  }
  // un testo che e' CONTENUTO in un altro piu' lungo (es. Lauber dentro Info Flora o dentro WFO) conta una volta:
  // si tiene il piu' lungo, perche' puo' avere frasi in piu' (es. "Folioles a 4-8 dents") che l'originale breve non ha
  const pezzi = (t) => {
    const parole = normalizza(t).split(' ');
    const s = new Set();
    for (let i = 0; i + 5 <= parole.length; i++) s.add(parole.slice(i, i + 5).join(' '));
    return s;
  };
  candidati.sort((a, b) => String(b.testo).length - String(a.testo).length);
  const usabili = [];
  for (const r of candidati) {
    const mio = pezzi(r.testo);
    const contenuto = usabili.find((u) => {
      const suo = pezzi(u.testo);
      let comuni = 0;
      for (const p of mio) if (suo.has(p)) comuni++;
      return mio.size > 0 && comuni / mio.size >= 0.6;
    });
    if (contenuto) esclusi.push({ docId: r.doc_id, motivo: 'e\' contenuto nel testo di ' + (contenuto.titolo || contenuto.doc_id) });
    else usabili.push(r);
  }
  return { usabili, esclusi };
}

// opzioni: { massimo: quanti caratteri al massimo (8 per la scheda; di piu' per Compara), gia: [descrizioni dei caratteri gia' in scheda: da non ripetere] }
export function costruisciPrompt(nomeTaxon, testi, sinonimi = [], opzioni = {}) {
  const massimo = Number(opzioni.massimo) || 8;
  const gia = Array.isArray(opzioni.gia) ? opzioni.gia.filter(Boolean) : [];
  const blocchi = testi
    .map((t, i) => '=== SOURCE ' + (i + 1) + ' (' + (t.titolo || t.doc_id) + ') ===\n' + t.testo)
    .join('\n\n');
  return (
    'You extract morphological characters of ONE plant taxon from the source texts below.\n' +
    'Taxon: ' + nomeTaxon + '\n' +
    (sinonimi.length ? 'Some sources use these other names for the SAME taxon (their descriptions are valid for it): ' + sinonimi.join('; ') + '\n' : '') +
    '\n' +
    'RULES:\n' +
    '- Use ONLY what the texts state. Never use your memory. Never invent.\n' +
    '- Only characters of ' + nomeTaxon + ' itself. Skip anything said about other taxa, comparisons ("similar to P. x", "unlike ..."), and ecology, distribution, flowering time, chromosome numbers.\n' +
    '- NEVER quote a sentence that compares this taxon with another ("differs from", "unlike", "similar to", "ex affinitate", "sed ... differt", "se distingue"). If the same fact is also stated in the taxon\'s own description, quote THAT passage; otherwise skip the fact.\n' +
    '- ONE fact per character (one organ, one feature). Do not merge facts.\n' +
    '- Give as many distinct characters as the texts support, up to ' + massimo + ', from different parts of the plant if the texts allow it (leaf, leaflet, stipule, stem, hairs, flower, fruit).\n' +
    '- PREFER characters that tell this taxon apart from similar ones: hairs (type, density, presence or ABSENCE, e.g. "without stellate hairs"), number and shape of leaflets, teeth, flower colour. Put measurements (lengths, diameters) last.\n' +
    '- "quote": copy EXACTLY, character by character, a SHORT passage (max 25 words) from ONE source text, containing ONLY the words that state this fact, not the neighbouring facts. If a sentence lists several facts (size, shape, hairs, folding...), make a separate character for each, each with its own short quote. Do not translate or alter the quote. The quote must be ONE CONTINUOUS passage: NEVER use "[...]", "..." or any omission mark and never join separate pieces of the text; if the words that state the fact are not adjacent, quote only the nearest adjacent words (at least 2 words, e.g. include the neighbouring word or the verb).\n' +
    '- "source": the number of the SOURCE the quote comes from.\n' +
    '- "detail": the fact written in ITALIAN (max 20 words), with the same numbers as the quote and every qualifier the quote states (e.g. involute, glabrous, adaxial). ALWAYS translate into Italian with correct botanical terms (Spanish "glabros"->"glabri", "láminas"->"lamine", "tallos"->"culmi/fusti", German "Blätter"->"foglie"). NEVER copy the language of the source: the detail must be Italian even if the quote is Spanish, French, German or English.\n' +
    '- "organ": one of ' + ORGANS_LIST() + '.\n' +
    '- "feature": 1-3 English words naming the feature (e.g. "stellate hairs", "obovate", "teeth count").\n' +
    (gia.length ? '- These facts are ALREADY known: do NOT repeat them or restate them in other words, give only OTHER characters:\n' + gia.map((g) => '  * ' + g).join('\n') + '\n' : '') +
    '- If the texts state no usable character, return {"characters": []}.\n\n' +
    'Return ONLY JSON: {"characters":[{"organ":"","feature":"","detail":"","quote":"","source":1}]}\n\n' +
    blocchi
  );
}
function ORGANS_LIST() {
  return ORGANI.join(', ');
}

const CONFRONTO = /\b(differt|differs?\s+from|differing\s+from|distinguish(?:ed|es)?\s+from|distinct\s+from|unlike|ex\s+affinitate|affinit[ay]|resembl\w*|similar\s+to|allied\s+to|akin\s+to|compared\s+(?:to|with)|se\s+distingue|diff[eè]re|difiere|se\s+diferencia|unterscheidet|[aä]hnlich|differisce|si\s+distingue)\b/i;

// la frase del testo che contiene la citazione (confini: punto + spazio, oppure a capo)
export function fraseDellaCitazione(testo, citazione) {
  const t = String(testo || '');
  const q = String(citazione || '').trim();
  if (!q) return '';
  const re = new RegExp(q.split(/\s+/).map((x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('\\s+'), 'i');
  const m = re.exec(t);
  if (!m) return '';
  const prima = t.slice(Math.max(0, m.index - 500), m.index);
  const fine = [...prima.matchAll(/[.!?](?:\s|$)|\n/g)].pop();
  const inizio = fine ? Math.max(0, m.index - 500) + fine.index + fine[0].length : Math.max(0, m.index - 500);
  const dopo = t.slice(m.index + m[0].length, m.index + m[0].length + 500);
  const f2 = /[.!?](?:\s|$)|\n/.exec(dopo);
  const fineFrase = f2 ? m.index + m[0].length + f2.index + 1 : m.index + m[0].length + 500;
  return t.slice(inizio, fineFrase);
}

const numeri = (t) => (String(t).match(/\d+(?:[.,]\d+)?/g) || []).map((n) => n.replace(',', '.'));

// Controlla ogni carattere proposto. Restituisce { buoni, scartati: [{detail, motivo}] }
export function verifica(proposti, testi, nomeTaxon, sinonimi = []) {
  const buoni = [];
  const scartati = [];
  const [genere, epiteto] = String(nomeTaxon).toLowerCase().split(' ');
  const viste = new Set();
  // i sinonimi (stesso taxon) non contano come "altri taxa"
  const nomiAmmessi = sinonimi.map((n) => String(n).toLowerCase().split(' ').slice(0, 2));

  for (const c of Array.isArray(proposti) ? proposti : []) {
    const scarta = (motivo) => scartati.push({ detail: c?.detail || null, quote: c?.quote || null, motivo });
    const testo = testi[(Number(c?.source) || 0) - 1];
    if (!testo) { scarta('fonte inesistente'); continue; }
    const citazione = String(c.quote || '').trim();
    const detail = String(c.detail || '').trim();
    const misuraBreve = /\d\s*(mm|cm|dm|m)\b/.test(citazione); // «2-10 cm»: una misura e' un fatto anche se la citazione e' brevissima
    if (citazione.length < (misuraBreve ? 6 : 8) || citazione.split(/\s+/).length < 2 || citazione.length > 300) { scarta('citazione troppo corta o troppo lunga'); continue; }
    if (!detail) { scarta('descrizione vuota'); continue; }
    if (!ORGANI.includes(String(c.organ || '').toLowerCase())) { scarta('organo non riconosciuto: ' + c.organ); continue; }

    // 1) la citazione deve stare davvero nel testo di quella fonte
    if (!normalizza(testo.testo).includes(normalizza(citazione))) { scarta('citazione non trovata nel testo'); continue; }

    // 2) i numeri della descrizione devono comparire nella citazione
    const nQuote = new Set(numeri(citazione));
    if (numeri(detail).some((n) => !nQuote.has(n))) { scarta('numeri della descrizione non presenti nella citazione'); continue; }

    // 3) niente confronti con altre specie ("P. verna", "Potentilla verna")
    const altre = [];
    for (const m of citazione.matchAll(/\b([A-Z])\.\s?([a-z]{4,})\b|\b([A-Z][a-z]{3,})\s([a-z]{4,})\b/g)) {
      const g = (m[3] || m[1] || '').toLowerCase();
      const e = (m[4] || m[2] || '').toLowerCase();
      const stessoGenere = m[3] ? g === genere : g === (genere || '')[0];
      const eUnSinonimo = nomiAmmessi.some(([sg, se]) => se === e && (sg === g || (g.length === 1 && sg && sg[0] === g)));
      if (eUnSinonimo) continue;
      if (stessoGenere && e !== epiteto) altre.push(g + ' ' + e);
    }
    if (altre.length) { scarta('nomina un altro taxon: ' + altre.join(', ')); continue; }

    // 3b) la frase che contiene la citazione non deve essere un confronto con altre specie ("differt", "differs from", "unlike", ...)
    const frase = fraseDellaCitazione(testo.testo, citazione);
    if (frase && CONFRONTO.test(frase)) { scarta('la citazione sta in una frase di confronto con altre specie'); continue; }

    // 4) niente doppioni
    const chiave = normalizza(citazione);
    if (viste.has(chiave)) { scarta('citazione gia usata'); continue; }
    viste.add(chiave);

    buoni.push({
      organo: String(c.organ).toLowerCase(),
      caratteristica: String(c.feature || '').toLowerCase().slice(0, 60) || null,
      dettaglio: detail,
      citazione,
      fonte_id: testo.id,
      fonte_titolo: testo.titolo,
      fonte_url: testo.url || null,
    });
  }
  return { buoni, scartati };
}
