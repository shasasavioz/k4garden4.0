// K4Garden 4.0 - nomi usati "auct." / "sensu" / "misapplied" nelle checklist che GBIF raccoglie (la ricerca "vecchia" di GBIF, non COL XR).
// Come nella 2.0: GBIF /species?name=... dà UNA RIGA PER OGNI CHECKLIST in cui il nome compare. Le checklist minori non creano mai la scheda
// (COL XR decide sempre): servono solo a segnalare "questo nome auct. porta a questa specie" oppure, se la checklist non lo dice, "irrisolto".
const GBIF = 'https://api.gbif.org/v1';
const BACKBONE_KEY = 'f382f0ce-323a-4091-bb9f-add557f3a9a2'; // WCVP (Kew), copia in GBIF (il vecchio Backbone è fermo al 2023)

const MOTIVI = {
  DOUBTFUL: 'Nome di posizione dubbia: la fonte non lo collega a nessun nome accettato.',
  MISAPPLIED: 'Nome applicato erroneamente (auct.): non corrisponde alla specie a cui viene attribuito.',
  PROPARTE_SYNONYM: 'Sinonimo parziale: la fonte non indica un unico nome accettato.',
  SYNONYM: 'Sinonimo senza nome accettato indicato dalla fonte.',
};

function binomio(s) {
  if (!s) return null;
  const parole = String(s).replace(/×/g, ' ').trim().split(/\s+/).filter((p) => p && p.toLowerCase() !== 'x');
  if (parole.length < 2) return null;
  if (!/^[a-zà-ÿ]/.test(parole[1])) return null; // "Taraxacum F.H.Wigg." è un genere con autore, non una specie
  return parole[0] + ' ' + parole[1];
}

function autoreDa(s) {
  if (!s) return null;
  const parole = String(s).replace(/×/g, ' ').trim().split(/\s+/).filter((p) => p && p.toLowerCase() !== 'x');
  const resto = parole.slice(2).join(' ').trim();
  if (/^[,\s]*\d{4}$/.test(resto)) return null;
  return resto || null;
}

const SOTTORANGO = /^\S+\s+\S+\s+(subsp|ssp|var|subvar|f|forma)\.?\s/i;
const PREFISSI_AUTORE = new Set(['de', 'del', 'della', 'di', 'da', 'dos', 'das', 'du', 'la', 'le', 'van', 'von', 'der', 'den', 'ter', 'ex', 'et', 'in', 'af', 'zu', 'y', 'bis']);
function eInfraspecifica(s) {
  if (!s) return false;
  if (SOTTORANGO.test(s)) return true;
  const p = String(s).replace(/×/g, ' ').trim().split(/\s+/).filter((w) => w && w.toLowerCase() !== 'x');
  return p.length >= 3 && /^[a-z][a-z-]+$/.test(p[2]) && !PREFISSI_AUTORE.has(p[2]);
}

function estraiSensu(r) {
  const da = (t) => {
    const m = String(t || '').match(/(auct\b.*|sensu\b.*)$/i);
    return m ? m[1].trim() : null;
  };
  return da(r.authorship) || da(String(r.scientificName || '').replace(r.canonicalName || '', '')) || 'auct.';
}

// righe di GBIF (/species?name=) -> { segnalazioni:[{binomio, autore, nome_usato, sensu[], fonti[]}], irrisolti:[{nome, sensu, motivo}] }
// titoloDataset: funzione (datasetKey) => titolo della checklist
export function segnalazioniDaRighe(righe, titoloDataset = (k) => k) {
  const perCorretto = new Map();
  const senza = new Map();
  for (const r of righe) {
    if (r.rank && r.rank !== 'SPECIES') continue;
    const stato = r.taxonomicStatus;
    const haAuct = stato === 'MISAPPLIED' || /\bauct\b|\bsensu\b/i.test(r.authorship || '') || /\bauct\b/i.test(r.scientificName || '');
    if (!haAuct) continue;
    const usato = binomio(r.canonicalName);
    if (!usato) continue;
    const sensu = estraiSensu(r);
    const fonte = titoloDataset(r.datasetKey);
    const accettato = r.accepted || null;

    if (!accettato) {
      const k = usato.toLowerCase() + '|' + sensu.toLowerCase();
      if (!senza.has(k)) senza.set(k, { nome: usato, sensu, fonti: new Set() });
      senza.get(k).fonti.add(fonte);
      continue;
    }
    if (eInfraspecifica(accettato)) continue; // riferito a una sottospecie: fuori scopo
    const corretto = binomio(accettato);
    if (!corretto) {
      const kg = usato.toLowerCase() + '|genere|' + accettato.toLowerCase();
      if (!senza.has(kg)) senza.set(kg, { nome: usato, sensu: sensu + ', riferito al genere ' + accettato, fonti: new Set() });
      senza.get(kg).fonti.add(fonte);
      continue;
    }
    if (corretto.toLowerCase() === usato.toLowerCase()) continue;
    const k = corretto.toLowerCase();
    if (!perCorretto.has(k)) perCorretto.set(k, { binomio: corretto, autore: autoreDa(accettato) || '', nome_usato: usato, sensu: new Set(), fonti: new Set() });
    perCorretto.get(k).sensu.add(sensu);
    perCorretto.get(k).fonti.add(fonte);
  }
  return {
    segnalazioni: [...perCorretto.values()].map((v) => ({ ...v, sensu: [...v.sensu], fonti: [...v.fonti] })),
    irrisolti: [...senza.values()].map((v) => ({
      nome: v.nome,
      sensu: v.sensu,
      fonti: [...v.fonti],
      motivo: 'Segnalato come «' + v.nome + ' ' + v.sensu + '» da ' + [...v.fonti].slice(0, 4).join('; ') + ': la checklist non indica a quale specie corrisponda.',
    })),
  };
}

// Nomi con autore che GBIF Backbone conosce ma NON assegna a nessuna specie accettata (le "irrisolte"): es. «Potentilla glandulosa Boulay»
export function nonAssegnatiDaRighe(righe, binomioCercato) {
  const chiave = String(binomioCercato || '').toLowerCase();
  const visti = new Map();
  for (const r of righe) {
    if (r.datasetKey !== BACKBONE_KEY) continue;
    if (r.rank && r.rank !== 'SPECIES') continue;
    if (r.taxonomicStatus === 'ACCEPTED' || r.accepted || r.acceptedKey) continue;
    if (/\bauct\b|\bsensu\b/i.test((r.authorship || '') + ' ' + (r.scientificName || ''))) continue; // quelle sono le auct.
    if (String(r.canonicalName || '').toLowerCase() !== chiave) continue;
    const k = r.scientificName + '|' + r.taxonomicStatus;
    if (visti.has(k)) continue;
    visti.set(k, {
      nome: r.canonicalName,
      autore: r.authorship || null,
      stato: r.taxonomicStatus || null,
      motivo: MOTIVI[r.taxonomicStatus] || 'Non risolto: la fonte non indica un nome accettato.',
      pubblicazione: String(r.publishedIn || '').replace(/^(.{10,}?), \1/, '$1') || null,
      fonte: 'WCVP (Kew)',
    });
  }
  return [...visti.values()];
}

// Altre specie a cui GBIF Backbone porta un nome con lo stesso binomio ma autore diverso (omonimi): es. «Potentilla glandulosa (R.Keller ex Siegfr.) Th.Wolf»
// è sinonimo di Potentilla brauneana. Servono per proporre anche quelle schede (poi è COL XR a decidere).
export function candidatiOmonimiDaRighe(righe, binomioCercato) {
  const chiave = String(binomioCercato || '').toLowerCase();
  const per = new Map();
  for (const r of righe) {
    if (r.datasetKey !== BACKBONE_KEY) continue;
    if (r.rank && r.rank !== 'SPECIES') continue;
    if (!r.accepted || r.taxonomicStatus === 'ACCEPTED') continue;
    if (/\bauct\b|\bsensu\b/i.test((r.authorship || '') + ' ' + (r.scientificName || '')) || r.taxonomicStatus === 'MISAPPLIED') continue;
    if (String(r.canonicalName || '').toLowerCase() !== chiave) continue;
    if (eInfraspecifica(r.accepted) || !binomio(r.accepted)) continue;
    const k = binomio(r.accepted).toLowerCase();
    if (k === chiave) continue; // un nome che porta a se stesso non è un'altra specie
    if (!per.has(k)) per.set(k, { accettato: r.accepted, etichette: new Set() });
    per.get(k).etichette.add(r.scientificName + ' (sinonimo secondo WCVP (Kew))');
  }
  return [...per.values()].map((v) => ({ accettato: v.accettato, etichette: [...v.etichette] }));
}

// ---- PILASTRI: WFO e WCVP (i dati di POWO/Kew) letti dalle righe di GBIF, senza altri siti ----
// Dicono come queste liste trattano il nome cercato (accettato / sinonimo di quale specie). Propongono, COL XR decide.
const PILASTRI = /world flora online|\bwfo\b|world checklist of vascular plants|\bwcvp\b|plants of the world|\bpowo\b/i;
const titoliCache = new Map();

export function pareriPilastri(righe, binomioCercato, titolo = (k) => k) {
  const chiave = String(binomioCercato || '').toLowerCase();
  const visti = new Set();
  const out = [];
  for (const r of righe) {
    if (r.rank && r.rank !== 'SPECIES') continue;
    if (String(r.canonicalName || '').toLowerCase() !== chiave) continue;
    if (r.taxonomicStatus === 'MISAPPLIED' || /\bauct\b|\bsensu\b/i.test((r.authorship || '') + ' ' + (r.scientificName || ''))) continue;
    const fonte = titolo(r.datasetKey);
    if (!PILASTRI.test(fonte)) continue;
    const accettato = r.taxonomicStatus === 'ACCEPTED' ? null : r.accepted || null;
    if (r.taxonomicStatus !== 'ACCEPTED' && !accettato) continue; // senza specie di arrivo non è un parere utile
    if (accettato && (eInfraspecifica(accettato) || !binomio(accettato))) continue;
    if (accettato && binomio(accettato).toLowerCase() === chiave) continue; // porta a se stesso: non è un parere
    const k = fonte + '|' + r.scientificName + '|' + (accettato || '');
    if (visti.has(k)) continue;
    visti.add(k);
    out.push({
      fonte: /world flora online|wfo/i.test(fonte) ? 'WFO' : 'POWO / WCVP',
      nome: r.scientificName,
      autore: r.authorship || '',
      stato: r.taxonomicStatus === 'ACCEPTED' ? 'ACCEPTED' : 'SYNONYM',
      accettato,
    });
  }
  return out;
}

// i sinonimi dei pilastri portano a specie che vanno proposte come schede (le risolve poi COL XR)
export function candidatiDaPareri(pareri) {
  const per = new Map();
  for (const p of pareri) {
    if (p.stato !== 'SYNONYM' || !p.accettato) continue;
    const k = binomio(p.accettato).toLowerCase();
    if (!per.has(k)) per.set(k, { accettato: p.accettato, etichette: new Set() });
    per.get(k).etichette.add(p.nome + ' (sinonimo secondo ' + p.fonte + ')');
  }
  return [...per.values()].map((v) => ({ accettato: v.accettato, etichette: [...v.etichette] }));
}

export function unisciCandidati(...liste) {
  const per = new Map();
  for (const lista of liste) {
    for (const c of lista || []) {
      const k = String(binomio(c.accettato) || c.accettato).toLowerCase();
      if (!per.has(k)) per.set(k, { accettato: c.accettato, etichette: [...c.etichette] });
      else per.get(k).etichette = [...new Set([...per.get(k).etichette, ...c.etichette])];
    }
  }
  return [...per.values()];
}

// ---- AREALE da WCVP (Kew / POWO), letto da GBIF: nativo e introdotto. Mai scritto dall'AI. ----
const WCVP = /world checklist of vascular plants|\bwcvp\b/i;
const coreAutore = (a) => String(a || '').toLowerCase().replace(/\(.*?\)/g, '').replace(/[^a-zà-ÿ]/g, '');

// la riga WCVP "accettata" di questa specie (stesso autore, se lo conosciamo)
export function rigaWcvp(righe, binomioCercato, autore, titolo) {
  const chiave = String(binomioCercato || '').toLowerCase();
  const adatte = righe.filter(
    (r) => r.taxonomicStatus === 'ACCEPTED' && (!r.rank || r.rank === 'SPECIES') && String(r.canonicalName || '').toLowerCase() === chiave && WCVP.test(titolo(r.datasetKey))
  );
  if (!adatte.length) return null;
  return adatte.find((r) => autore && coreAutore(r.authorship) === coreAutore(autore)) || (adatte.length === 1 ? adatte[0] : null);
}

// testo di distribuzione di WCVP ("Arizona; California; Italy (INTRODUCED)") -> { nativo, introdotto }
export function arealeDaTesto(testo) {
  const luoghi = String(testo || '').split(';').map((x) => x.trim()).filter(Boolean);
  const introdotti = luoghi.filter((x) => /\(INTRODUCED\)/i.test(x)).map((x) => x.replace(/\s*\(INTRODUCED\)/i, ''));
  const nativi = luoghi.filter((x) => !/\(INTRODUCED\)/i.test(x));
  if (!nativi.length && !introdotti.length) return null;
  return { nativo: nativi.join('; ') || null, introdotto: introdotti.join('; ') || null, fonte: 'WCVP' };
}

async function arealeWcvp(usageKey) {
  try {
    const r = await fetch(GBIF + '/species/' + usageKey + '/descriptions?limit=50', { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(10000) });
    if (r.ok) {
      const d = ((await r.json()).results || []).find((x) => /^distribution/i.test(String(x.type || '')) && x.description);
      const a = d && arealeDaTesto(d.description);
      if (a) return a;
    }
    const r2 = await fetch(GBIF + '/species/' + usageKey + '/distributions?limit=300', { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(10000) });
    if (!r2.ok) return null;
    const luoghi = ((await r2.json()).results || []).filter((x) => x.locality || x.locationId);
    const nome = (x) => x.locality || x.locationId;
    const nativi = luoghi.filter((x) => !/introduced|invasive|naturali[sz]ed/i.test(x.establishmentMeans || '')).map(nome);
    const introdotti = luoghi.filter((x) => /introduced|invasive|naturali[sz]ed/i.test(x.establishmentMeans || '')).map(nome);
    return nativi.length || introdotti.length ? { nativo: nativi.join('; ') || null, introdotto: introdotti.join('; ') || null, fonte: 'WCVP' } : null;
  } catch (e) {
    return null;
  }
}

// Una richiesta a GBIF per il binomio (tutte le checklist), più i titoli delle checklist che servono. Non lancia.
export async function auctDaGBIF(binomioCercato, autoreCercato = null) {
  try {
    const r = await fetch(GBIF + '/species?name=' + encodeURIComponent(binomioCercato) + '&limit=1000', { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(15000) });
    if (!r.ok) throw new Error('GBIF HTTP ' + r.status);
    const righe = (await r.json()).results || [];
    const chiavi = new Set();
    for (const x of righe) {
      const haAuct = x.taxonomicStatus === 'MISAPPLIED' || /\bauct\b|\bsensu\b/i.test(x.authorship || '') || /\bauct\b/i.test(x.scientificName || '');
      if (haAuct && x.datasetKey) chiavi.add(x.datasetKey);
      if (x.datasetKey && x.rank === 'SPECIES' && String(x.canonicalName || '').toLowerCase() === String(binomioCercato).toLowerCase()) chiavi.add(x.datasetKey);
    }
    const titoli = new Map();
    await Promise.all(
      [...chiavi].slice(0, 60).map(async (k) => {
        if (titoliCache.has(k)) return titoli.set(k, titoliCache.get(k));
        try {
          const d = await fetch(GBIF + '/dataset/' + k, { signal: AbortSignal.timeout(8000) });
          const t = d.ok ? (await d.json()).title || k : k;
          titoli.set(k, t);
          if (d.ok) titoliCache.set(k, t);
        } catch (e) {
          titoli.set(k, k);
        }
      })
    );
    const titolo = (k) => titoli.get(k) || k;
    const pareri = pareriPilastri(righe, binomioCercato, titolo);
    let areale = null;
    if (autoreCercato !== null) {
      const w = rigaWcvp(righe, binomioCercato, autoreCercato, titolo);
      if (w?.key) areale = await arealeWcvp(w.key);
    }
    return {
      areale,
      ...segnalazioniDaRighe(righe, titolo),
      nonAssegnati: nonAssegnatiDaRighe(righe, binomioCercato),
      candidatiOmonimi: unisciCandidati(candidatiOmonimiDaRighe(righe, binomioCercato), candidatiDaPareri(pareri)),
      pareri,
      errore: null,
    };
  } catch (e) {
    return { segnalazioni: [], irrisolti: [], nonAssegnati: [], candidatiOmonimi: [], pareri: [], errore: e.message };
  }
}

// unisce le segnalazioni di fonti diverse (GBIF, Dryades): stessa specie di arrivo = una voce sola, con tutte le fonti
export function unisciAuct(...liste) {
  const per = new Map();
  for (const lista of liste) {
    for (const s of lista || []) {
      const k = s.binomio.toLowerCase();
      if (!per.has(k)) per.set(k, { ...s, sensu: [...s.sensu], fonti: [...(s.fonti || [])] });
      else {
        const v = per.get(k);
        v.sensu = [...new Set([...v.sensu, ...s.sensu])];
        v.fonti = [...new Set([...v.fonti, ...(s.fonti || [])])];
        if (!v.autore && s.autore) v.autore = s.autore;
      }
    }
  }
  return [...per.values()];
}
