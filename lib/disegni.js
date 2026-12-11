// K4Garden 4.0 - dal carattere al disegno.
// Le icone NON le disegna l'AI: sono i tuoi disegni nella tabella "diagnostic_illustrations"
// (organ_key = "genere--organo--caratteristica", image_data = SVG).
// La chiave la sceglie il CODICE leggendo il testo del carattere; se il disegno non esiste ancora,
// la chiave viene aggiunta alla tabella con image_data vuoto: e' la tua lista "da disegnare".

import { sanitizeSvg, adattaSvg } from './sanitizeSvg';

// Parole (it, fr, de, es, en, latino) che dicono quale caratteristica c'e' nel testo.
const PAROLE = {
  // forme
  lanceolate: /lanceol|lancéol|lanzett/,
  oblanceolate: /oblanceol|oblancéol/,
  ovate: /ovat|ovale|oval\b|ovoid|eiförm|eifoerm|\bové/,
  obovate: /obovat|obové|verkehrt.?ei|rovesciat/,
  linear: /lineare|linear\b|linéaire|lineal|linealisch|lineari/,
  elliptic: /ellittic|elliptic|elliptiqu|elliptisch/,
  oblong: /oblung|oblong|länglich|laenglich/,
  orbicular: /orbicol|orbicular|orbiculaire|rundlich|rotond/,
  obcordate: /obcordat|obcordé|verkehrt.?herzf/,
  cordate: /cordat|cordé|herzförm|herzfoerm/,
  spathulate: /spatol|spathul|spatul|spatelförm/,
  pinnatisect: /pennatosett|pennatisett|pinnatisec|pennatopartit|pennatipartit|fiederschnitt|fiederteil/,
  pinnatifid: /pennatifid|pinnatifid|fiederspalt/,
  palmate: /palmat|palmé|handförm|handfoerm|digitat|radiär|radiaer|a raggiera/,
  ternate: /ternat|terné|dreizählig|dreizaehlig/,
  entire: /\binter[oaie]\b|integr|entire\b|ganzrandig/,
  serrate: /serrat|dentellat|gesägt|gesaegt|seghettat/,
  dentate: /dentat|denticol|gezähnt|gezaehnt|dentelé/,
  crenate: /crenat|crénelé|gekerbt/,
  emarginate: /emarginat|émarginé|ausgerandet/,
  // peli
  stellate: /stellat|stellé|sternf|sternhaar|[ée]toil[ée]/,
  glandular: /gland|ghiand|drüs|drues|glandul/,
  glabrous: /glabr|\bkahl|imberb|senza peli|hairless/,
  tomentose: /tomentos|tomentum|filzig|tomenteux/,
  villous: /villos|villeux|zottig/,
  hirsute: /hirsut|rauhaarig|steifhaarig/,
  woolly: /lanos|woolly|laineux|wollig/,
  sericeous: /sericeo|sericeous|soyeux|seidig/,
  ciliate: /cigliat|ciliat|cilié|gewimpert/,
  hairy: /\bpeli\b|peloso|pelosi|\bhairy|poilu|\bpoils?\b|\bhaare?n?\b|behaar|haarig|\bvello|pubescen/,
  // colori
  yellow: /giall|\byellow|jaune|\bgelb|amarill/,
  red: /\bross|\bred\b|rouge|\brot\b|\brojo/,
  pink: /\bros[ae]\b|rosat|\bpink|\brosa\b/,
  purple: /porpor|purpur|\bpurple|pourpre/,
  white: /bianc|\bwhite|blanc|\bweiss|weiß|blanco/,
  blue: /\bblu\b|\bblue\b|azzurr|\bbleu|\bblau/,
  orange: /aranci|\borange|\borang/,
};

const FORME = ['obcordate', 'oblanceolate', 'lanceolate', 'obovate', 'ovate', 'linear', 'elliptic', 'oblong', 'orbicular', 'cordate', 'spathulate', 'pinnatisect', 'pinnatifid', 'ternate', 'palmate', 'entire', 'crenate', 'serrate', 'dentate', 'emarginate'];
const PELI = ['stellate', 'glandular', 'glabrous', 'tomentose', 'villous', 'hirsute', 'woolly', 'sericeous', 'ciliate', 'hairy'];
const COLORI = ['yellow', 'red', 'pink', 'purple', 'white', 'blue', 'orange'];

// "prive di", "senza", "ohne"... davanti alla parola: il carattere nega la caratteristica -> nessun disegno
const NEGA = /(?<![\p{L}])(assenza di|senza|priv[oae] di|assent[ei]|non|nessun[ao]?|sans|ohne|without|absent|kein[e]?)\s+(?:\S+\s+){0,2}$/iu;

const ORGANO_CHIAVE = {
  leaf: 'leaf', leaflet: 'leaf', stem: 'stem', stipule: 'stipule', petal: 'petal', sepal: 'sepal', fruit: 'fruit',
  flower: 'flower', epicalyx: 'epicalyx', hair: 'leaf', plant: 'leaf', stamen: 'stamen', carpel: 'carpel', root: 'root', inflorescence: 'inflorescence',
};

const normalizza = (t) => String(t || '').toLowerCase().replace(/[‐-―−­]/g, '').replace(/\s+/g, ' ');

function perPriorita(elenco, testo) {
  for (const nome of elenco) if (PAROLE[nome].test(testo)) return { nome, i: 0 };
  return null;
}

function primaNelTesto(elenco, testo) {
  let migliore = null;
  for (const nome of elenco) {
    const m = PAROLE[nome].exec(testo);
    if (m && (migliore === null || m.index < migliore.i)) migliore = { nome, i: m.index };
  }
  return migliore;
}

const nega = (nome, testo) => {
  const m = PAROLE[nome].exec(testo);
  return !!m && NEGA.test(testo.slice(0, m.index));
};

// "5(-7)" -> "5-7";  "2-4(-8)" -> "2-4-8";  "4-8" -> "4-8"
function numeriInChiave(testo) {
  const n = String(testo).match(/\d+/g);
  return n && n.length <= 4 ? n.join('-') : null;
}

// Restituisce { chiave, perche }. chiave = null se il carattere non si disegna.
export function chiaveDisegno(genere, c) {
  const g = String(genere || '').toLowerCase().replace(/[^a-z]/g, '');
  if (!g) return { chiave: null, perche: 'genere mancante' };
  const detail = normalizza(c.dettaglio);
  const citazione = normalizza(c.citazione);
  const testo = detail + ' | ' + citazione;
  let organo = ORGANO_CHIAVE[String(c.organo || '').toLowerCase()];
  if (!organo) {
    // organo senza regole di forma (ligula, spighetta, lemma, ovario...): le sole regole valide sono quelle delle misure col righello
    const m = chiaveMisura(g, String(c.organo || '').toLowerCase().replace(/[^a-z]/g, ''), c);
    return m || { chiave: null, perche: 'organo senza regole automatiche: ' + c.organo + ' (se esiste un tuo disegno lo sceglie l\'AI)' };
  }

  const chiave = (o, f) => ({ chiave: g + '--' + o + '--' + f, perche: null });

  // 1) numero di denti (prima delle foglioline: "foglioline con 2-4 denti" parla dei denti)  (2-4(-8) denti)
  if (/\bdenti\b|\bdent\b|teeth|zähn|zaehn|dientes|dents/.test(testo) && /\d/.test(detail + citazione)) {
    const n = numeriInChiave(c.citazione || c.dettaglio);
    if (n) return chiave('leaf', n + '-teeth');
  }
  // 2) numero di foglioline  (5(-7) foglioline)
  if (/fogliol|leaflet|zählig|zaehlig|folíol|foliol|teilblätt/.test(testo) && /\d/.test(detail + citazione)) {
    const n = numeriInChiave(c.citazione || c.dettaglio);
    if (n && !/cm|mm/.test(citazione)) {
      return chiave('leaf', (PAROLE.palmate.test(testo) ? 'palmate-' : '') + n + '-leaflets');
    }
  }
  // 3) peli (anche se l'AI li ha chiamati "foglia" o "pianta"); la frase nega? -> nessun disegno
  const parlaDiPeli =
    String(c.organo).toLowerCase() === 'hair' ||
    /hair|pubes|glabr|tomen|gland|stellat|wool|villo|hirsut|cilia|scab/.test(String(c.caratteristica || '').toLowerCase());
  const peli = parlaDiPeli ? perPriorita(PELI, detail) || perPriorita(PELI, citazione) : null;
  if (peli) {
    const dove = /fusto|stelo|stängel|stengel|\bstem\b|\btige\b/.test(detail) && !/foglia|foglie|foglioline|blatt/.test(detail) ? 'stem' : organo === 'stem' ? 'stem' : 'leaf';
    if (peli.nome !== 'glabrous' && (nega(peli.nome, detail) || nega(peli.nome, citazione))) {
      return { chiave: null, perche: 'la frase nega o esclude «' + peli.nome + '»: nessun disegno automatico' };
    }
    return chiave(dove, peli.nome);
  }
  // 4) colore del fiore -> petali
  const colore = primaNelTesto(COLORI, detail) || primaNelTesto(COLORI, citazione);
  if (colore && (organo === 'flower' || organo === 'petal')) {
    if (nega(colore.nome, detail)) return { chiave: null, perche: 'la frase nega il colore' };
    return chiave('petal', colore.nome);
  }
  // 5) forma / margine
  const forma = primaNelTesto(FORME, detail) || primaNelTesto(FORME, citazione);
  if (forma) {
    if (nega(forma.nome, detail)) return { chiave: null, perche: 'la frase nega «' + forma.nome + '»' };
    return chiave(organo, forma.nome);
  }
  // 6) misure: il numero si toglie e resta l'unità (mm, cm, dm, m): un disegno dell'organo con il righello si riusa per tutti i numeri
  const misura = chiaveMisura(g, String(c.organo).toLowerCase() === 'plant' ? 'plant' : organo, c);
  if (misura) return misura;
  return { chiave: null, perche: 'nessuna caratteristica disegnabile nel testo (ecologia o altro)' };
}

// "Calice 4 mm" -> genere--calyx--length-mm ; "Foglie larghe 0,3-0,6 mm" -> genere--leaf--width-mm ; "culmi alti 10-60 cm" -> genere--stem--length-cm
function chiaveMisura(g, organo, c) {
  if (!organo) return null;
  const RE_UNITA = /\d(?:[.,]\d+)?\)?\s*(mm|cm|dm|m)(?![a-zµμ])/g;
  // la misura conta solo se è IL fatto del carattere: l'unità deve stare nella descrizione italiana (non solo nella citazione, che può avere altri fatti)
  const unita = [...normalizza(c.dettaglio).matchAll(RE_UNITA)].map((m) => m[1]);
  if (!unita.length) return null;
  const nome = (String(c.caratteristica || '') + ' ' + normalizza(c.dettaglio)).toLowerCase();
  const dimensione = organo === 'plant' ? 'height' : /diam/.test(nome) ? 'diameter' : /width|wide|larg|breit|ancho|thick|spess/.test(nome) && !/length|long|lungh|tall|height|alt/.test(nome) ? 'width' : 'length';
  // "5-25 cm x 0.3-0.6 mm": la lunghezza è la prima misura, la larghezza l'ultima
  const unitaScelta = dimensione === 'width' ? unita[unita.length - 1] : unita[0];
  return { chiave: g + '--' + organo + '--' + dimensione + '-' + unitaScelta, perche: null };
}

// Aggiunge a ogni carattere: chiave, svg (se il disegno esiste) e, se manca, mette la chiave nella lista "da disegnare".
// Ordine: 1) la chiave decisa dalle regole, se il disegno esiste; 2) i disegni scelti dall'AI tra i TUOI (campo disegno_chiave, già controllato dal codice:
// "chiave" oppure "chiave1+chiave2" per "da X a Y"); 3) una chiave NUOVA (regole, oppure proposta dall'AI per organi/caratteristiche senza disegno): va nella lista "da disegnare".
// Lo stesso disegno non compare due volte nella stessa scheda.
const FORMA_CHIAVE = /^[a-z]+--[a-z]+--[a-z0-9]+(-[a-z0-9]+)*$/;

export async function applicaDisegni(sb, genere, caratteri) {
  const lista = caratteri.map((c) => ({ ...c, ...chiaveDisegno(genere, c) }));
  const dallIA = (c) => String(c.disegno_chiave || '').split('+').filter((k) => FORMA_CHIAVE.test(k));
  const tutte = [...new Set(lista.flatMap((c) => [c.chiave, ...dallIA(c)]).filter(Boolean))];
  if (!tutte.length) return lista.map((c) => ({ ...c, svg: null, svg2: null }));

  const { data } = await sb.from('diagnostic_illustrations').select('organ_key, image_data').in('organ_key', tutte);
  const esistenti = new Map((data || []).map((r) => [r.organ_key, r.image_data]));
  const disegnato = (k) => !!k && !!esistenti.get(k);

  // chiave finale di ogni carattere (1 o 2 disegni)
  const scelte = lista.map((c) => {
    const ia = dallIA(c);
    const disegnatiIA = ia.filter(disegnato);
    if (disegnato(c.chiave)) {
      const secondo = disegnatiIA.find((k) => k !== c.chiave); // "da bianco a giallo": il secondo disegno
      return { chiavi: secondo ? [c.chiave, secondo] : [c.chiave], daIA: false, perche: null };
    }
    if (disegnatiIA.length) return { chiavi: disegnatiIA.slice(0, 2), daIA: true, perche: null };
    if (c.chiave) return { chiavi: [c.chiave], daIA: false, perche: null, nuova: true };
    if (ia.length === 1 && !disegnato(ia[0])) return { chiavi: [ia[0]], daIA: true, perche: null, nuova: true };
    return { chiavi: [], daIA: false, perche: c.perche };
  });

  // le chiavi senza disegno vanno nella lista "da disegnare" (mai sovrascrivere un disegno esistente)
  const nuove = [...new Set(scelte.filter((x) => x.nuova).flatMap((x) => x.chiavi))]
    .filter((k) => !esistenti.has(k))
    .map((k) => ({ organ_key: k, genus: k.split('--')[0], image_data: null }));
  if (nuove.length) {
    await sb.from('diagnostic_illustrations').upsert(nuove, { onConflict: 'organ_key', ignoreDuplicates: true });
  }

  const giaUsate = new Set();
  return lista.map((c, i) => {
    const { chiavi, daIA, perche } = scelte[i];
    if (!chiavi.length) return { ...c, chiave: null, perche, svg: null, svg2: null };
    const nonUsate = chiavi.filter((k) => !disegnato(k) || !giaUsate.has(k));
    if (!nonUsate.length) return { ...c, chiave: null, perche: 'stesso disegno già usato in questa scheda (' + chiavi.join(' + ') + ')', svg: null, svg2: null };
    const svgDi = (k) => (disegnato(k) ? adattaSvg(sanitizeSvg(esistenti.get(k))) || null : null);
    const svgs = nonUsate.map((k) => {
      const v = svgDi(k);
      if (v) giaUsate.add(k);
      return v;
    });
    return { ...c, chiave: nonUsate.join(' + '), perche: null, daIA, svg: svgs[0] || null, svg2: svgs[1] || null };
  });
}
