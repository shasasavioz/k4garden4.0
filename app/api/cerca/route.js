// /api/cerca?q=Potentilla glandulosa
// Chiede a COL XR il taxon accettato (o TUTTI i taxa accettati, se il nome ha più candidati), con i loro sinonimi, e li salva in "taxa".
// Risposta: { taxa: [ {...taxon, sinonimi:[...], daCandidati:[...], caratteriPronti:N}, ... ] }
//   &grezzo=1 risposta cruda di GBIF   &candidati=1 solo l'elenco dei candidati
import { NextResponse } from 'next/server';
import { supabaseServer } from '../../../lib/supabase-server';
import { auctDaGBIF, unisciAuct } from '../../../lib/auct';
import { accettatoDaDryades, auctPerNome } from '../../../lib/dryades';
import { riallineaTesti } from '../../../lib/testiPerNome';
import { auctManuali } from '../../../lib/auctManuali';
import { chiediGBIFGrezzo, taxonAccettato, candidatiPerNome, completaAutonimo, sinonimiDi, specieElevate } from '../../../lib/colxr';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

// esegue le funzioni a gruppetti, per non martellare GBIF
async function aGruppi(elementi, grandezza, funzione) {
  const fuori = [];
  for (let i = 0; i < elementi.length; i += grandezza) {
    fuori.push(...(await Promise.all(elementi.slice(i, i + grandezza).map(funzione))));
  }
  return fuori;
}

async function risolvi(nome) {
  const t = taxonAccettato(await chiediGBIFGrezzo(nome));
  if (!t || !t.colKey) return null;
  return completaAutonimo(t);
}

// per un autonimo ("Salvia rosmarinus subsp. rosmarinus") le fonti si cercano con il binomio della specie
function nomePerFonti(t) {
  const m = String(t.nomeLatino || '').match(/^(\S+ \S+) (?:subsp\.|var\.|f\.) \S+$/);
  return m && (!t.autore || t.autoreDellaSpecie) ? m[1] : t.nome;
}

export async function GET(richiesta) {
  const parametri = new URL(richiesta.url).searchParams;
  const q = (parametri.get('q') || '').trim();
  if (q.length < 3) {
    return NextResponse.json({ errore: 'Scrivi un nome, per esempio ?q=Potentilla pusilla' }, { status: 400 });
  }

  let dati;
  try {
    dati = await chiediGBIFGrezzo(q);
  } catch (e) {
    return NextResponse.json({ errore: 'GBIF non risponde: ' + e.message }, { status: 502 });
  }
  if (parametri.get('grezzo') === '1') return NextResponse.json(dati);
  if (parametri.get('auct') === '1') {
    try {
      const r = await fetch('https://api.gbif.org/v1/species?name=' + encodeURIComponent(q) + '&limit=1000');
      const d = await r.json();
      const righe = d.results || [];
      const conAuct = righe.filter((x) => x.taxonomicStatus === 'MISAPPLIED' || /\bauct\b|\bsensu\b/i.test((x.authorship || '') + ' ' + (x.scientificName || '')));
      return NextResponse.json({
        righeTotali: righe.length,
        righeConAuct: conAuct.length,
        righe: conAuct.map((x) => ({ nome: x.scientificName, rango: x.rank, stato: x.taxonomicStatus, accettato: x.accepted || null, dataset: x.datasetKey })),
      });
    } catch (e) {
      return NextResponse.json({ errore: e.message });
    }
  }

  let candidati = [];
  let erroreCandidati = null;
  try {
    // con &esatto=1 (schede di specie elevate e sottospecie) si vuole proprio quel taxon, senza gli omonimi
    if (parametri.get('esatto') !== '1') candidati = await candidatiPerNome(q);
  } catch (e) {
    erroreCandidati = e.message;
  }
  if (parametri.get('candidati') === '1') return NextResponse.json({ cercato: q, candidati, erroreCandidati });

  // ogni candidato -> il suo taxon accettato; candidati diversi che portano allo stesso taxon si fondono. NIENTE limite di numero.
  const perCodice = new Map();
  const saltati = [];

  const migliore = taxonAccettato(dati);
  if (migliore?.colKey) {
    await completaAutonimo(migliore);
    perCodice.set(migliore.colKey, { ...migliore, daCandidati: [], principale: true }); // la scheda del nome cercato (serve a Compara)
  }

  // nomi da risolvere (uno per bersaglio diverso)
  const bersagli = new Map();
  for (const c of candidati) {
    const etichetta =
      (c.nomeCompleto || c.nome) +
      (c.stato && c.stato !== 'ACCEPTED' ? ' (' + c.stato.toLowerCase().replace(/_/g, ' ') + ')' : '');
    const nome = c.accettatoNome || c.nomeCompleto || c.nome;
    if (!bersagli.has(nome)) bersagli.set(nome, []);
    bersagli.get(nome).push(etichetta);
  }
  const risolti = await aGruppi([...bersagli.entries()], 5, async ([nome, etichette]) => {
    try {
      return { t: await risolvi(nome), etichette };
    } catch (e) {
      return { t: null, etichette };
    }
  });
  for (const { t, etichette } of risolti) {
    if (!t) {
      saltati.push(...etichette);
      continue;
    }
    if (!perCodice.has(t.colKey)) perCodice.set(t.colKey, { ...t, daCandidati: [] });
    perCodice.get(t.colKey).daCandidati.push(...etichette);
  }

  // il nome CERCATO (non solo quello accettato): GBIF Backbone può portare lo stesso binomio, con altro autore, a un'altra specie
  // (es. Potentilla glandulosa (R.Keller ex Siegfr.) Th.Wolf = Potentilla brauneana): anche quella scheda si propone, poi decide COL XR
  const qBinomio = q.replace(/\s+(subsp|ssp|var|f|fo)\.?\s+.*$/i, '').trim().split(/\s+/);
  let nomeQ = null;
  let gq = null;
  let dq = null;
  if (parametri.get('esatto') !== '1' && qBinomio.length === 2 && /^[a-z]/.test(qBinomio[1])) {
    nomeQ = qBinomio[0].charAt(0).toUpperCase() + qBinomio[0].slice(1).toLowerCase() + ' ' + qBinomio[1].toLowerCase();
    [gq, dq] = await Promise.all([auctDaGBIF(nomeQ), process.env.DRYADES_ATTIVO === '1' ? auctPerNome(nomeQ) : Promise.resolve(null)]);
    const extra = await aGruppi(gq.candidatiOmonimi || [], 5, async (c) => {
      try {
        return { t: await risolvi(c.accettato), etichette: c.etichette };
      } catch (e) {
        return { t: null, etichette: c.etichette };
      }
    });
    for (const { t, etichette } of extra) {
      if (!t) continue;
      if (!perCodice.has(t.colKey)) perCodice.set(t.colKey, { ...t, daCandidati: [] });
      perCodice.get(t.colKey).daCandidati.push(...etichette);
    }
  }

  let taxa = [...perCodice.values()];

  // COL XR non conosce il nome: Dryades (Flora d'Italia) può dire a quale specie porta; poi è COL XR a decidere il taxon
  let viaDryades = null;
  let erroreDryades = null;
  if (!taxa.length && process.env.DRYADES_ATTIVO === '1' && parametri.get('esatto') !== '1') {
    try {
      const acc = await accettatoDaDryades(q);
      if (acc) {
        const t = await risolvi(acc.binomio);
        if (t) {
          perCodice.set(t.colKey, { ...t, daCandidati: [] });
          taxa = [...perCodice.values()];
          viaDryades = { usato: q, accettato: acc.binomio + (acc.autore ? ' ' + acc.autore : '') };
        }
      }
    } catch (e) {
      erroreDryades = e.message;
    }
  }

  // riquadro con gli usi auct. e i nomi che nessuna specie accetta
  let infoNome = null;
  if (gq) {
    const auct = unisciAuct(...[gq, dq].filter((x) => x && !x.errore).map((x) => x.segnalazioni), auctManuali(nomeQ));
    // dissenso dei pilastri: una scheda di COL XR ha proprio questo nome (e questo autore) come accettato, ma WFO / POWO lo trattano da sinonimo
    const core = (a) => String(a || '').toLowerCase().replace(/\(.*?\)/g, '').replace(/[^a-zà-ÿ]/g, '');
    const pareri = (gq.pareri || []).filter(
      (p) => p.stato === 'SYNONYM' && [...perCodice.values()].some((c) => String(c.nome || '').toLowerCase() === nomeQ.toLowerCase() && core(c.autore) === core(p.autore))
    );
    infoNome = { nome: nomeQ, auct, auctIrrisolti: gq.irrisolti || [], nonAssegnati: gq.nonAssegnati || [], pareri };
    if (!auct.length && !infoNome.auctIrrisolti.length && !infoNome.nonAssegnati.length && !pareri.length) infoNome = null;

    // il nome usato "auct." porta a una specie che COL XR conosce (es. Androsace carnea auct. = Androsace adfinis): anche la sua scheda si propone.
    // COL XR decide sempre: la scheda esiste solo se COL XR ha quel nome come specie accettata. Massimo 4, così la pagina non si riempie.
    const daAggiungere = auct.slice(0, 4);
    const trovatiAuct = await aGruppi(daAggiungere, 4, async (x) => {
      try {
        return { t: await risolvi(x.binomio), x };
      } catch (e) {
        return { t: null, x };
      }
    });
    for (const { t, x } of trovatiAuct) {
      if (!t || perCodice.has(t.colKey)) continue;
      perCodice.set(t.colKey, { ...t, daCandidati: [nomeQ + ' ' + (x.sensu && x.sensu[0] ? x.sensu[0] : 'auct.')] });
    }
    taxa = [...perCodice.values()];
  }

   // una sottospecie nominale (es. Matthiola fruticulosa subsp. fruticulosa) e la sua specie sono la stessa scheda:
  // i nomi che portavano alla sottospecie nominale passano alla scheda della specie. Se si cerca proprio la sottospecie (subsp./var./f.) non si fonde.
  if (!/\b(subsp|ssp|var|f)\.?\s/i.test(q)) {
    for (const [cod, a] of [...perCodice.entries()]) {
      const m = String(a.nomeLatino || a.nome || '').match(/^(\S+ \S+) (?:subsp|var|f)\. (\S+)$/);
      if (!m || m[2] !== m[1].split(' ')[1]) continue;
      const sp = [...perCodice.values()].find((x) => String(x.nomeLatino || x.nome || '') === m[1]);
      if (!sp || sp === a) continue;
      sp.daCandidati.push(...(a.daCandidati || []));
      sp.principale = sp.principale || a.principale;
      perCodice.delete(cod);
    }
    taxa = [...perCodice.values()];
  }

  if (!taxa.length) {
    return NextResponse.json({ cercato: q, infoNome, trovato: false, taxa: [], candidati, nota: 'COL XR non ha una corrispondenza esatta.' });
  }
  
  // sinonimi di ciascun taxon accettato
  const conSinonimi = await aGruppi(taxa, 5, async (t) => {
    const binomio = String(t.nome || '').split(/\s+/).slice(0, 2).join(' ');
        const [s0, e, d, g] = await Promise.all([
      sinonimiDi(t),
      specieElevate(t),
      process.env.DRYADES_ATTIVO === '1' && binomio.includes(' ') ? auctPerNome(binomio) : Promise.resolve(null),
      binomio.includes(' ') ? auctDaGBIF(binomio, t.rango === 'SPECIES' ? t.autore || '' : null) : Promise.resolve(null),
    ]);
       // i sinonimi del Catalogue of Life stanno spesso sulla sottospecie nominale (es. Potentilla anserina L. sotto Argentina anserina subsp. anserina): si aggiungono a quelli della specie
    const peso = (x) => (x.stato === 'HOMOTYPIC_SYNONYM' ? 0 : x.cercabile ? 1 : 2);
    const s = { ...s0 };
    const nom = t.rango === 'SPECIES' ? (s0.figli || []).find((x) => { const p = String(x.nome || '').split(' '); return p.length === 4 && p[3] === p[1]; }) : null;
    if (nom) {
      const pn = nom.nome.split(' ');
const sNom = await sinonimiDi({ nome: pn[0] + ' ' + pn[1] + ' ' + pn[3], nomeCompleto: nom.nome, colKey: null });
      if (!sNom.errore && sNom.sinonimi.length) {
        const visti = new Set((s0.sinonimi || []).map((x) => x.nomeCompleto));
        s.sinonimi = [...(s0.sinonimi || []), ...sNom.sinonimi.filter((x) => !visti.has(x.nomeCompleto))];
        s.sinonimi.sort((a, b) => peso(a) - peso(b));
      }
    }
    return { t, s, e, d, g };
  });

  // quello che c'era già salvato (per non perdere i sinonimi se questa volta GBIF non risponde)
  const { data: vecchi } = await supabaseServer.from('taxa').select('col_key, dati').in('col_key', taxa.map((t) => t.colKey));
  const vecchioDati = new Map((vecchi || []).map((r) => [r.col_key, r.dati || {}]));

  const binomioDi = (t) => String(t.nome || '').split(/\s+/).slice(0, 2).join(' ');
  const righe = conSinonimi.map(({ t, s, e, d, g }) => {
    const sinonimi = s.errore && vecchioDati.get(t.colKey)?.sinonimi ? vecchioDati.get(t.colKey).sinonimi : s.sinonimi;
    t.sinonimi = sinonimi;
    t.figli = s.errore && vecchioDati.get(t.colKey)?.figli ? vecchioDati.get(t.colKey).figli : s.figli || [];
    t.elevate = e.errore && vecchioDati.get(t.colKey)?.elevate ? vecchioDati.get(t.colKey).elevate : e.elevate || [];
    // auct. segnalate: dalle checklist che GBIF raccoglie e da Dryades; se nessuna ha risposto resta quanto era già salvato
    const risposte = [d, g].filter((x) => x && !x.errore);
    const manuali = auctManuali(binomioDi(t));
    t.auctItalia = risposte.length ? unisciAuct(...risposte.map((x) => x.segnalazioni), manuali) : manuali.length ? unisciAuct(vecchioDati.get(t.colKey)?.auct_italia || [], manuali) : vecchioDati.get(t.colKey)?.auct_italia || [];
    t.areale = g && !g.errore && g.areale ? g.areale : vecchioDati.get(t.colKey)?.areale || null;
    t.auctIrrisolti = g && !g.errore ? g.irrisolti : vecchioDati.get(t.colKey)?.auct_irrisolti || [];
    t.erroreElevate = e.errore;
    t.erroreSinonimi = s.errore;
    return {
      col_key: t.colKey,
      nome_accettato: nomePerFonti(t),
      autore: t.autore,
      rango: t.rango,
      famiglia: t.famiglia,
      stato: 'accettato',
      dati: { nome_completo: t.nomeCompleto, nome_latino: t.nomeLatino, cercato: q, era_sinonimo: t.eraSinonimo, sinonimi, figli: t.figli, elevate: t.elevate, auct_italia: t.auctItalia, auct_irrisolti: t.auctIrrisolti, areale: t.areale },
      aggiornato_il: new Date().toISOString(),
    };
  });

  const { data: salvati, error } = await supabaseServer.from('taxa').upsert(righe, { onConflict: 'col_key' }).select('id, col_key');
  if (error) return NextResponse.json({ errore: 'Salvataggio fallito: ' + error.message }, { status: 500 });

  // quali schede hanno già i caratteri nel database (quelle compaiono subito complete)
  const idPerCodice = new Map((salvati || []).map((r) => [r.col_key, r.id]));
  // i testi seguono il nome botanico: quelli scritti sotto il nome accettato o un sinonimo di queste schede (secondo COL XR di adesso) e rimasti su un'altra scheda passano qui, con i loro caratteri
  let testiRiallineati = [];
  try {
    testiRiallineati = await riallineaTesti(supabaseServer, righe.map((r) => ({ id: idPerCodice.get(r.col_key), nome: r.nome_accettato, autore: r.autore, sinonimi: r.dati?.sinonimi || [] })).filter((x) => x.id));
  } catch {}
  const { data: righeCar } = await supabaseServer.from('caratteri').select('taxon_id').eq('esteso', false).in('taxon_id', [...idPerCodice.values()]);
  const conta = new Map();
  for (const r of righeCar || []) conta.set(r.taxon_id, (conta.get(r.taxon_id) || 0) + 1);
  for (const t of taxa) t.caratteriPronti = conta.get(idPerCodice.get(t.colKey)) || 0;

  // prima le schede già pronte, poi le altre (l'ordine di COL XR resta dentro ai due gruppi)
  taxa = taxa.map((t, i) => ({ t, i })).sort((a, b) => (b.t.caratteriPronti > 0) - (a.t.caratteriPronti > 0) || a.i - b.i).map((x) => x.t);

  return NextResponse.json({ cercato: q, trovato: true, salvato: true, testiRiallineati, taxa, taxon: taxa[0], saltati, erroreCandidati, viaDryades, erroreDryades, infoNome });
}
