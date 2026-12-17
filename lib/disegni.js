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
  campanulate: /campanulat|campanul|campaniform|bell.?shaped|glockig/,
  hemispheric: /emisfer|hemispher|halbkugel|hémisph|hemisf/,
  ovate: /ovat|ovale|oval\b|ovoid|eiförm|eifoerm|\bové/,
  obovate: /obovat|obové|verkehrt.?ei|rovesciat/,
  linear: /lineare|linear\b|linéaire|lineal|linealisch|lineari/,
  elliptic: /ellittic|elliptic|elliptiqu|elliptisch/,
  oblong: /oblung|oblong|länglich|laenglich/,
  orbicular: /orbicol|orbicular|orbiculaire|rundlich|\brotond/,
  obcordate: /obcordat|obcordé|verkehrt.?herzf/,
  cordate: /cordat|cordé|herzförm|herzfoerm/,
  spathulate: /spatol|spathul|spatul|spatelförm/,
  pinnatisect: /pennatosett|pennatisett|pinnatisec|pennatopartit|pennatipartit|fiederschnitt|fiederteil/,
  pinnatifid: /pennatifid|pennato-?lob|pennati-?lob|pinnatifid|pinnatel?y?-?lob|fiederspalt/,
  palmate: /palmat|palmé|handförm|handfoerm|digitat|radiär|radiaer|a raggiera/,
  ternate: /(?<![a-z])ternat|terné|dreizählig|dreizaehlig/, // non «alternate»
  entire: /\binter[oaie]\b|integr|entire\b|ganzrandig/,
  serrate: /serrat|dentellat|gesägt|gesaegt|seghettat/,
  dentate: /dentat|denticol|gezähnt|gezaehnt|dentelé/,
  crenate: /crenat|crénelé|gekerbt/,
  emarginate: /emarginat|émarginé|ausgerandet/,
  reniform: /reniform|nierenf/,
  deltoid: /deltoid|deltoïd/,
  triangular: /triangolar|triangular|triangulaire|dreieckig/,
  globose: /globos|globul|subglobos|(?<![a-z])sferic|subsferic|subspheric|subesf|kugelig/,
  ellipsoidal: /ellissoid|ellipsoid/,
  fusiform: /fusiform|spindelf/,
  trigonous: /trigon|trigón|dreikantig/,
  veined: /nervatur|\bnervi\b|\bveins?\b|\bveined|nervure|nerven|nervios/,
  // peli
  'antrorse-hairy': /antrors|rivolt[ei] (?:in avanti|verso l['’ ]?alto)|forward.?pointing|vorwärts/,
  'curly-hairy': /crespi|crespo|crisp|curly|kraus|crépu|crespo/,
  retrorse: /retrors|rivolt[ei] (?:all['’ ]?\s?indietro|verso il basso)|rückwärts|rueckwaerts|backward|deflex.{0,12}hair/,
  stellate: /stellat|stellé|sternf|sternhaar|[ée]toil[ée]/,
  glandular: /(?<!e)gland|(?<!e)ghiand|drüs|drues/,
  glabrous: /glabr|\bkahl|imberb|senza peli|hairless/,
  tomentose: /tomentos|tomentum|filzig|tomenteux/,
  villous: /villos|villeux|zottig/,
  hirsute: /hirsut|ispid|hispid|rauhaarig|steifhaarig/,
  woolly: /lanos|woolly|laineux|wollig/,
  sericeous: /sericeo|sericeous|soyeux|seidig/,
  ciliate: /cigli|ciliat|ciliol|cilié|gewimpert/,
  hairy: /\bpeli\b|peloso|pelosi|\bhairy|poilu|\bpoils?\b|\bhaare?n?\b|behaar|haarig|\bvello|pubescen|\bpilos\w*/,
  // colori
  yellow: /giall|\byellow|jaune|\bgelb|amarill/,
  red: /\bross|\bred\b|rouge|\brot\b|\brojo/,
  pink: /\bros[ae]\b|rosat|\bpink|\brosa\b/,
  purple: /porpor|purpur|\bpurple|pourpre/,
  white: /bianc|\bwhite|blanc|\bweiss|weiß|blanco/,
  blue: /\bblu\b|\bblue\b|azzurr|\bbleu|\bblau/,
  orange: /aranci|\borange|\borang/,
  black: /\bner[oaie]\b|\bnoir|\bblack|schwarz|\bnegr/,
  brown: /brun[oaie]\b|bruno|marron|\bbrown|\bbraun|castagn/,
  green: /\bverd[ei]\b|\bvert[es]?\b|\bgreen|\bgrün|\bgruen/,
  violet: /viol[ae]cc|\bviola\b|\bviolet|\bviolett/,
  grey: /grigi|\bgrey|\bgray|\bgris|\bgrau/,
};

const FORME = ['obcordate', 'oblanceolate', 'lanceolate', 'obovate', 'ovate', 'linear', 'elliptic', 'oblong', 'orbicular', 'cordate', 'spathulate', 'pinnatisect', 'pinnatifid', 'ternate', 'palmate', 'entire', 'crenate', 'serrate', 'veined', 'dentate', 'emarginate', 'reniform', 'deltoid', 'triangular', 'globose', 'ellipsoidal', 'fusiform', 'trigonous', 'campanulate', 'hemispheric'];
const PELI = ['antrorse-hairy', 'curly-hairy', 'retrorse', 'stellate', 'glandular', 'glabrous', 'tomentose', 'villous', 'hirsute', 'woolly', 'sericeous', 'ciliate', 'hairy'];
const COLORI = ['yellow', 'red', 'pink', 'purple', 'white', 'blue', 'orange', 'black', 'brown', 'green', 'violet', 'grey'];

// "prive di", "senza", "ohne"... davanti alla parola: il carattere nega la caratteristica -> nessun disegno
const NEGA = /(?<![\p{L}])(assenza di|senza|priv[oae] di|assent[ei]|non|nessun[ao]?|sans|ohne|without|absent|kein[e]?)\s+(?:\S+\s+){0,2}$/iu;

const ORGANO_CHIAVE = {
  leaf: 'leaf', leaflet: 'leaf', stem: 'stem', stipule: 'stipule', petal: 'petal', sepal: 'sepal', fruit: 'fruit',
  flower: 'flower', epicalyx: 'epicalyx', hair: 'leaf', plant: 'leaf', stamen: 'stamen', carpel: 'carpel', root: 'root', inflorescence: 'inflorescence',
  calyx: 'calyx', corolla: 'corolla', ovary: 'ovary', style: 'style', anther: 'anther', bract: 'bract', involucre: 'involucre', receptacle: 'receptacle', stigma: 'stigma', seed: 'seed',
  pinna: 'pinna', petiole: 'petiole', rachis: 'rachis', frond: 'frond', rhizome: 'rhizome', cone: 'cone', bud: 'bud', scale: 'scale', sorus: 'sorus', indusium: 'indusium', bark: 'bark',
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

// "da lanceolate a oblanceolate" / "da bianco a giallo": le DUE forme (o colori) nell'ordine in cui compaiono, solo se la frase ha davvero "da ... a ..."
function dueDelRange(elenco, testo) {
  const conDaA = /(^|[^\p{L}])da\s.{1,60}?\s(a|ad|fino a)\s/u.test(testo);
  const trovate = [];
  for (const nome of elenco) {
    const m = PAROLE[nome].exec(testo);
    if (m) trovate.push({ nome, i: m.index, f: m.index + m[0].length });
  }
  trovate.sort((x, y) => x.i - y.i);
  // "oblanceolate" contiene "lanceolate": se due parole cadono sulla stessa posizione/dentro la stessa parola, vale la piu' lunga (specifica)
  const pulite = trovate.filter((x) => !trovate.some((y) => y !== x && y.nome.length > x.nome.length && y.nome.endsWith(x.nome) && Math.abs(y.i - x.i) <= y.nome.length - x.nome.length));
  if (pulite.length !== 2) return null;
  // senza "da ... a ...": «intero o seghettato», «ellittico oppure ovato» = due forme alternative unite da "o" a breve distanza
  if (!conDaA) {
    const tra = testo.slice(pulite[0].f, pulite[1].i);
    if (!(tra.length <= 28 && /(^|[^\p{L}])(o|oppure|ovvero|or)(?![\p{L}])/u.test(tra))) return null;
  }
  return [pulite[0].nome, pulite[1].nome];
}

// "bruno-rossastro o viola scuro" / "da bianco a giallo": due colori alternativi vicini, uniti da "o" / "a" -> due disegni
function dueColori(testo) {
  const trovate = [];
  for (const nome of COLORI) {
    const m = PAROLE[nome].exec(testo);
    if (m) trovate.push({ nome, i: m.index, f: m.index + m[0].length });
  }
  trovate.sort((x, y) => x.i - y.i);
  // "bruno-rossastro": il secondo colore attaccato al primo con un trattino lo precisa, non e' un'alternativa
  for (let k = trovate.length - 1; k > 0; k--) if (trovate[k].i - trovate[k - 1].f <= 1 || /^[\p{L}]{0,3}-$/u.test(testo.slice(trovate[k - 1].f, trovate[k].i))) trovate.splice(k, 1);
  if (trovate.length !== 2) return null;
  const tra = testo.slice(trovate[0].f, trovate[1].i);
  // «viola esternamente e giallastri internamente»: la frase dice dentro/fuori -> due colori, uno accanto all'altro
  const dentroFuori = /estern|fuori|\bextus\b|outside/.test(testo) && /intern|dentro|\bintus\b|inside/.test(testo);
  if (dentroFuori) return [trovate[0].nome, trovate[1].nome];
  return tra.length <= 28 && /(^|[^\p{L}])(o|oppure|a|ad|fino a|to|or)(?![\p{L}])/u.test(tra) ? [trovate[0].nome, trovate[1].nome] : null;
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

// ---- TRE LIVELLI DI DISEGNO ----
// generico   "organo--caratteristica"                (es. leaf--glabrous, petal--white, petal--length-mm): vale per qualunque pianta
// famiglia   "fam-poaceae--organo--caratteristica"   (organi che esistono solo in una famiglia: lemma, palea, gluma, resta, ligula...)
// genere     "genere--organo--caratteristica"        (se il disegno generico non va bene per un genere, il curatore disegna questo: ha la precedenza)
// Chi cerca un disegno prova nell'ordine: genere -> famiglia -> generico. La tabella decide solo a che livello nasce una chiave NUOVA.
export const ORGANI_FAMIGLIA = new Set(['lemma', 'palea', 'glume', 'awn', 'ligule', 'spikelet', 'sheath', 'floret', 'caryopsis', 'ocrea']);
const PAROLE_GENERICHE = new Set([
  // colori
  'fragrant', 'white', 'yellow', 'pink', 'red', 'blue', 'violet', 'purple', 'green', 'orange', 'brown', 'black', 'glaucous', 'lilac', 'purplish', 'reddish', 'greenish', 'cream',
  // peli e superfici
  'glabrous', 'hairy', 'pubescent', 'puberulent', 'tomentose', 'villous', 'hirsute', 'subhirsute', 'woolly', 'sericeous', 'ciliate', 'scabrid', 'scabrous', 'glandular', 'eglandular',
  'stellate', 'retrorse', 'antrorse', 'curly', 'hispid', 'trigonous', 'veined', 'papillose', 'smooth', 'rugose', 'pruinose', 'waxy', 'spiny', 'prickly', 'trichomes', 'arachnoid',
  // forme geometriche
  'linear', 'lanceolate', 'oblanceolate', 'ovate', 'obovate', 'elliptic', 'ellipsoidal', 'oblong', 'orbicular', 'cordate', 'obcordate', 'reniform', 'spathulate', 'ovoid', 'round', 'triangular',
  'fusiform', 'napiform', 'globose', 'cylindrical', 'filiform', 'setaceous', 'flat', 'channeled', 'folded', 'involute', 'revolute', 'curved', 'wavy',
  // margine, apice, base
  'entire', 'dentate', 'serrate', 'crenate', 'lobed', 'acute', 'obtuse', 'mucronate', 'emarginate', 'truncate',
  // portamento, disposizione, consistenza
  'annual', 'biennial', 'perennial', 'erect', 'prostrate', 'ascending', 'creeping', 'climbing', 'tufted', 'caespitose', 'sessile', 'petiolate', 'fleshy', 'leathery', 'membranous',
  'palmate', 'hastate', 'deltoid', 'pinnate', 'compound', 'pinnatifid', 'pinnatisect', 'ternate', 'absent', 'present', 'deciduous', 'persistent', 'caducous', 'opposite', 'alternate', 'whorled', 'basal',
]);

// A che livello nasce una chiave nuova? organi di famiglia -> famiglia; parole generiche (colori, peli, forme geometriche, numeri...) -> generico; altro -> genere.
export function chiaveNuova(g, famiglia, organo, feature) {
  const fam = String(famiglia || '').toLowerCase().replace(/[^a-z]/g, '');
  const gen = organo + '--' + feature;
  if (ORGANI_FAMIGLIA.has(organo) && fam) return 'fam-' + fam + '--' + gen;
  const parole = String(feature).split('-');
  if (parole.some((p) => PAROLE_GENERICHE.has(p) || /^\d+$/.test(p) || /^(mm|cm|dm|m)$/.test(p))) return gen;
  return g + '--' + gen;
}


// Equivalenze: se per (organo, caratteristica) non c'e' un disegno ma ne esiste uno uguale per un organo o una caratteristica affine
// (corolla -> petalo, involucro -> brattea, "glabro/liscio", "violetto-porpora" -> viola...), si usa quello. Niente da disegnare due volte.
const ORGANO_EQ = { corolla: ['petal'], flower: ['petal', 'corolla'], fruit: ['seed', 'leaf'], stem: ['plant'], seed: ['fruit'], epicalyx: ['calyx', 'sepal'], calyx: ['sepal'], involucre: ['bract', 'leaf'], stipule: ['bract', 'leaf'], pedicel: ['stem'], inflorescence: ['stem'], pinna: ['leaf'], frond: ['leaf'], petiole: ['stem'], rachis: ['stem'], rhizome: ['stem'], scale: ['bract'], cone: ['fruit'] };
const FEATURE_EQ = {
  'violet-purple': ['violet'], 'pale-bluish-violet': ['violet'], 'hairy-within': ['hairy'], 'hairy-scales': ['hairy'], 'hairy-lax': ['hairy'],
  'ferruginous-tomentose': ['tomentose'], smooth: ['glabrous'], puberulent: ['pubescent'], 'scabrous-margin': ['scabrous'], cylindrical: ['linear'], ovoid: ['ovate'],
  'broadly-ovate': ['ovate'], 'oblong-obtuse': ['oblong'], 'oblong-trinerved': ['oblong'], 'ovate-lanceolate-acuminate': ['ovate'], 'triangular-sepals': ['triangular'],
  'basal-rosulate': ['basal'], 'caespitose-rosulate': ['caespitose'], 'simple-erect': ['erect'], 'ascending-or-erect': ['erect'], 'erect-or-procumbent': ['erect'],
  'rugose-tuberculate': ['rugose'], 'rugose-tuberculate-verrucose': ['rugose'], 'glandular-verrucose': ['glandular'], 'smooth-or-rugulose': ['glabrous'],
  'narrowed-base': ['attenuate-base', 'cuneate-base'], 'rounded-apex': ['obtuse'], 'simple-or-branched': ['branched'], 'branched-above': ['branched'], 'basally-fused': ['fused'], 'deeply-parted': ['parted'],
  'prominent-lateral-veins': ['veined'], 'ascending-erect': ['erect'], 'prostrate-ascending': ['creeping'], 'herbaceous-green': ['herbaceous'], 'non-scarious': ['herbaceous'], 'spirally-coiled': ['contorted'],
  'short-sparse-spines': ['spiny'], 'hairy-throat-scales': ['hairy'], 'diameter-cm': ['length-cm'], 'diameter-mm': ['length-mm'],
  globose: ['capitate'], hispid: ['hirsute'], setose: ['hirsute'], 'reticulate-tuberculate': ['tuberculate', 'reticulate'], 'broadly-campanulate': ['campanulate'], 'narrowly-campanulate': ['campanulate'], 'cup-shaped': ['campanulate'], cupular: ['campanulate'],
  'aristate-teeth': ['aristate'], exscarious: ['herbaceous'], carmine: ['red'], 'spirally-contorted': ['contorted'], 'axillary-pendulous': ['pendulous'], 'deltoid-petals': ['deltoid'], 'reflexed-petals': ['reflexed'],
  'subspherical-umbel': ['umbel'], 'evergreen-shrub': ['erect-evergreen-shrub'], 'appressed-recurved': ['reflexed', 'recurved'], recurved: ['reflexed'], obovoid: ['obovate'], 'canaliculate-base': ['canaliculate'], 'dendroid-pilose': ['hairy'], elongate: ['oblong'],
  'densely-pubescent': ['pubescent'], 'trailing-ascending': ['creeping'], 'elongate-teeth': ['acute-teeth'], 'isodiametric-teeth': ['acute-teeth'], 'subcylindrical-quadrangular': ['terete'],
  'rounded-obtuse': ['obtuse'], 'obtuse-or-acuminate': ['obtuse', 'acuminate'],
};
// Caratteristiche "con numero" (2-4 denti, 5 lobi, 15-30 raggi): il numero lo dice gia' la descrizione, il disegno e' quello della forma senza il numero.
// Chiavi fatte solo di numeri ("leaf--3-5") non hanno una forma: nessun disegno.
export const soloNumeri = (k) => /--[\d-]+$/.test(String(k || ''));
const CONTEGGI = {
  teeth: ['dentate'], fascicles: ['fascicled'], leaflets: ['leaflets'], lobed: ['acute-teeth', 'palmate'], rays: ['umbel'], 'flowered-umbels': ['umbel'], capitula: ['capitate'], 'flowered-whorls': ['whorled'],
  parted: ['parted'], angled: ['angled'], locular: ['locular'], winged: ['winged'], merous: ['solitary'], pyrenes: ['globose'], 'lobed-conical-disc': ['globose'],
};
function dalConteggio(feat) {
  if (!/\d/.test(feat) || /^(length|width|diameter|height)-/.test(feat)) return null;
  const parole = feat.replace(/\d+(-\d+)*/g, '').replace(/^-+|-+$/g, '');
  return parole ? CONTEGGI[parole] || [] : [];
}
export function equivalenti(chiave) {
  const p = String(chiave || '').split('--');
  if (p.length < 2) return [];
  let feat = p[p.length - 1];
  const org = p[p.length - 2];
  const conteggio = dalConteggio(feat);
  if (conteggio) {
    const base = [];
    for (const o of [org, ...(ORGANO_EQ[org] || [])]) for (const f of conteggio) base.push(o + '--' + f);
    return base;
  }
  if (conteggio && !conteggio.length) return [];
  const organi = [org, ...(ORGANO_EQ[org] || [])];
  const senzaModifica = feat.replace(/^(narrowly|broadly|widely|very|slightly|rather|softly|finely|sparsely|sub)-/, ''); // «narrowly-linear» = linear
  const feats = [...new Set([feat, ...(FEATURE_EQ[feat] || []), ...(senzaModifica !== feat ? [senzaModifica] : [])])];
  const out = [];
  for (const o of organi) for (const f of feats) if (o + '--' + f !== p.slice(-2).join('--') || p.length > 2) out.push(o + '--' + f);
  return [...new Set(out)].filter((k) => k !== chiave);
}

// Le chiavi in cui si cerca un disegno per (organo, caratteristica), nell'ordine: genere, famiglia, generico.
function chiaviDiRicerca(g, famiglia, organo, feature) {
  const fam = String(famiglia || '').toLowerCase().replace(/[^a-z]/g, '');
  const gen = organo + '--' + feature;
  return [g + '--' + gen, fam ? 'fam-' + fam + '--' + gen : null, gen, ...equivalenti(gen)].filter(Boolean);
}

// Restituisce { chiave, ricerca, perche }. chiave = la chiave da usare/da disegnare (null se il carattere non si disegna); ricerca = dove cercare il disegno (genere, famiglia, generico).
export function chiaveDisegno(genere, c, famiglia = '') {
  const g = String(genere || '').toLowerCase().replace(/[^a-z]/g, '');
  if (!g) return { chiave: null, perche: 'genere mancante' };
  const detail = normalizza(c.dettaglio);
  const citazione = normalizza(c.citazione);
  const testo = detail + ' | ' + citazione;
  let organo = ORGANO_CHIAVE[String(c.organo || '').toLowerCase()];
  // TUTTO e' disegnabile: un organo senza regole proprie (glume, ocrea, picciolo, sorus...) vale come se stesso
  if (!organo) {
    const o = String(c.organo || '').toLowerCase().replace(/[^a-z]/g, '');
    if (o.length >= 3) organo = o;
  }
  // l'AI a volte etichetta «fruit» un fatto che parla dei semi ("semi lunghi 2-2.2 mm", "seed size"): il fatto e' del seme
  if (organo === 'fruit' && (/^\s*(i |gli )?(sem[ei])\b/.test(detail) || /^seeds?\b/.test(String(c.caratteristica || '').toLowerCase()))) organo = 'seed';
  if (!organo) {
    // organo senza regole di forma (ligula, spighetta, lemma, ovario...): le sole regole valide sono quelle delle misure col righello
    const m = chiaveMisura(g, famiglia, String(c.organo || '').toLowerCase().replace(/[^a-z]/g, ''), c);
    return m || { chiave: null, perche: 'disegno non ancora definito: organo «' + c.organo + '» senza regole' };
  }

  const chiave = (o, f) => ({ chiave: chiaveNuova(g, famiglia, o, f), ricerca: chiaviDiRicerca(g, famiglia, o, f), perche: null });

  // 1) numero di denti (prima delle foglioline: "foglioline con 2-4 denti" parla dei denti)  (2-4(-8) denti)
  if (/\bdenti\b|\bdent\b|teeth|zähn|zaehn|dientes|dents/.test(testo) && /\d/.test(detail + citazione) && !/\d\s*(?:[-–]\s*\d+(?:[.,]\d+)?\s*)?(mm|cm|dm)\b/.test(detail + ' ' + citazione)) {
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
  // profumo: carattere generico "fragrant" (fiore con onde di profumo). "inodore / senza odore" = nessun disegno.
  if (/profum|\bodor|(?<![a-z])scent|fragran|aroma|duft/.test(detail) && !/inodor|senza (odore|profumo)|privo di|non profum|scentless|odourless|odorless/.test(detail)) return chiave('flower', 'fragrant');
  // il pappo (squame, setole) non ha disegni suoi: non va disegnato come "frutto" ovato o simili
  if (/\bpapp/.test(detail)) {
    const tp = detail + ' | ' + citazione;
    if (/\b(assente|assenti|senza|privo|priva|prive|absent|without|none)\b/.test(detail.slice(0, detail.search(/papp/) + 40)) && !/squam|setol|pium|arist/.test(detail)) return { chiave: null, perche: 'pappo assente: nessun disegno' };
    const tipo = /piumos|plumos|feather/.test(tp) ? 'plumose' : /squam|\bscales?\b/.test(tp) ? 'scales' : /setol|bristle|\bsetae?\b|capillar|\bpeli\b/.test(tp) ? 'bristles' : /arist|\bawn/.test(tp) ? 'awns' : null;
    if (!tipo) return { chiave: null, perche: 'pappo: tipo non riconosciuto (squame, setole, piumoso, resta): nessun disegno automatico' };
    return chiave('pappus', tipo);
  }
  // samara (betulla, olmo, acero, frassino): corpo con ali; "ali più strette / più larghe del corpo" cambia il disegno
  if ((/\bsamar/.test(detail) || (/\b(ali|ala)\b/.test(detail) && /nucul|samar|frutt/.test(detail))) && (organo === 'fruit' || !organo)) {
    const strette = /pi[uù] strett|narrower|schmaler|plus étroit/.test(detail + ' ' + citazione);
    const larghe = /pi[uù] larg|wider|broader|breiter|plus larg|\b(ali|ala)\s+(molto |piuttosto |assai )?larg|broad(ly)? winged/.test(detail + ' ' + citazione) && !strette;
    return chiave('fruit', strette ? 'samara-narrow-winged' : larghe ? 'samara-broad-winged' : 'samara');
  }
  // tepali/petali lunghi quanto gli stami -> un solo disegno (stami e tepali alla stessa altezza)
  if (/stam/.test(detail) && /(lungh\w*|pari)\s+(quanto|come|a|ai|agli|dei)\s+(i\s+|gli\s+)?(stam|tepal|petal)|uguali\s+(a|ai|agli)\s+(i\s+|gli\s+)?(stam|tepal|petal)|as long as (the )?(stamens|tepals|petals)|aequilong/.test(detail) && ['sepal', 'petal', 'corolla', 'calyx', 'stamen', 'flower'].includes(organo)) {
    return chiave('flower', 'equal-stamens');
  }
  // capolini: «da 2 a 5 capolini» -> N-capitula (disegno del capolino); «capolini solitari» -> solitary
  if (/capolin|capitul/.test(detail)) {
    const nn = /\bda (\d+) a (\d+) capolin/.exec(detail) || /(\d+(?:\s*[-–]\s*\d+)?)\s*capolin/.exec(detail);
    if (nn && !/\d\s*(mm|cm)\b/.test(detail.slice(Math.max(0, nn.index - 8), nn.index + 12))) {
      const n = nn[2] ? nn[1] + '-' + nn[2] : nn[1].replace(/\s*[-–]\s*/, '-');
      return chiave('inflorescence', n + '-capitula');
    }
    if (/\bsolitar|\bsingol[oi]\b/.test(detail) && !/non solitar|mai solitar/.test(detail)) return chiave('inflorescence', 'solitary');
  }
  // 3) peli (anche se l'AI li ha chiamati "foglia" o "pianta"); la frase nega? -> nessun disegno
  const parlaDiPeli =
    String(c.organo).toLowerCase() === 'hair' ||
    /hair|pubes|glabr|tomen|gland|stellat|wool|villo|hirsut|cilia|cilio|scab/.test(String(c.caratteristica || '').toLowerCase()) ||
    /\bglabr|retrors|all.indietro|\bpelos|\bpubescen|tomentos|ghiandol|stellat|\blanos|villos|irsut|cigli|cili|scabr|setolos|antrors|\bpeli\b|\bpilos|ispid|crespi/.test(detail);
  const peli = parlaDiPeli ? perPriorita(PELI, detail) || perPriorita(PELI, citazione) : null;
  if (peli) {
    const dove = /fusto|stelo|stängel|stengel|\bstem\b|\btige\b/.test(detail) && !/foglia|foglie|foglioline|blatt/.test(detail) ? 'stem' : organo === 'stem' ? 'stem' : ['petal', 'sepal', 'calyx', 'corolla', 'ovary', 'style', 'anther', 'stigma', 'receptacle', 'involucre', 'fruit', 'flower', 'bract', 'seed', 'stamen', 'filament', 'inflorescence', 'pinna', 'petiole', 'rachis', 'frond', 'cone', 'rhizome'].includes(organo) ? (organo === 'flower' ? 'petal' : organo) : 'leaf';
    if (peli.nome !== 'glabrous' && (nega(peli.nome, detail) || nega(peli.nome, citazione))) {
      return { chiave: null, perche: 'la frase nega o esclude «' + peli.nome + '»: nessun disegno automatico' };
    }
    const duePeli = dueDelRange(PELI, detail);
    if (duePeli) return { ...chiave(dove, duePeli[0]), seconda: chiaviDiRicerca(g, famiglia, dove, duePeli[1]), secondaChiave: chiaveNuova(g, famiglia, dove, duePeli[1]) };
    return chiave(dove, peli.nome);
  }
  // 4) colore del fiore -> petali
  const colore = primaNelTesto(COLORI, detail) || primaNelTesto(COLORI, citazione);
  if (colore && (organo === 'flower' || organo === 'petal' || organo === 'corolla')) {
    if (nega(colore.nome, detail)) return { chiave: null, perche: 'la frase nega il colore' };
    const dc = dueColori(detail);
    if (dc) return { ...chiave('petal', dc[0]), seconda: chiaviDiRicerca(g, famiglia, 'petal', dc[1]) };
    return chiave('petal', colore.nome);
  }
  // 4b) denti / lobi / labbro del calice, della corolla...: la forma riguarda la PARTE, non l'organo intero
  if (['calyx', 'sepal', 'corolla', 'petal', 'bract', 'involucre'].includes(organo) && /\b(denti|dente|lobi|lobo|labbro|labbra|lacinie|teeth|lobes?|lip)\b/.test(detail)) {
    const fp = primaNelTesto(FORME, detail);
    if (fp && !nega(fp.nome, detail)) return chiave(organo, fp.nome + '-teeth');
  }
  // 5) forma / margine
  const forma = primaNelTesto(FORME, detail) || primaNelTesto(FORME, citazione);
  if (forma) {
    if (nega(forma.nome, detail)) return { chiave: null, perche: 'la frase nega «' + forma.nome + '»' };
    const due = dueDelRange(FORME, detail);
    if (due) return { ...chiave(organo, due[0]), seconda: chiaviDiRicerca(g, famiglia, organo, due[1]), secondaChiave: chiaveNuova(g, famiglia, organo, due[1]) };
    return chiave(organo, forma.nome);
  }
  // 5b) colore di altri organi (frutto nero, calice verde...): solo se nel testo non c'e' una forma
  const colore2 = primaNelTesto(COLORI, detail) || primaNelTesto(COLORI, citazione);
  const coloreDiParte = colore2 && /(apice|apicolo|apicul|punta|apex|margine|bordo|base|centro|gola)[^,;.]{0,25}$/.test(detail.slice(0, colore2.i + 2));
  if (colore2 && !coloreDiParte && String(c.organo).toLowerCase() !== 'plant') {
    if (nega(colore2.nome, detail)) return { chiave: null, perche: 'la frase nega il colore' };
    const dc2 = dueColori(detail);
    if (dc2) return { ...chiave(organo, dc2[0]), seconda: chiaviDiRicerca(g, famiglia, organo, dc2[1]) };
    return chiave(organo, colore2.nome);
  }
  // 6) misure: il numero si toglie e resta l'unità (mm, cm, dm, m): un disegno dell'organo con il righello si riusa per tutti i numeri
  const misura = chiaveMisura(g, famiglia, String(c.organo).toLowerCase() === 'plant' ? 'plant' : organo, c);
  if (misura) return misura;
  return { chiave: null, perche: 'disegno non ancora definito: nessuna regola per questa frase' };
}

// "Calice 4 mm" -> calyx--length-mm ; "Foglie larghe 0,3-0,6 mm" -> leaf--width-mm ; "culmi alti 10-60 cm" -> stem--length-cm ; "pianta alta 20 cm" -> plant--height-cm
function chiaveMisura(g, famiglia, organo, c) {
  if (!organo) return null;
  const RE_UNITA = /\d(?:[.,]\d+)?\)?\s*(mm|cm|dm|m)(?![a-zµμ])/g;
  // la misura conta solo se è IL fatto del carattere: l'unità deve stare nella descrizione italiana (non solo nella citazione, che può avere altri fatti)
  const unita = [...normalizza(c.dettaglio).matchAll(RE_UNITA)].map((m) => m[1]);
  if (!unita.length) return null;
  const nome = (String(c.caratteristica || '') + ' ' + normalizza(c.dettaglio)).toLowerCase();
  const dimensione = organo === 'plant' ? 'height' : /diam/.test(nome) ? 'diameter' : /width|wide|larg|breit|ancho|thick|spess/.test(nome) && !/length|long|lungh|tall|height|alt/.test(nome) ? 'width' : 'length';
  // "5-25 cm x 0.3-0.6 mm": la lunghezza è la prima misura, la larghezza l'ultima
  const unitaScelta = dimensione === 'width' ? unita[unita.length - 1] : unita[0];
  const feat = dimensione + '-' + unitaScelta;
  return { chiave: chiaveNuova(g, famiglia, organo, feat), ricerca: chiaviDiRicerca(g, famiglia, organo, feat), perche: null };
}

// Chiave di RISERVA: ogni carattere visivo senza regola né proposta dell'AI finisce comunque in "da disegnare" (con l'estratto), non nel vuoto.
// Si ricava da organo + nome inglese della caratteristica ("indusium shape" -> indusium--shape).
const PAROLE_VUOTE_FB = new Set(['length', 'width', 'size', 'count', 'number', 'dimensions', 'dimension', 'diameter', 'type', 'color', 'colour', 'presence', 'absence', 'the', 'and', 'of']);
function chiaveDiRiserva(g, famiglia, c) {
  const org0 = String(c.organo || '').toLowerCase().replace(/[^a-z]/g, '');
  const organo = ORGANO_CHIAVE[org0] || org0;
  if (organo.length < 3) return null;
  const proprie = new Set([org0, org0 + 's', organo, organo + 's']);
  const parole = String(c.caratteristica || '').toLowerCase().split(/[^a-z]+/).filter((w) => w.length >= 3 && !proprie.has(w) && !NOMI_ORGANO_FB.has(w) && !PAROLE_VUOTE_FB.has(w));
  let feat = parole.slice(0, 3).join('-');
  if (!feat) {
    if (!/shape|form/.test(String(c.caratteristica || '').toLowerCase())) return null;
    const k = g + '--' + organo + '--shape';
    return FORMA_CHIAVE.test(k) ? k : null;
  }
  const k = chiaveNuova(g, famiglia, organo, feat);
  return FORMA_CHIAVE.test(k) ? k : null;
}
const NOMI_ORGANO_FB = new Set(['leaf', 'leaves', 'petal', 'petals', 'sepal', 'sepals', 'flower', 'flowers', 'fruit', 'fruits', 'stem', 'stems', 'plant', 'root', 'roots', 'seed', 'seeds']);

// Aggiunge a ogni carattere: chiave, svg (se il disegno esiste) e, se manca, mette la chiave nella lista "da disegnare".
// Ordine: 1) la chiave decisa dalle regole, se il disegno esiste; 2) i disegni scelti dall'AI tra i TUOI (campo disegno_chiave, già controllato dal codice:
// "chiave" oppure "chiave1+chiave2" per "da X a Y"); 3) una chiave NUOVA (regole, oppure proposta dall'AI per organi/caratteristiche senza disegno): va nella lista "da disegnare".
// Lo stesso disegno non compare due volte nella stessa scheda.
// 3 forme: genere--organo--caratteristica | fam-famiglia--organo--caratteristica | organo--caratteristica
const FORMA_CHIAVE = /^((?:fam-)?[a-z]+--)?[a-z]+--[a-z0-9]+(-[a-z0-9]+)*$/;

export async function applicaDisegni(sb, genere, caratteri, famiglia = '') {
  const lista = caratteri.map((c) => ({ ...c, ...chiaveDisegno(genere, c, famiglia) }));
  // frase che nega ("privi di", "senza", "assente") e nessuna regola riconosce una forma: una FORMA scelta dall'AI (es. "entire") non e' nella frase -> si scarta (restano le altre chiavi, es. "eglandular")
  const negataSenzaRegola = (c) => !c.chiave && /(^|[^\p{L}])(senza|priv[oaei]|prive|assent[ei]|assenza|lacking|without|absent)(?![\p{L}])/iu.test(normalizza(c.dettaglio));
  const dallIA = (c) => String(c.disegno_chiave || '').split('+').filter((k) => FORMA_CHIAVE.test(k) && !(/--fragrant$/.test(k) && !/profum|\bodor|(?<![a-z])scent|fragran|aroma|duft/.test(normalizza(c.dettaglio) + ' ' + normalizza(c.citazione))) && !(negataSenzaRegola(c) && FORME.includes(k.split('--').pop())) && (!/\bpapp/.test(normalizza(c.dettaglio)) || /(^|--)pappus--/.test(k)));
  const tutte = [...new Set(lista.flatMap((c) => [c.chiave, ...(c.ricerca || []), ...(c.seconda || []), ...dallIA(c), ...dallIA(c).flatMap(equivalenti)]).filter(Boolean))];
  if (!tutte.length) return lista.map((c) => ({ ...c, svg: null, svg2: null }));

  const { data } = await sb.from('diagnostic_illustrations').select('organ_key, image_data').in('organ_key', tutte);
  const esistenti = new Map((data || []).map((r) => [r.organ_key, r.image_data]));
  const disegnato = (k) => !!k && !!esistenti.get(k);

  // chiave finale di ogni carattere (1 o 2 disegni)
  const scelte = lista.map((c) => {
    const ia = dallIA(c);
    // per ogni chiave scelta dall'AI: il suo disegno, o quello di una chiave equivalente
    const disegnatiIA = ia.map((k) => [k, ...equivalenti(k)].find(disegnato)).filter(Boolean);
    const trovata = (c.ricerca || [c.chiave]).find(disegnato); // il primo disegno che esiste: genere, poi famiglia, poi generico
    if (trovata) {
      const secondoRegola = (c.seconda || []).find(disegnato); // "da lanceolate a oblanceolate": la seconda forma, trovata dalle regole
      const secondo = secondoRegola && secondoRegola !== trovata ? secondoRegola : disegnatiIA.find((k) => k !== trovata); // oppure scelta dall'AI
      return { chiavi: secondo ? [trovata, secondo] : [trovata], daIA: false, perche: null };
    }
    if (disegnatiIA.length) return { chiavi: disegnatiIA.slice(0, 2), daIA: true, perche: null };
    if (c.chiave && !soloNumeri(c.chiave)) return { chiavi: [c.chiave], daIA: false, perche: null, nuova: true };
    if (ia.length === 1 && !disegnato(ia[0]) && !soloNumeri(ia[0]) && !negataSenzaRegola(c)) return { chiavi: [ia[0]], daIA: true, perche: null, nuova: true };
    // riserva: se la frase non nega niente (assenza, "senza...") il carattere va comunque in "da disegnare"
    if (!/nega|assent|assenza|solo un numero|genere mancante/.test(String(c.perche || '')) && !/(^|[^\p{L}])(senza|priv[oaei]|prive|assent[ei]|assenza|lacking|without|absent)(?![\p{L}])/iu.test(normalizza(c.dettaglio)) && !soloNumeri(c.chiave) && String(c.caratteristica || c.organo || '').trim()) {
      const rk = chiaveDiRiserva(String(genere || '').toLowerCase().replace(/[^a-z]/g, ''), famiglia, c);
      if (rk) return { chiavi: [rk], daIA: false, perche: null, nuova: true };
    }
    return { chiavi: [], daIA: false, perche: c.perche || (soloNumeri(c.chiave) ? 'solo un numero: nessun disegno' : null) };
  });

  // le chiavi senza disegno vanno nella lista "da disegnare" (mai sovrascrivere un disegno esistente)
  const esempi = new Map(); // chiave -> frase che l'ha generata (così in "da disegnare" si vede cosa disegnare)
  scelte.forEach((x, i) => {
    if (!x.nuova) return;
    for (const k of x.chiavi) if (!esempi.has(k)) esempi.set(k, (lista[i].dettaglio || '') + (lista[i].citazione ? ' — «' + lista[i].citazione + '»' : ''));
  });
  const nuove = [...new Set(scelte.filter((x) => x.nuova).flatMap((x) => x.chiavi))]
    .filter((k) => !esistenti.has(k) && !soloNumeri(k))
    .map((k) => ({ organ_key: k, genus: k.split('--').length === 3 ? k.split('--')[0] : '_generico', image_data: null, esempio: String(esempi.get(k) || '').slice(0, 400) }));
  if (nuove.length) {
    const r1 = await sb.from('diagnostic_illustrations').upsert(nuove, { onConflict: 'organ_key', ignoreDuplicates: true });
    // se la colonna "esempio" non esiste ancora (SQL 42 non lanciato) si salva come prima, senza esempio
    if (r1?.error) await sb.from('diagnostic_illustrations').upsert(nuove.map(({ esempio, ...resto }) => resto), { onConflict: 'organ_key', ignoreDuplicates: true });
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
