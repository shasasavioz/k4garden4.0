// K4Garden 4.0 - POWO (Plants of the World Online, Kew): descrizioni delle flore che Kew conserva
// (Flora Zambesiaca, Flora of Tropical East Africa, Flora of Somalia...). Interfaccia dati di POWO, solo powo.science.kew.org.
// Ogni flora ha la sua licenza (es. Flora Zambesiaca: CC BY-NC-SA): il nome della flora e la licenza restano nel titolo.
// NON salva niente: lo fa chi chiama. Restituisce { documenti, log, riuscita }.

const BASE = 'https://powo.science.kew.org/api/2';
const intestazioni = { 'User-Agent': 'Mozilla/5.0 (compatible; K4Garden/4.0)', Accept: 'application/json' };

async function leggiJson(url, ms = 12000) {
  let ultima = null;
  for (let prova = 0; prova < 2; prova++) {
    try {
      const r = await fetch(url, { headers: intestazioni, signal: AbortSignal.timeout(ms) });
      if (r.status === 404) return { nonTrovato: true };
      if (r.status < 500) return r.ok ? { json: await r.json() } : { errore: 'HTTP ' + r.status };
      ultima = 'HTTP ' + r.status;
    } catch (e) {
      ultima = e.cause?.code || e.message;
    }
    await new Promise((res) => setTimeout(res, 1500));
  }
  return { errore: ultima };
}

// Dai risultati di ricerca sceglie la specie giusta: stesso binomio, di preferenza stesso autore, di preferenza nome accettato
export function sceltaPowo(risultati, binomio, autore) {
  const b = String(binomio).toLowerCase();
  const a = String(autore || '').toLowerCase().replace(/[()]/g, '').split(/\s+/)[0].replace(/[^a-zà-ÿ]/g, '').slice(0, 4);
  const buoni = (risultati || []).filter((x) => String(x.name || '').toLowerCase() === b && x.fqId);
  const punti = (x) => (a && String(x.author || '').toLowerCase().replace(/[^a-zà-ÿ]/g, '').includes(a) ? 2 : 0) + (x.accepted ? 1 : 0);
  return buoni.sort((x, y) => punti(y) - punti(x))[0] || null;
}

// Dal JSON delle descrizioni (la forma esatta puo' variare) raccoglie i testi: { flora, testo, licenza }
export function testiDaDescrizioni(descrizioni) {
  const fuori = [];
  const visita = (x, flora, licenza) => {
    if (typeof x === 'string') {
      const t = x.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
      if (t.length >= 80) fuori.push({ flora: flora || 'Kew', testo: t, licenza: licenza || null });
    } else if (Array.isArray(x)) {
      x.forEach((y) => visita(y, flora, licenza));
    } else if (x && typeof x === 'object') {
      const f = x.source || x.sourceName || x.title || x.flora || x.name || flora;
      const l = x.license || x.licence || licenza;
      for (const [k, v] of Object.entries(x)) {
        if (['source', 'sourceName', 'title', 'flora', 'name', 'license', 'licence', 'citation', 'url'].includes(k) && typeof v === 'string') continue;
        // se la flora non e' indicata altrove, la chiave stessa puo' essere il suo nome ("Flora Zambesiaca": {...})
        const nomeChiave = /^(description|descriptions|text|content|body|value)$/i.test(k) || /^\d+$/.test(k) ? null : k;
        visita(v, typeof f === 'string' ? f : flora || nomeChiave, typeof l === 'string' ? l : licenza);
      }
    }
  };
  visita(descrizioni, null, null);
  return fuori;
}

export async function cercaPowo(nomeSpecie, autore) {
  const log = [];
  const documenti = [];
  const binomio = String(nomeSpecie || '').split(/\s+/).slice(0, 2).join(' ');
  if (!binomio) return { documenti, log: ['nome vuoto'], riuscita: false };

  const rs = await leggiJson(BASE + '/search?q=' + encodeURIComponent(binomio) + '&f=species_f');
  if (rs.errore) {
    log.push('ricerca: ' + rs.errore);
    return { documenti, log, riuscita: false };
  }
  const scelto = sceltaPowo(rs.json?.results, binomio, autore);
  if (!scelto) {
    log.push('nessuna voce POWO con il nome «' + binomio + '»');
    return { documenti, log, riuscita: true };
  }

  const rt = await leggiJson(BASE + '/taxon/' + encodeURIComponent(scelto.fqId) + '?fields=descriptions');
  if (rt.errore) {
    log.push('taxon ' + scelto.fqId + ': ' + rt.errore);
    return { documenti, log, riuscita: false };
  }
  const descr = rt.json?.descriptions;
  if (!descr || (Array.isArray(descr) && !descr.length) || (typeof descr === 'object' && !Object.keys(descr).length)) {
    log.push(scelto.fqId + ': nessuna descrizione in POWO (campi: ' + Object.keys(rt.json || {}).join(',') + ')');
    return { documenti, log, riuscita: true };
  }
  const testi = testiDaDescrizioni(descr);
  if (!testi.length) {
    log.push(scelto.fqId + ': descrizioni presenti ma senza testo leggibile (forma: ' + JSON.stringify(descr).slice(0, 200) + ')');
    return { documenti, log, riuscita: true };
  }
  const url = 'https://powo.science.kew.org/taxon/' + scelto.fqId;
  testi.slice(0, 4).forEach((t, i) => {
    documenti.push({
      docId: scelto.fqId + '#' + i,
      titolo: binomio + ' · ' + t.flora + ' (letta tramite POWO, Kew)',
      autori: '',
      anno: '',
      url,
      lingua: 'en',
      corpo: t.testo.slice(0, 6000),
      licenza: t.licenza || 'da verificare: ogni flora in POWO ha la sua licenza (es. Flora Zambesiaca CC BY-NC-SA)',
    });
  });
  return { documenti, log, riuscita: true };
}
