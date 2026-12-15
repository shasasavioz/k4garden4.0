// K4Garden 4.0 - Plazi TreatmentBank: trattamenti botanici pubblicati (flore e revisioni).
// Cerca i trattamenti di una specie e ne legge il testo. NON salva niente: lo fa chi chiama.

// Radici di parole di morfologia in piu' lingue (basta che compaiano dentro una parola: "sternhaar" contiene "haar").
const RADICI_MORFOLOGICHE = [
  // tedesco
  'blatt', 'blätt', 'haar', 'stängel', 'stengel', 'blüte', 'blute', 'krone', 'kelch', 'frucht', 'behaar', 'kahl',
  'drüs', 'drus', 'zähn', 'zahn', 'fieder', 'nüss', 'nuss', 'wuchs', 'rosette', 'ausläufer', 'nebenblätt',
  // francese
  'feuille', 'tige', 'fleur', 'poil', 'pétale', 'petale', 'sépale', 'sepale', 'glabre', 'velu', 'dent', 'foliol',
  'akène', 'akene', 'stipule',
  // italiano
  'foglie', 'foglia', 'fusto', 'fiori', 'peli', 'petali', 'sepali', 'glabr', 'peloso', 'dentat', 'fogliol', 'achen',
  // spagnolo
  'hoja', 'tallo', 'pelo', 'pétalo', 'sépalo', 'hojuela',
  // inglese
  'leaf', 'leaves', 'stem', 'flower', 'petal', 'sepal', 'hair', 'glabrous', 'hairy', 'pubescent', 'tomentose',
  'leaflet', 'toothed', 'stipule', 'achene', 'ovary', 'calyx', 'corolla', 'stolon',
  // latino
  'folia', 'foliis', 'caulis', 'caule', 'petala', 'sepala', 'glaber', 'pilos', 'tomentos', 'glandulos', 'capsula',
  'descriptio', 'diagn',
];

export function htmlInTesto(html) {
  return String(html || '')
    .replace(/<(script|style|nav|header|footer|noscript)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&#?\w+;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

// Il testo parla davvero di morfologia? (non un indice, non una checklist, non una semplice nota di distribuzione)
export function valutaTestoBotanico(testo) {
  if (!testo || testo.length < 150) return { valido: false, punteggio: 0, motivo: 'testo_troppo_corto' };
  const minuscolo = testo.toLowerCase();
  if ((testo.match(/\.{3,}\s*\d+/g) || []).length >= 3) return { valido: false, punteggio: 0, motivo: 'indice_alfabetico' };

  // quante radici DIVERSE compaiono + quante misure (mm, cm, m)
  const radiciTrovate = RADICI_MORFOLOGICHE.filter((r) => minuscolo.includes(r));
  const misure = (minuscolo.match(/\d+(?:[.,]\d+)?(?:\s?[–-]\s?\d+(?:[.,]\d+)?)?\s?(?:mm|cm|dm)\b/g) || []).length;
  const punteggio = radiciTrovate.length * 2 + Math.min(misure, 3) * 2;

  if (radiciTrovate.length >= 4 || (radiciTrovate.length >= 3 && misure >= 1)) {
    return { valido: true, punteggio, motivo: null };
  }
  // niente morfologia: e' un catalogo se elenca molti nomi, altrimenti e' solo una nota
  const binomiUnici = new Set(testo.match(/\b[A-Z][a-z]{3,}\s+[a-z]{3,}\b/g) || []).size;
  if (binomiUnici > 18) return { valido: false, punteggio, motivo: 'checklist_o_catalogo' };
  return { valido: false, punteggio, motivo: 'nessuna_descrizione_morfologica' };
}

// Dal testo intero della pagina Plazi tiene solo il corpo del trattamento e legge la nota di copyright.
export function estraiCorpo(testo) {
  const t = String(testo || '');
  const marcatore = 'status Show all Treatment';
  const inizio = t.indexOf(marcatore);
  const fineCorpo = t.indexOf('Copyright notice');
  const corpo = t
    .slice(inizio >= 0 ? inizio + marcatore.length : 0, fineCorpo > inizio ? fineCorpo : undefined)
    .trim();
  let licenza = null;
  if (fineCorpo >= 0) {
    licenza = t
      .slice(fineCorpo + 'Copyright notice'.length, fineCorpo + 260)
      .split(/\b(?:See|Cite|Taxon|Treatment)\b/)[0]
      .trim() || null;
  }
  return { corpo, licenza };
}

function attributo(tag, nome) {
  const m = tag.match(new RegExp('\\b' + nome + '="([^"]*)"'));
  return m ? m[1].replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#?\w+;/g, ' ') : '';
}

// Dalla risposta XML della ricerca: solo i "treatment" il cui titolo comincia col nome cercato (e non sono sottospecie/varieta').
function trattamentiDalXml(xml, binomio) {
  const trovati = [];
  const b = binomio.toLowerCase();
  for (const tag of String(xml || '').match(/<document\b[^>]*>/g) || []) {
    const id = attributo(tag, 'id');
    const titolo = attributo(tag, 'docTitle');
    if (!/^[0-9A-Fa-f]{32}$/.test(id) || attributo(tag, 'docType') !== 'treatment') continue;
    if (!titolo.toLowerCase().startsWith(b)) continue;
    if (/\b(subsp|ssp|var)\./i.test(titolo)) continue;
    const docId = attributo(tag, 'docId');
    trovati.push({
      id: /^[0-9A-Fa-f]{32}$/.test(docId) ? docId : id, // il testo si legge con docId
      titolo,
      autori: attributo(tag, 'docAuthor'),
      anno: attributo(tag, 'docDate'),
      doi: attributo(tag, 'docSource'),
      lingua: attributo(tag, 'docLanguage'),
    });
  }
  return trovati;
}

const intestazioni = { 'User-Agent': 'K4Garden/4.0' };

// Restituisce { documenti: [...], log: [...] }. Ogni documento: { docId, titolo, autori, anno, doi, lingua, url, testo }
export async function cercaPlazi(nomeSpecie, massimo = 3) {
  const log = [];
  const binomio = String(nomeSpecie || '').split(/\s+/).slice(0, 2).join(' ');
  const documenti = [];
  if (!binomio) return { documenti, log: ['nome vuoto'], riuscita: false };

  const ricerca =
    'https://tb.plazi.org/GgServer/search?taxonomicName.taxonomicName=' +
    encodeURIComponent(binomio) +
    '&taxonomicName.exactMatch=false&resultFormat=xml';

  // la ricerca puo' essere lenta o occupata: fino a 3 tentativi, anche dopo un timeout
  let risposta = null;
  for (let prova = 0; prova < 3; prova++) {
    try {
      risposta = await fetch(ricerca, { headers: { ...intestazioni, Accept: 'text/xml' }, signal: AbortSignal.timeout(15000) });
      if (risposta.status < 500) break;
      log.push('ricerca HTTP ' + risposta.status + ' (tentativo ' + (prova + 1) + ')');
    } catch (e) {
      log.push('ricerca: ' + e.message + ' (tentativo ' + (prova + 1) + ')');
      risposta = null;
    }
    await new Promise((r) => setTimeout(r, 1500 * (prova + 1)));
  }
  if (!risposta || !risposta.ok) {
    if (risposta) log.push('ricerca HTTP ' + risposta.status);
    return { documenti, log, riuscita: false };
  }

  const trattamenti = trattamentiDalXml(await risposta.text(), binomio).slice(0, massimo);
  log.push(trattamenti.length + ' trattamenti con il titolo giusto');

  const abbreviato = (binomio[0] + '. ' + binomio.split(' ')[1]).toLowerCase();
  for (const t of trattamenti) {
    const indirizzi = [
      'https://treatment.plazi.org/GgServer/xhtml/' + t.id,
      'https://tb.plazi.org/GgServer/xml/' + t.id,
    ];
    let preso = null;
    for (const url of indirizzi) {
      try {
        const h = await fetch(url, { headers: intestazioni, signal: AbortSignal.timeout(12000) });
        if (!h.ok) {
          log.push(t.id + ': HTTP ' + h.status);
          continue;
        }
        const testo = htmlInTesto(await h.text());
        const minuscolo = testo.toLowerCase();
        if ((minuscolo.includes(binomio.toLowerCase()) || minuscolo.includes(abbreviato)) && testo.length >= 150) {
          preso = { url, testo: testo.slice(0, 6000) };
          break;
        }
      } catch (e) {
        log.push(t.id + ': ' + e.message);
      }
    }
    if (preso) {
      const { corpo, licenza } = estraiCorpo(preso.testo);
      // l'indirizzo salvato e' la pagina leggibile del trattamento (non il file XML con cui lo leggiamo)
      documenti.push({ docId: t.id, ...t, url: 'https://treatment.plazi.org/id/' + t.id, corpo, licenza });
    }
    else log.push(t.id + ': testo non utilizzabile');
  }
  // riuscita = la ricerca ha risposto e, se c'erano trattamenti, ne abbiamo letto almeno uno
  return { documenti, log, riuscita: trattamenti.length === 0 || documenti.length > 0 };
}
