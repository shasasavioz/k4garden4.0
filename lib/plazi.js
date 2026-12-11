// K4Garden 4.0 - Plazi TreatmentBank: trattamenti botanici pubblicati (flore e revisioni).
// Cerca i trattamenti di una specie e ne legge il testo. NON salva niente: lo fa chi chiama.

const PAROLE_MORFOLOGICHE = [
  'calyx', 'corolla', 'folia', 'foliis', 'caulis', 'caule', 'petala', 'sepala',
  'glaber', 'glabra', 'pilosus', 'tomentosus', 'glandulosus', 'capsula', 'achenium',
  'leaves', 'stem', 'petals', 'sepals', 'glabrous', 'hairy', 'pubescent', 'ovary',
  'blätter', 'stängel', 'kelch', 'krone', 'kapsel', 'behaart', 'kahl', 'mm', 'cm',
  'diagn.', 'descriptio',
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

// Il testo parla davvero di morfologia? (non un indice, non una checklist)
export function valutaTestoBotanico(testo) {
  if (!testo || testo.length < 150) return { valido: false, punteggio: 0, motivo: 'testo_troppo_corto' };
  const minuscolo = testo.toLowerCase();
  if ((testo.match(/\.{3,}\s*\d+/g) || []).length >= 3) return { valido: false, punteggio: 0, motivo: 'indice_alfabetico' };
  let punteggio = 0;
  for (const parola of PAROLE_MORFOLOGICHE) {
    if (minuscolo.includes(parola)) punteggio += 2;
  }
  const binomiUnici = new Set(testo.match(/\b[A-Z][a-z]{3,}\s+[a-z]{3,}\b/g) || []).size;
  if (binomiUnici > 18 && punteggio < 8) return { valido: false, punteggio, motivo: 'checklist_o_catalogo' };
  if (punteggio < 6) return { valido: false, punteggio, motivo: 'nessuna_descrizione_morfologica' };
  return { valido: true, punteggio, motivo: null };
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
  if (!binomio) return { documenti, log: ['nome vuoto'] };

  const ricerca =
    'https://tb.plazi.org/GgServer/search?taxonomicName.taxonomicName=' +
    encodeURIComponent(binomio) +
    '&taxonomicName.exactMatch=false&resultFormat=xml';

  let risposta;
  for (let prova = 0; prova < 3; prova++) {
    risposta = await fetch(ricerca, { headers: { ...intestazioni, Accept: 'text/xml' }, signal: AbortSignal.timeout(10000) });
    if (risposta.status < 500) break;
    await new Promise((r) => setTimeout(r, 1500 * (prova + 1))); // Plazi occupato: riprovo
  }
  if (!risposta.ok) {
    log.push('ricerca HTTP ' + risposta.status);
    return { documenti, log };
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
    if (preso) documenti.push({ docId: t.id, ...t, ...preso });
    else log.push(t.id + ': testo non utilizzabile');
  }
  return { documenti, log };
}
