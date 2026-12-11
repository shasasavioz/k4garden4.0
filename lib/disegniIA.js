// K4Garden 4.0 - uso dei disegni che hai già fatto.
// Dopo che i caratteri sono stati estratti e verificati, a Gemini si fa UNA domanda piccola:
// "tra questi disegni già esistenti per il genere, quale mostra esattamente questo carattere? (oppure nessuno)".
// L'AI non inventa chiavi: il CODICE controlla che la chiave sia nell'elenco, che l'organo coincida e che le parole
// della chiave (stellate, ovate, yellow...) compaiano davvero nel testo del carattere.
import { chiediGemini } from './gemini';

const ORGANO_AMMESSI = {
  leaf: ['leaf', 'leaflet', 'foliage'], leaflet: ['leaflet', 'leaf', 'foliage'], stem: ['stem'],
  hair: ['leaf', 'leaflet', 'foliage', 'stem'], plant: ['leaf', 'leaflet', 'foliage', 'stem'],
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
  const [, organoChiave, feature] = chiave.split('--');
  if (!organoChiave || !feature) return false;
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

// Le chiavi dei disegni già fatti (con l'SVG) per un genere.
export async function chiaviEsistenti(sb, genere) {
  const g = String(genere || '').toLowerCase().replace(/[^a-z]/g, '');
  if (!g) return [];
  const { data } = await sb
    .from('diagnostic_illustrations')
    .select('organ_key')
    .like('organ_key', g + '--%')
    .not('image_data', 'is', null)
    .neq('image_data', '')
    .limit(1000);
  return (data || []).map((r) => r.organ_key);
}

// Aggiunge b.disegno_chiave a ogni carattere per cui l'AI ha trovato (e il codice ha confermato) un disegno già esistente.
// Se qualcosa non va, i caratteri restano senza disegno_chiave e funziona la regola di prima: nessun danno.
export async function sceltaDisegniIA(sb, genere, buoni) {
  const resoconto = { chiavi: 0, scelti: 0, scartati: [], errore: null };
  try {
    const elenco = await chiaviEsistenti(sb, genere);
    resoconto.chiavi = elenco.length;
    if (!elenco.length || !buoni.length) return resoconto;

    const prompt =
      'Below are plant characters and a list of drawings that already exist for this genus.\n' +
      'For each character choose the ONE drawing key from the list that shows EXACTLY the same fact (same organ, same feature). ' +
      'If no key fits exactly, answer null. Never invent a key. When unsure, answer null.\n\n' +
      'DRAWING KEYS (genus--organ--feature):\n' + elenco.join('\n') + '\n\n' +
      'CHARACTERS:\n' +
      buoni.map((b, i) => i + '. organ=' + b.organo + ' | ' + b.dettaglio + ' | quote: ' + b.citazione).join('\n') + '\n\n' +
      'Return ONLY JSON: {"choices":[{"i":0,"key":"genus--organ--feature or null"}]}';

    const ia = await chiediGemini(prompt);
    if (ia.errore) {
      resoconto.errore = ia.errore;
      return resoconto;
    }
    for (const s of Array.isArray(ia.json?.choices) ? ia.json.choices : []) {
      const b = buoni[Number(s?.i)];
      if (!b || !s.key || s.key === 'null') continue;
      if (chiaveIAValida(s.key, b, elenco)) {
        b.disegno_chiave = s.key;
        resoconto.scelti++;
      } else {
        resoconto.scartati.push({ i: s.i, key: s.key });
      }
    }
  } catch (e) {
    resoconto.errore = e.message;
  }
  return resoconto;
}
