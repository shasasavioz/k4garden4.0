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

  return {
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
    colId: r.taxonID || null,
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
