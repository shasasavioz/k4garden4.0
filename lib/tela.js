// K4Garden 4.0 - Tela Botanica (eFlore, base bdtfx): la "Description de Coste" (Flore de Coste, 1900-1906: pubblico dominio), in francese.
// Cerca il nome (ricerca stretta), prende la pagina del nome e ne legge la "Description". NON salva niente: lo fa chi chiama.
import { htmlInTesto } from './plazi';

const intestazioni = { 'User-Agent': 'K4Garden/4.0', Accept: 'application/json' };
const MARCATORE = { SUBSPECIES: 'subsp.', VARIETY: 'var.', FORM: 'f.' };

async function scarica(url, ms, intest) {
  let ultima = null;
  for (let prova = 0; prova < 2; prova++) {
    try {
      const r = await fetch(url, { headers: intest, signal: AbortSignal.timeout(ms) });
      if (r.status < 500) return { r };
      ultima = 'HTTP ' + r.status;
    } catch (e) {
      ultima = e.cause?.code || e.message;
    }
    await new Promise((res) => setTimeout(res, 1500));
  }
  return { errore: ultima };
}

const nrm = (x) => String(x || '').toLowerCase().replace(/\b(ssp|subsp)\./g, 'subsp.').replace(/\s+/g, ' ').trim();

// "Festuca ovina duriuscula" + rango SUBSPECIES -> "Festuca ovina subsp. duriuscula"
export function nomePerTela(nome, rango) {
  const parole = String(nome || '').trim().split(/\s+/);
  if (parole.length === 3 && MARCATORE[rango]) return parole[0] + ' ' + parole[1] + ' ' + MARCATORE[rango] + ' ' + parole[2];
  return parole.slice(0, 2).join(' ');
}

// Restituisce { documenti, log, riuscita }
export async function cercaTela(nome, rango) {
  const log = [];
  const documenti = [];
  const cerca = nomePerTela(nome, rango);
  if (!cerca) return { documenti, log: ['nome vuoto'], riuscita: false };

  const r1 = await scarica(
    'https://api.tela-botanica.org/service:eflore:0.1/bdtfx/noms?masque=' + encodeURIComponent(cerca) + '&recherche=stricte&retour.format=json',
    10000,
    intestazioni
  );
  if (r1.errore) {
    log.push('ricerca: ' + r1.errore);
    return { documenti, log, riuscita: false };
  }
  if (r1.r.status === 404) {
    log.push('nome assente da Tela Botanica');
    return { documenti, log, riuscita: true }; // la ricerca ha risposto: semplicemente non c'è
  }
  if (!r1.r.ok) {
    log.push('ricerca: HTTP ' + r1.r.status);
    return { documenti, log, riuscita: false };
  }
  let j;
  try {
    j = await r1.r.json();
  } catch (e) {
    log.push('ricerca: risposta non leggibile');
    return { documenti, log, riuscita: false };
  }
  const voci = Object.entries(j.resultat || {}).map(([id, v]) => ({ id, nome: String(v.nom_sci || ''), retenu: v.retenu === 'true' || v.retenu === true }));
  const esatte = voci.filter((v) => nrm(v.nome) === nrm(cerca));
  const scelta = esatte.find((v) => v.retenu) || esatte[0];
  if (!scelta) {
    log.push('nessun nome esatto per «' + cerca + '» (' + voci.length + ' risultati)');
    return { documenti, log, riuscita: true };
  }

  const url = 'https://www.tela-botanica.org/bdtfx-nn-' + scelta.id + '-synthese';
  const r2 = await scarica(url, 12000, { 'User-Agent': 'Mozilla/5.0 (compatible; K4Garden/4.0)', Accept: 'text/html' });
  if (r2.errore || !r2.r.ok) {
    log.push('pagina: ' + (r2.errore || 'HTTP ' + r2.r.status));
    return { documenti, log, riuscita: false };
  }
  const testo = htmlInTesto(await r2.r.text());
  const i = testo.indexOf('Description de ');
  if (i < 0) {
    log.push('la pagina non ha una "Description"');
    return { documenti, log, riuscita: true };
  }
  const f = testo.indexOf('Voir +/Compl', i);
  const corpo = testo.slice(i, f > i ? f : i + 2500).slice(0, 3000);
  if (corpo.length < 120) {
    log.push('descrizione troppo corta');
    return { documenti, log, riuscita: true };
  }

  documenti.push({
    docId: 'bdtfx-' + scelta.id,
    titolo: cerca + ' · Description de Coste (Tela Botanica)',
    autori: '',
    anno: '',
    url,
    lingua: 'fr',
    corpo,
    licenza: 'pubblico dominio (Flore de Coste, 1900-1906)',
  });
  return { documenti, log, riuscita: true };
}
