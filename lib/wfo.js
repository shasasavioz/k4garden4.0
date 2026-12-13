// K4Garden 4.0 - World Flora Online (solo www.worldfloraonline.org).
// Cerca la pagina della specie e ne legge la parte descrittiva. NON salva niente: lo fa chi chiama.

import { htmlInTesto } from './plazi';

const intestazioni = { 'User-Agent': 'Mozilla/5.0 (compatible; K4Garden/4.0)', Accept: 'text/html' };

async function scarica(url, ms = 12000) {
  let ultima = null;
  for (let prova = 0; prova < 2; prova++) {
    try {
      const r = await fetch(url, { headers: intestazioni, signal: AbortSignal.timeout(ms) });
      if (r.status < 500) return { r };
      ultima = 'HTTP ' + r.status;
    } catch (e) {
      ultima = e.cause?.code || e.message;
    }
    await new Promise((res) => setTimeout(res, 1500));
  }
  return { errore: ultima };
}

// Dalla pagina dei risultati sceglie il taxon giusto: il testo vicino al link deve contenere il binomio
// (e, se lo conosciamo, l'autore). Cosi' non si prende per sbaglio un'altra specie.
export function sceltaWfoId(html, binomio, autore) {
  return sceltaWfoIds(html, binomio, autore)[0] || null;
}

// Come sopra, ma restituisce TUTTI i risultati col nome giusto (al massimo 4), prima quelli con l'autore: il primo puo' essere una pagina di sinonimo senza descrizione.
export function sceltaWfoIds(html, binomio, autore) {
  const b = binomio.toLowerCase();
  // dell'autore si confrontano solo le prime 4 lettere ("Hook.fil." e "Hook.f." sono lo stesso autore)
  const a = String(autore || '').toLowerCase().replace(/[()]/g, '').split(/\s+/)[0].replace(/[^a-zà-ÿ]/g, '').slice(0, 4) || '';
  const visti = new Set();
  const candidati = [];
  const pagina = String(html);
  for (const m of pagina.matchAll(/\/taxon\/(wfo-\d{10})/gi)) {
    const id = m[1].toLowerCase();
    if (visti.has(id)) continue;
    visti.add(id);
    // il testo di QUESTO risultato: dal link fino al link successivo (al massimo 400 caratteri)
    const dopo = pagina.indexOf('/taxon/wfo-', m.index + 10);
    const fine = dopo > 0 ? Math.min(dopo, m.index + 400) : m.index + 400;
    const attorno = htmlInTesto(pagina.slice(m.index, fine)).toLowerCase();
    if (attorno.includes(b)) candidati.push({ id, conAutore: !!a && attorno.replace(/[^a-zà-ÿ\s]/g, '').includes(a) });
  }
  return [...candidati.filter((c) => c.conAutore), ...candidati.filter((c) => !c.conAutore)].map((c) => c.id).slice(0, 4);
}

// Restituisce { documenti, log, riuscita }
export async function cercaWfo(nomeSpecie, autore) {
  const log = [];
  const documenti = [];
  const binomio = String(nomeSpecie || '').split(/\s+/).slice(0, 2).join(' ');
  if (!binomio) return { documenti, log: ['nome vuoto'], riuscita: false };

  const r1 = await scarica('https://www.worldfloraonline.org/search?query=' + encodeURIComponent(binomio));
  if (r1.errore || !r1.r.ok) {
    log.push('ricerca: ' + (r1.errore || 'HTTP ' + r1.r.status));
    return { documenti, log, riuscita: false };
  }
  const ids = sceltaWfoIds(await r1.r.text(), binomio, autore);
  if (!ids.length) {
    log.push('nessuna pagina WFO con il nome «' + binomio + '»');
    return { documenti, log, riuscita: true }; // la ricerca ha risposto: semplicemente non c'e'
  }

  // si prova una pagina dopo l'altra finche' una ha la parte descrittiva (la prima puo' essere un sinonimo)
  let almenoUnaLetta = false;
  for (const id of ids) {
    const url = 'https://www.worldfloraonline.org/taxon/' + id;
    const r2 = await scarica(url);
    if (r2.errore || !r2.r.ok) {
      log.push('pagina ' + id + ': ' + (r2.errore || 'HTTP ' + r2.r.status));
      continue;
    }
    almenoUnaLetta = true;
    const testo = htmlInTesto(await r2.r.text());
    if (!testo.toLowerCase().includes(binomio.toLowerCase())) {
      log.push(id + ': la pagina non nomina ' + binomio);
      continue;
    }
    const inizio = testo.search(/Local Descriptions|General Information|Morphology|Description/i);
    if (inizio < 0) {
      log.push(id + ': nessuna sezione descrittiva (provo il risultato successivo)');
      continue;
    }

    const corpo = testo.slice(inizio, inizio + 6000);
    const flora = /Flora Helvetica/i.test(corpo) ? 'Flora Helvetica (letta tramite World Flora Online)' : 'World Flora Online';
    documenti.push({
      docId: id,
      titolo: binomio + ' · ' + flora,
      autori: '',
      anno: '',
      url,
      lingua: null,
      corpo,
      licenza: 'contenuto di terzi riportato da WFO: verificare la licenza della fonte originale',
    });
    break;
  }
  return { documenti, log, riuscita: almenoUnaLetta };
}
