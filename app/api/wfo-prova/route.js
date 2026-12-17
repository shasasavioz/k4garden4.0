// PROVA di sola lettura: interroga WFO Plant List online. Non scrive nulla, non cambia l'app.
// Link:
//   .../api/wfo-prova?nome=Betula oycoviensis      -> come WFO tratta il nome (suggerimenti + nome accettato)
//   .../api/wfo-prova?id=wfo-0000293164            -> un nome preciso per codice WFO
//   .../api/wfo-prova?schema=1                     -> elenco dei campi che WFO offre (serve a me per il passo 2)
import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const URL_WFO = 'https://list.worldfloraonline.org/gql.php';

async function gql(query, variabili) {
  const t0 = Date.now();
  try {
    const ctrl = new AbortController();
    const to = setTimeout(() => ctrl.abort(), 15000);
    const r = await fetch(URL_WFO, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'User-Agent': 'K4Garden/4.0 (giardino botanico; prova WFO)' },
      body: JSON.stringify({ query, variables: variabili || {} }),
      signal: ctrl.signal,
      cache: 'no-store',
    });
    clearTimeout(to);
    const testo = await r.text();
    let json = null;
    try { json = JSON.parse(testo); } catch (e) {}
    return { http: r.status, ms: Date.now() - t0, json, inizio: json ? undefined : testo.slice(0, 200) };
  } catch (e) {
    return { http: 0, ms: Date.now() - t0, errore: String(e && e.message ? e.message : e) };
  }
}

const NOME = `id fullNameStringPlain authorsString rank`;

export async function GET(req) {
  const p = new URL(req.url).searchParams;

  if (p.get('schema')) {
    const q = `{
      a: __type(name:"TaxonName"){ fields{ name type{ name kind ofType{ name } } } }
      b: __type(name:"Taxon"){ fields{ name type{ name kind ofType{ name } } } }
      c: __type(name:"Query"){ fields{ name } }
    }`;
    const r = await gql(q);
    const lista = (t) => (t && t.fields ? t.fields.map((f) => f.name) : null);
    const d = r.json && r.json.data;
    return NextResponse.json({
      http: r.http, ms: r.ms, errore: r.errore, inizio: r.inizio,
      campi_TaxonName: d ? lista(d.a) : null,
      campi_Taxon: d ? lista(d.b) : null,
      domande_possibili: d ? lista(d.c) : null,
      errori_graphql: r.json && r.json.errors,
    });
  }


  // Misura la velocita' di 4 strade verso WFO, tutte insieme, con attesa fino a 45 secondi.
  if (p.get('velocita')) {
    const nome = (p.get('nome') || 'Betula pendula').trim();
    const prova = async (etichetta, url, opzioni) => {
      const t0 = Date.now();
      try {
        const r = await fetch(url, { ...opzioni, headers: { 'User-Agent': 'Mozilla/5.0 (compatible; K4Garden/1.0)', Accept: '*/*', ...((opzioni && opzioni.headers) || {}) }, signal: AbortSignal.timeout(45000), cache: 'no-store' });
        const t = await r.text();
        const id = (t.match(/wfo-\d{10}/) || [])[0] || null;
        return { strada: etichetta, http: r.status, ms: Date.now() - t0, byte: t.length, primo_codice_wfo: id, inizio: t.slice(0, 160).replace(/\s+/g, ' ') };
      } catch (e) {
        return { strada: etichetta, http: 0, ms: Date.now() - t0, errore: String(e && e.message ? e.message : e) };
      }
    };
    const q = encodeURIComponent(nome);
    const gqlCorpo = JSON.stringify({ query: `query($t:String!){ taxonNameSuggestion(termsString:$t, limit:3){ id fullNameStringPlain } }`, variables: { t: nome } });
    const out = await Promise.all([
      prova('A portale (come la 2.0)', `https://www.worldfloraonline.org/search?query=${q}`),
      prova('B REST nomi', `https://list.worldfloraonline.org/matching_rest.php?input_string=${q}`),
      prova('C GraphQL', 'https://list.worldfloraonline.org/gql.php', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: gqlCorpo }),
      prova('D wfoplantlist.org (home)', 'https://wfoplantlist.org/'),
    ]);
    return NextResponse.json({ cercato: nome, prove: out });
  }

  const id = p.get('id');
  if (id) {
    const q = `query($i:String!){ taxonNameById(nameId:$i){ ${NOME} currentPreferredUsage{ hasName{ ${NOME} } } } }`;
    const r = await gql(q, { i: id });
    return NextResponse.json({ http: r.http, ms: r.ms, errore: r.errore, inizio: r.inizio, risposta: r.json });
  }

  const nome = (p.get('nome') || '').trim();
  if (!nome) {
    return NextResponse.json({ aiuto: 'Scrivi ?nome=Betula oycoviensis oppure ?schema=1 oppure ?id=wfo-0000293164' });
  }
  const base = `query($t:String!){ taxonNameSuggestion(termsString:$t, limit:8){ ${NOME} currentPreferredUsage{ hasName{ ${NOME} } } } }`;
  const r = await gql(base, { t: nome });
  const ris = r.json && r.json.data && r.json.data.taxonNameSuggestion;
  const semplice = ris
    ? ris.map((x) => ({
        id: x.id,
        nome: x.fullNameStringPlain,
        rango: x.rank,
        accettato_da_WFO: x.currentPreferredUsage && x.currentPreferredUsage.hasName
          ? { id: x.currentPreferredUsage.hasName.id, nome: x.currentPreferredUsage.hasName.fullNameStringPlain, rango: x.currentPreferredUsage.hasName.rank }
          : null,
        e_lui_stesso_accettato: !!(x.currentPreferredUsage && x.currentPreferredUsage.hasName && x.currentPreferredUsage.hasName.id === x.id),
      }))
    : null;
  return NextResponse.json({
    cercato: nome, http: r.http, ms_wfo: r.ms, errore: r.errore, inizio: r.inizio,
    errori_graphql: r.json && r.json.errors, risultati: semplice,
  });
}
