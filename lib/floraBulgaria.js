// K4Garden 4.0 - Flora della Bulgaria: Stoyanov K., Raycheva Ts., Cheshmedzhiev I. (2021), "Определител на местни и чужди висши растения в България".
// I dati stanno nella tabella "flora_bulgaria" (si carica una volta con scripts/carica-flora-bulgaria.js dal file dati/flora-bulgaria.jsonl).
// Per ogni specie: il PERCORSO nella chiave di determinazione (lette a ritroso, righe identiche al libro) e la VOCE descrittiva, in bulgaro.
// Opera con diritto d'autore: si usano solo i FATTI (l'estrattore li traduce in italiano); il testo intero non va mostrato.
// Regola per sottospecie/varieta': si cerca SOLO il nome infraspecifico (mai i dati della specie).
import { supabaseServer } from './supabase-server';
import { GLOSSARIO_BG } from './glossarioBg';

const norm = (s) => String(s || '').toLowerCase().replace(/\bssp\.?\s/g, 'subsp. ').replace(/\s+/g, ' ').trim();
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const TITOLO = 'Определител на местни и чужди висши растения в България (Stoyanov, Raycheva, Cheshmedzhiev, 2021)';

// abbreviazioni del libro che compaiono nel testo, con il loro significato
export function glossarioPer(testo) {
  const trovate = [];
  for (const [a, sig] of Object.entries(GLOSSARIO_BG)) {
    if (a.length < 2) continue;
    if (new RegExp('(^|[\\s(,;])' + esc(a) + '(?=[\\s,;).]|$)', 'iu').test(testo)) trovate.push([a, sig]);
  }
  return trovate.sort((x, y) => y[0].length - x[0].length).slice(0, 45);
}

export function componiTesto(r, nomeCercato) {
  const righe = [];
  righe.push('Flora della Bulgaria (testo originale in bulgaro; le abbreviazioni sono sciolte in fondo).');
  if (Array.isArray(r.chiave) && r.chiave.length) {
    righe.push('Percorso nella chiave di determinazione fino a ' + r.nome + ' (righe del libro, nell\'ordine):');
    r.chiave.forEach((l, i) => righe.push((i + 1) + ') ' + l + '.'));
  }
  righe.push('Voce della specie: ' + r.voce);
  const corpo = righe.join('\n');
  const g = glossarioPer(corpo);
  return g.length ? corpo + '\nAbbreviazioni: ' + g.map(([a, s]) => a + ' = ' + s).join('; ') + '.' : corpo;
}

// nome del taxon (+ sinonimi cercabili di COL XR) -> documenti. NON salva niente.
export async function cercaFloraBulgaria(nome, rango, sinonimi = []) {
  const log = [];
  const principale = norm(nome);
  const infra = principale.split(' ').length >= 3;
  const nomi = [principale];
  for (const s of sinonimi || []) {
    if (!s || !s.cercabile) continue;
    const n = norm(s.nome);
    // una sottospecie cerca solo nomi infraspecifici; una specie solo nomi di specie
    if (n && n.includes(' ') && (n.split(' ').length >= 3) === infra && !nomi.includes(n)) nomi.push(n);
  }
  const { data, error } = await supabaseServer.from('flora_bulgaria').select('id, nome, voce, chiave').in('nome_chiave', nomi.slice(0, 40));
  if (error) {
    // tabella non ancora creata o database non raggiungibile: non e' un "nessun testo"
    return { documenti: [], log: ['flora_bulgaria: ' + error.message], riuscita: false };
  }
  const documenti = (data || []).slice(0, 3).map((r) => ({
    docId: 'bg-' + r.id,
    titolo: TITOLO + (norm(r.nome) !== principale ? ', sotto il nome «' + r.nome + '»' : ''),
    autori: '',
    anno: '',
    url: 'https://www.researchgate.net/publication/356812455',
    lingua: 'bg',
    corpo: componiTesto(r),
    licenza: 'opera del 2021: possibile diritto d\'autore, si usano solo i fatti',
    valido: true, // la valutazione automatica (parole di morfologia) non conosce il bulgaro
    punteggio: r.chiave && r.chiave.length ? 14 : 8,
  }));
  log.push(documenti.length ? documenti.length + ' voci trovate nella flora bulgara' : 'non c\'e\' nella flora bulgara');
  return { documenti, log, riuscita: true };
}
