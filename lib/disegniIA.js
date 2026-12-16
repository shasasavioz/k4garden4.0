// K4Garden 4.0 - uso dei disegni che hai già fatto.
// Dopo che i caratteri sono stati estratti e verificati, a Gemini si fa UNA domanda piccola:
// "tra questi disegni già esistenti per il genere, quale mostra esattamente questo carattere? (oppure nessuno)".
// L'AI non inventa chiavi: il CODICE controlla che la chiave sia nell'elenco, che l'organo coincida e che le parole
// della chiave (stellate, ovate, yellow...) compaiano davvero nel testo del carattere.
import { chiediGemini } from './gemini';
import { chiaveNuova } from './disegni';

const ORGANO_AMMESSI = {
  leaf: ['leaf', 'leaflet', 'foliage'], leaflet: ['leaflet', 'leaf', 'foliage'], stem: ['stem'],
  hair: ['leaf', 'leaflet', 'foliage', 'stem'], plant: ['plant', 'leaf', 'leaflet', 'foliage', 'stem'],
  flower: ['flower', 'petal', 'corolla'], petal: ['petal', 'corolla', 'flower'], sepal: ['sepal', 'calyx'],
  stipule: ['stipule'], fruit: ['fruit'], epicalyx: ['epicalyx', 'calyx'], stamen: ['stamen'], carpel: ['carpel'],
  root: ['root'], inflorescence: ['inflorescence'],
};

// parole che, se compaiono nella chiave, devono comparire anche nel testo del carattere
const PAROLE_CHIAVE = {
  stellate: /stellat|stellé|sternf|sternhaar|[ée]toil[ée]/,
  glandular: /gland|ghiand|drüs|drues/,
  glabrous: /glabr|\bkahl|imberb|senza peli|hairless/,
  tomentose: /tomentos|tomentum|filzig|tomenteux/,
  villous: /villos|villeux|zottig/,
  hirsute: /hirsut|rauhaarig|steifhaarig/,
  woolly: /lanos|woolly|laineux|wollig/,
  sericeous: /sericeo|sericeous|soyeux|seidig/,
  ciliate: /cigliat|ciliat|cilié|gewimpert/,
  lanceolate: /lanceol|lancéol|lanzett/,
  ovate: /ovat|ovale|oval\b|ovoid|eiförm|eifoerm|\bové/,
  obovate: /obovat|obové|verkehrt.?ei|rovesciat/,
  linear: /lineare|linear\b|linéaire|lineal|linealisch|lineari/,
  elliptic: /ellittic|elliptic|elliptiqu|elliptisch/,
  orbicular: /orbicol|orbicular|orbiculaire|rundlich|rotond/,
  cordate: /cordat|cordé|herzförm|herzfoerm/,
  palmate: /palmat|palmé|handförm|handfoerm|digitat/,
  ternate: /ternat|terné|dreizählig|dreizaehlig/,
  yellow: /giall|\byellow|jaune|\bgelb|amarill/,
  red: /\bross|\bred\b|rouge|\brot\b|\brojo/,
  pink: /\bros[ae]\b|rosat|\bpink|\brosa\b/,
  purple: /porpor|purpur|\bpurple|pourpre/,
  white: /bianc|\bwhite|blanc|\bweiss|weiß|blanco/,
  blue: /\bblu\b|\bblue\b|azzurr|\bbleu|\bblau/,
  orange: /aranci|\borange|\borang/,
};
const NEGA = /(?<![\p{L}])(assenza di|senza|priv[oae] di|assent[ei]|non|nessun[ao]?|sans|ohne|without|absent|kein[e]?)\s+(?:\S+\s+){0,2}$/iu;
const minuscolo = (t) => String(t || '').toLowerCase().replace(/[‐-―−­]/g, '-').replace(/\s+/g, ' ');
const numeri = (t) => (String(t).match(/\d+/g) || []);

// La chiave scelta dall'AI è accettabile? Restituisce true/false.
export function chiaveIAValida(chiave, c, elenco) {
  if (!chiave || !elenco.includes(chiave)) return false;
  const parti = chiave.split('--'); // genere--organo--caratteristica | fam-x--organo--caratteristica | organo--caratteristica
  const organoChiave = parti[parti.length - 2];
  const feature = parti[parti.length - 1];
  if (parti.length < 2 || parti.length > 3 || !organoChiave || !feature) return false;
  const organoCarattere = String(c.organo || '').toLowerCase();
  const ammessi = ORGANO_AMMESSI[organoCarattere] || [organoCarattere]; // un organo non in elenco usa le chiavi con lo stesso nome
  if (!ammessi.includes(organoChiave)) return false;

  const testo = minuscolo(c.dettaglio) + ' | ' + minuscolo(c.citazione);
  const nQuote = new Set(numeri(c.citazione));
  for (const parola of feature.split('-')) {
    if (/^\d+$/.test(parola)) {
      if (!nQuote.has(parola)) return false; // un numero della chiave che nella citazione non c'è
    } else if (PAROLE_CHIAVE[parola]) {
      const m = PAROLE_CHIAVE[parola].exec(testo);
      if (!m) return false;
      if (parola !== 'glabrous' && NEGA.test(testo.slice(0, m.index))) return false; // "senza peli stellati"
    }
  }
  return true;
}

// Le chiavi dei disegni già fatti (con l'SVG) che valgono per questa pianta: del genere, della famiglia, generici.
export async function chiaviEsistenti(sb, genere, famiglia = '') {
  const g = String(genere || '').toLowerCase().replace(/[^a-z]/g, '');
  if (!g) return [];
  const fam = String(famiglia || '').toLowerCase().replace(/[^a-z]/g, '');
  const tutte = [];
  for (let da = 0; da < 20000; da += 1000) { // a pagine: la risposta di Supabase si ferma a 1000 righe
    const { data, error } = await sb
      .from('diagnostic_illustrations')
      .select('organ_key')
      .not('image_data', 'is', null)
      .neq('image_data', '')
      .order('organ_key')
      .range(da, da + 999);
    if (error || !data) break;
    tutte.push(...data.map((r) => r.organ_key));
    if (data.length < 1000) break;
  }
  return tutte.filter((k) => {
    const n = String(k).split('--').length;
    return n === 2 || (n === 3 && (k.startsWith(g + '--') || (fam && k.startsWith('fam-' + fam + '--'))));
  });
}

// Il vocabolario di tutti i tuoi disegni (di tutti i generi): per ogni organo, le caratteristiche già usate. Serve a riusare le stesse parole.
export async function vocabolario(sb) {
  const { data } = await sb.from('diagnostic_illustrations').select('organ_key').limit(5000);
  const perOrgano = new Map();
  for (const r of data || []) {
    const parti = String(r.organ_key).split('--');
    const organo = parti[parti.length - 2];
    const feature = parti[parti.length - 1];
    if (!organo || !feature || parti.length < 2) continue;
    if (!perOrgano.has(organo)) perOrgano.set(organo, new Set());
    perOrgano.get(organo).add(feature);
  }
  return [...perOrgano.entries()]
    .sort((a, b) => b[1].size - a[1].size)
    .map(([organo, set]) => organo + ': ' + [...set].filter((f) => !/\d/.test(f)).slice(0, 40).join(', '))
    .join('\n');
}

// La parte "organo" di una chiave NUOVA (le stesse convenzioni delle regole in lib/disegni.js)
const ORGANO_PER_CHIAVE = { leaflet: 'leaf', hair: 'leaf', plant: 'plant', leaf: 'leaf' }; // portamento (cespitosa, perenne...) = disegno della pianta intera
export const organoPerChiave = (organo) => ORGANO_PER_CHIAVE[String(organo || '').toLowerCase()] || String(organo || '').toLowerCase();

// Toglie dalla caratteristica nuova i nomi di organi ("deltoid-petals" -> "deltoid", "24-29-flowered-umbels" -> "24-29-flowered")
const NOMI_ORGANO = new Set(['leaf', 'leaves', 'petal', 'petals', 'sepal', 'sepals', 'flower', 'flowers', 'fruit', 'fruits', 'stem', 'stems', 'umbel', 'umbels', 'inflorescence', 'inflorescences', 'bract', 'bracts', 'lobe', 'lobes', 'hair', 'hairs', 'calyx', 'corolla', 'plant', 'root', 'roots', 'seed', 'seeds']);
export function pulisciNuova(f) {
  const parti = String(f).split('-');
  const resto = parti.filter((p) => !NOMI_ORGANO.has(p));
  return resto.length ? resto.join('-') : String(f);
}

// Una caratteristica nuova proposta dall'AI è accettabile? Solo parole inglesi; i numeri sono ammessi se contano qualcosa
// ("3-lobed", "7-8-segments") e solo se compaiono nella citazione. Le misure (mm, cm, length...) le gestiscono le regole col righello.
const VIETATE = /^(length|long|wide|width|size|tall|height|many|few|mm|cm|dm|diameter|thick|thickness|range)$/;
export function caratteristicaNuovaValida(f, citazione = '') {
  const x = String(f || '').trim().toLowerCase();
  if (!/^(\d+-)*[a-z]{3,}(-[a-z]{2,}){0,2}$/.test(x)) return false;
  if (x.split('-').some((p) => VIETATE.test(p))) return false;
  const nQuote = new Set(numeri(citazione));
  return (x.match(/\d+/g) || []).every((n) => nQuote.has(n));
}

// Per ogni carattere: l'AI sceglie fra i tuoi disegni già fatti (1 o 2 chiavi: "da bianco a giallo" = 2 disegni),
// oppure, se non c'è, propone una caratteristica NUOVA (da disegnare). Il codice controlla tutto.
// Il risultato sta in b.disegno_chiave: "chiave" | "chiave1+chiave2" | "genere--organo--nuova" (da disegnare).
// Se qualcosa non va, i caratteri restano senza disegno_chiave e funzionano le regole di prima: nessun danno.
export async function sceltaDisegniIA(sb, genere, buoni, famiglia = '') {
  const resoconto = { chiavi: 0, scelti: 0, nuovi: 0, risposte: 0, scartati: [], errore: null, assaggio: null };
  try {
    const g = String(genere || '').toLowerCase().replace(/[^a-z]/g, '');
    if (!g || !buoni.length) return resoconto;
    const elenco = await chiaviEsistenti(sb, genere, famiglia);
    resoconto.chiavi = elenco.length;
    const vocab = await vocabolario(sb);

    const prompt =
      'Below are plant characters, the drawings that already exist for this genus, and the vocabulary of features used in all existing drawings.\n' +
      'For each character answer with:\n' +
      '- "keys": 1 or 2 keys from the DRAWING KEYS list that show EXACTLY the same fact (same organ, same feature). Use 2 keys only when the character states two alternatives or a range ("white to yellow", "ovate or lanceolate"). Empty list if none fits exactly. Never invent a key.\n' +
      '- "new": ONLY if "keys" is empty AND the character is drawable. ALMOST EVERYTHING a botanist describes is drawable: any shape, outline, base or apex, margin, hairiness or glands, colour, arrangement, folding, texture, surface, scales, appendages, ribs, wings, scent (use "fragrant"), growth habit, position, relative size ("narrower than the body"), presence or absence of an organ. For a sentence with several facts choose the MAIN visual fact. Answer null ONLY for facts that are not visual at all (habitat, altitude, distribution, flowering period, chromosome number, chemistry): a feature name for a new drawing, 1-3 English lowercase words joined by hyphens (e.g. "involute", "contracted-panicle", "absent"). ONE concept only, never repeat the organ name or its plural in it (write "deltoid", not "deltoid-petals"; "palmate", not "palmate-leaves"), no "or"/"and". REUSE a word from the VOCABULARY only when its meaning is EXACTLY the same; if not, coin a precise new word (e.g. "filiform" is NOT "linear", "conduplicate" is NOT "folded"). Never force a near match. Otherwise null. Measurements in mm/cm/dm/m are NOT handled here: "new" must be null for them. Counts that define the shape ARE allowed and keep their numbers exactly as in the quote (e.g. "3-lobed", "7-8-segments").\n\n' +
      'DRAWING KEYS (genus--organ--feature, fam-family--organ--feature, or organ--feature for drawings valid for any plant):\n' + (elenco.join('\n') || '(none)') + '\n\n' +
      'VOCABULARY (organ: features):\n' + (vocab || '(empty)') + '\n\n' +
      'CHARACTERS:\n' +
      buoni.map((b, i) => i + '. organ=' + b.organo + ' | ' + b.dettaglio + ' | quote: ' + b.citazione).join('\n') + '\n\n' +
      'Return ONLY JSON: {"choices":[{"i":0,"keys":[],"new":null}]}';

    const ia = await chiediGemini(prompt);
    if (ia.errore) {
      resoconto.errore = ia.errore;
      return resoconto;
    }
    resoconto.assaggio = JSON.stringify(ia.json || null).slice(0, 600); // per capire cosa ha risposto Gemini se non sceglie niente
    // Gemini a volte risponde {"choices":[...]} e a volte direttamente [...]: vanno bene tutte e due
    const risposteAI = Array.isArray(ia.json) ? ia.json : Array.isArray(ia.json?.choices) ? ia.json.choices : [];
    for (const s of risposteAI) {
      const b = buoni[Number(s?.i)];
      if (!b) continue;
      resoconto.risposte++;
      const chiavi = (Array.isArray(s.keys) ? s.keys : []).filter((k) => typeof k === 'string');
      const valide = [...new Set(chiavi)].filter((k) => chiaveIAValida(k, b, elenco)).slice(0, 2);
      for (const k of chiavi) if (!valide.includes(k)) resoconto.scartati.push({ i: s.i, key: k });
      if (valide.length) {
        b.disegno_chiave = valide.join('+');
        resoconto.scelti++;
      } else if (s.new && caratteristicaNuovaValida(s.new, b.citazione)) {
        b.disegno_chiave = chiaveNuova(g, famiglia, organoPerChiave(b.organo), pulisciNuova(String(s.new).trim().toLowerCase()));
        resoconto.nuovi++;
      } else if (s.new) {
        resoconto.scartati.push({ i: s.i, nuova: s.new });
      }
    }
  } catch (e) {
    resoconto.errore = e.message;
  }
  return resoconto;
}
