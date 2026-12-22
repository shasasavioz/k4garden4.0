// K4Garden 4.0 - verdetto di GBIF / Catalogue of Life XR (v2).
// "Le checklist propongono, COL XR decide."

const CHECKLIST_COL_XR = '7ddf754f-d193-4cc9-b351-99906754a03b';

// Chiede a GBIF cosa pensa COL XR di un nome. Restituisce la risposta intera (JSON).
export async function chiediGBIFGrezzo(nome) {
  const indirizzo =
    'https://api.gbif.org/v2/species/match?scientificName=' +
    encodeURIComponent(nome) +
    '&checklistKey=' +
    CHECKLIST_COL_XR;
  const risposta = await fetch(indirizzo, { cache: 'no-store' });
  if (!risposta.ok) {
    throw new Error('GBIF ha risposto ' + risposta.status);
  }
  return risposta.json();
}

// Dalla risposta di GBIF ricava i dati del taxon ACCETTATO (se il nome e' un sinonimo, segue il rimando).
// Se non c'e' una corrispondenza esatta, restituisce null.
export function taxonAccettato(dati) {
  if (!dati || !dati.usage || !dati.diagnostics || dati.diagnostics.matchType !== 'EXACT') {
    return null;
  }
  const eSinonimo = dati.synonym === true;
  const u = eSinonimo && dati.acceptedUsage ? dati.acceptedUsage : dati.usage;

  // la famiglia sta nella classificazione (lista di ranghi)
  const classificazione = Array.isArray(dati.classification) ? dati.classification : [];
  const famiglia = classificazione.find((c) => String(c.rank).toUpperCase() === 'FAMILY');

  // nome in latino CON l'indicazione del rango (subsp., var., f.), senza autore: "Salvia rosmarinus subsp. rosmarinus"
  let nomeLatino = String(u.formattedName || '').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
  if (u.authorship && nomeLatino.endsWith(u.authorship)) nomeLatino = nomeLatino.slice(0, -u.authorship.length).trim();
  if (!nomeLatino) nomeLatino = u.canonicalName || u.name || null;

  return {
    nomeLatino,
    colKey: u.key != null ? String(u.key) : null,
    nomeCompleto: u.name || null, // con l'autore, es. "Potentilla pusilla Host"
    nome: u.canonicalName || u.name || null, // senza autore
    autore: u.authorship || null,
    rango: u.rank || null,
    famiglia: famiglia ? famiglia.name : null,
    eraSinonimo: eSinonimo,
    nomeCercato: dati.usage.name || null,
  };
}

// Funzione comoda: nome in ingresso, taxon accettato (o null) in uscita.
export async function chiediGBIF(nome) {
  return taxonAccettato(await chiediGBIFGrezzo(nome));
}

// Tutti i taxa di COL XR che portano quel nome (omonimi, sinonimi, autori diversi).
// Il nome si puo' scrivere con o senza autore.
export async function candidatiPerNome(nome) {
  const indirizzo =
    'https://api.gbif.org/v1/species?name=' +
    encodeURIComponent(nome) +
    '&datasetKey=' +
    CHECKLIST_COL_XR +
    '&limit=50';
  const risposta = await fetch(indirizzo, { cache: 'no-store' });
  if (!risposta.ok) {
    throw new Error('GBIF (elenco) ha risposto ' + risposta.status);
  }
  const dati = await risposta.json();
  const righe = Array.isArray(dati.results) ? dati.results : [];

  return righe.map((r) => ({
    chiave: r.key != null ? String(r.key) : null,
    nome: r.canonicalName || r.scientificName || null,
    nomeCompleto: r.scientificName || null,
    autore: r.authorship || null,
    rango: r.rank || null,
    stato: r.taxonomicStatus || null, // ACCEPTED, SYNONYM, ecc.
    accettatoNome: r.accepted || null, // se e' un sinonimo: a chi rimanda
    accettatoChiave: r.acceptedKey != null ? String(r.acceptedKey) : null,
    famiglia: r.family || null,
  }));
}

// Un autonimo (es. "Salvia rosmarinus subsp. rosmarinus") non ha un autore suo: si prende quello della specie.
export async function completaAutonimo(t) {
  const m = String(t.nomeLatino || '').match(/^(\S+ \S+) (subsp\.|var\.|f\.) (\S+)$/);
  if (!m || t.autore || m[3] !== m[1].split(' ')[1]) return t;
  try {
    const specie = taxonAccettato(await chiediGBIFGrezzo(m[1]));
    if (specie?.autore) {
      t.autore = specie.autore;
      t.autoreDellaSpecie = true;
    }
  } catch (e) {
    // senza l'autore si va avanti lo stesso
  }
  return t;
}

// Sinonimi del taxon accettato, secondo COL XR (GBIF v1: prima si trova il taxon nella checklist, poi i suoi sinonimi).
// "cercabile" = nome valido per cercare testi: sinonimo vero (non "applicato erroneamente", non ambiguo, non auct.), con almeno due parole.
// Restituisce { sinonimi: [...], figli: [...], errore: null | 'testo' }. "figli" = sottospecie e varietà accettate sotto questo taxon (le schede cliccabili).
// Non lancia mai errori: senza sinonimi la scheda funziona lo stesso.
export async function sinonimiDi(t) {
  try {
    const nomi = [...new Set([t.nomeCompleto, t.nome].filter(Boolean))];
        let chiave = t.chiaveGbif != null ? t.chiaveGbif : null;
    for (const nome of chiave != null ? [] : nomi) {
      const r = await fetch(
        'https://api.gbif.org/v1/species?name=' + encodeURIComponent(nome) + '&datasetKey=' + CHECKLIST_COL_XR + '&limit=50',
        { cache: 'no-store' }
      );
      if (!r.ok) continue;
      const righe = (await r.json()).results || [];
      const lui =
        righe.find((x) => String(x.taxonID || '') === String(t.colKey) || String(x.taxonID || '').endsWith(':' + t.colKey)) ||
        righe.find((x) => x.taxonomicStatus === 'ACCEPTED' && (x.scientificName === t.nomeCompleto || x.canonicalName === t.nome));
      if (lui?.key != null) {
        chiave = lui.key;
        break;
      }
    }
    if (chiave == null) return { sinonimi: [], figli: [], errore: 'taxon non trovato nell elenco v1' };

    const r = await fetch('https://api.gbif.org/v1/species/' + chiave + '/synonyms?limit=100', { cache: 'no-store' });
    if (!r.ok) return { sinonimi: [], figli: [], errore: 'GBIF (sinonimi) ha risposto ' + r.status };
    const righe = (await r.json()).results || [];

    const visti = new Set();
    const sinonimi = [];
    for (const x of righe) {
      const completo = x.scientificName || x.canonicalName;
      if (!completo || visti.has(completo)) continue;
      visti.add(completo);
      const stato = x.taxonomicStatus || 'SYNONYM';
      const canonico = x.canonicalName || completo;
      const vero = ['SYNONYM', 'HOMOTYPIC_SYNONYM', 'HETEROTYPIC_SYNONYM'].includes(stato);
      sinonimi.push({
        nome: canonico,
        nomeCompleto: completo,
        autore: x.authorship || null,
        stato,
        rango: x.rank || null,
        cercabile: vero && canonico.split(' ').length >= 2 && !/\bauct\b|\bnon\b/i.test(completo),
      });
    }
    // prima gli omotipici, poi gli altri sinonimi, poi il resto
    const peso = (s) => (s.stato === 'HOMOTYPIC_SYNONYM' ? 0 : s.cercabile ? 1 : 2);
    sinonimi.sort((a, b) => peso(a) - peso(b));

    // COL XR a volte non elenca nessun sinonimo (es. Atocion compactum = Silene compacta): per le SPECIE si prova GBIF Backbone,
    // ma solo se il Backbone riconosce lo stesso nome come specie accettata. Il nome accettato resta quello di COL XR.
    if (false && !sinonimi.length && t.rango === 'SPECIES' && t.nome) { // GBIF Backbone tolto (20 dic 2026): dati fermi al 2023
      try {
        const rm = await fetch('https://api.gbif.org/v1/species/match?strict=true&name=' + encodeURIComponent(t.nome), { cache: 'no-store' });
        const m = rm.ok ? await rm.json() : null;
        if (m && m.usageKey && m.status === 'ACCEPTED' && m.rank === 'SPECIES' && String(m.canonicalName || '').toLowerCase() === String(t.nome).toLowerCase()) {
          const rs = await fetch('https://api.gbif.org/v1/species/' + m.usageKey + '/synonyms?limit=100', { cache: 'no-store' });
          if (rs.ok) {
            for (const x of (await rs.json()).results || []) {
              const completo = x.scientificName || x.canonicalName;
              if (!completo || visti.has(completo)) continue;
              visti.add(completo);
              const stato = x.taxonomicStatus || 'SYNONYM';
              const canonico = x.canonicalName || completo;
              const vero = ['SYNONYM', 'HOMOTYPIC_SYNONYM', 'HETEROTYPIC_SYNONYM'].includes(stato);
              sinonimi.push({
                nome: canonico, nomeCompleto: completo, autore: x.authorship || null, stato, rango: x.rank || null, fonte: 'GBIF Backbone',
                cercabile: vero && canonico.split(' ').length >= 2 && !/\bauct\b|\bnon\b/i.test(completo),
              });
            }
            sinonimi.sort((a, b) => peso(a) - peso(b));
          }
        }
      } catch (e) {
        // senza il Backbone la scheda funziona lo stesso
      }
    }

    // sottospecie e varietà accettate (le forme no: non sono schede)
    const figli = [];
    try {
      const rf = await fetch('https://api.gbif.org/v1/species/' + chiave + '/children?limit=100', { cache: 'no-store' });
      if (rf.ok) {
        const marcatore = { SUBSPECIES: 'subsp.', VARIETY: 'var.' };
        for (const x of (await rf.json()).results || []) {
          const m = marcatore[x.rank];
          const parole = String(x.canonicalName || '').split(' ');
          if (!m || parole.length !== 3 || (x.taxonomicStatus && x.taxonomicStatus !== 'ACCEPTED')) continue;
          figli.push({ nome: parole[0] + ' ' + parole[1] + ' ' + m + ' ' + parole[2], autore: x.authorship || null, rango: x.rank, key: x.key });
        }
      }
    } catch (e) {
      // senza l'elenco dei figli la scheda funziona lo stesso
    }
    return { sinonimi, figli, errore: null };
  } catch (e) {
    return { sinonimi: [], figli: [], errore: e.message };
  }
}

// Sottospecie/varietà di questa specie che COL XR oggi tratta come SPECIE A SÉ (es. Festuca ovina subsp. guestphalica -> Festuca guestphalica).
// Si cercano i nomi infraspecifici "Genere specie ..." che sono sinonimi, e si guarda a quale specie accettata rimandano.
// Restituisce { elevate: [{ nome, autore, famiglia, exInfra: [{nome, autore}] }], errore }. Non lancia mai errori.
export async function specieElevate(t) {
  try {
    if (t.rango !== 'SPECIES') return { elevate: [], errore: null };
    const binomio = t.nome;
    const prefisso = (binomio + ' ').toLowerCase();
    const perAccettato = new Map();
    for (let pagina = 0; pagina < 5; pagina++) {
      const r = await fetch(
        'https://api.gbif.org/v1/species/search?q=' + encodeURIComponent(binomio) +
          '&qField=SCIENTIFIC&rank=SUBSPECIES&rank=VARIETY&status=HOMOTYPIC_SYNONYM&status=SYNONYM&datasetKey=' + CHECKLIST_COL_XR +
          '&limit=100&offset=' + pagina * 100,
        { cache: 'no-store' }
      );
      if (!r.ok) return { elevate: [], errore: 'GBIF (elevate) ha risposto ' + r.status };
      const d = await r.json();
      for (const u of d.results || []) {
        const nome = String(u.canonicalName || '').toLowerCase();
        if (!nome.startsWith(prefisso) || u.acceptedKey == null) continue;
        const k = String(u.acceptedKey);
        if (!perAccettato.has(k)) perAccettato.set(k, []);
        const parole = String(u.canonicalName).split(' ');
        const m = u.rank === 'VARIETY' ? 'var.' : 'subsp.';
        perAccettato.get(k).push({ nome: parole.length === 3 ? parole[0] + ' ' + parole[1] + ' ' + m + ' ' + parole[2] : u.canonicalName, autore: u.authorship || null });
      }
      if (d.endOfRecords || !(d.results || []).length) break;
    }

    const elevate = [];
    const voci = [...perAccettato.entries()];
    for (let i = 0; i < voci.length; i += 5) {
      await Promise.all(
        voci.slice(i, i + 5).map(async ([k, exInfra]) => {
          try {
            const r = await fetch('https://api.gbif.org/v1/species/' + k, { cache: 'no-store' });
            if (!r.ok) return;
            const a = await r.json();
            if (a.rank !== 'SPECIES' || a.taxonomicStatus !== 'ACCEPTED' || !a.canonicalName) return;
            if (a.canonicalName.toLowerCase() === binomio.toLowerCase()) return;
            elevate.push({ nome: a.canonicalName, autore: a.authorship || null, famiglia: a.family || null, exInfra });
          } catch (e) {
            // una specie che non risponde non blocca le altre
          }
        })
      );
    }
    elevate.sort((x, y) => x.nome.localeCompare(y.nome));
    return { elevate, errore: null };
  } catch (e) {
    return { elevate: [], errore: e.message };
  }
}
