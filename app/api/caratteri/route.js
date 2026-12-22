// /api/caratteri?col=77VBG
// Prende i testi APPROVATI gia' salvati in "fonti_testi" (prima: /api/fonti?col=...),
// chiede a Gemini di proporre i caratteri, li controlla e salva solo quelli verificati in "caratteri".
// Se ci sono gia' caratteri salvati li legge; con &rifai=1 li rifa.
//   &disegni=1  rifa SOLO la scelta dei disegni (tra quelli che hai già fatto) sui caratteri già salvati
//   &tutti=1    (per Compara) i caratteri della scheda + TUTTI gli altri che i testi salvati permettono (salvati a parte, esteso=true: la scheda resta a 8)
import { NextResponse } from 'next/server';
import { supabaseServer } from '../../../lib/supabase-server';
import { chiediGemini } from '../../../lib/gemini';
import { sceltaTesti, costruisciPrompt, verifica, normalizza } from '../../../lib/caratteri';
import { applicaDisegni } from '../../../lib/disegni';
import { sceltaDisegniIA } from '../../../lib/disegniIA';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export async function GET(richiesta) {
  const parametri = new URL(richiesta.url).searchParams;
  const col = (parametri.get('col') || '').trim();
  const rifai = parametri.get('rifai') === '1';
  if (!col) return NextResponse.json({ errore: 'Manca ?col=CODICE (per esempio ?col=77VBG)' }, { status: 400 });

  const { data: taxon } = await supabaseServer.from('taxa').select('id, nome_accettato, famiglia, dati').eq('col_key', col).maybeSingle();
  if (!taxon) return NextResponse.json({ errore: 'Taxon non trovato in "taxa". Cercalo prima con /api/cerca.' }, { status: 404 });

  const genere = taxon.nome_accettato.split(' ')[0];
  const escludi = (parametri.get('escludi') || '').split('|').map((x) => x.trim().toLowerCase()).filter(Boolean);
const parole = String(taxon.nome_accettato || '').replace(/\s+(subsp|ssp|var|f)\.?\s+/gi, ' ').trim().split(/\s+/);
const infra = parole[0] !== '×' && parole[1] !== '×' && parole.length >= 3 && /^[a-zà-ÿ-]+$/.test(parole[2]) && parole[2] !== parole[1];
const binomiAmmessi = new Set((taxon.dati?.sinonimi || []).map((x) => String(x.nome || '').toLowerCase()));
const eDiSpecie = (titolo) => infra && [...String(titolo || '').matchAll(/«([^»]+)»/g)].some((m) => { const n = m[1].trim().toLowerCase(); return n.split(/\s+/).length === 2 && !binomiAmmessi.has(n); });
const daEscludere = (titolo) => { const tx = String(titolo || '').toLowerCase(); return escludi.some((n) => tx.includes('[sin. ' + n + ']') || tx.includes('«' + n + '»')) || eDiSpecie(titolo); };
const sinonimi = (taxon.dati?.sinonimi || []).filter((x) => x.cercabile && !escludi.includes(String(x.nome).toLowerCase())).map((x) => x.nome);

  const leggi = async (esteso = false) => {
    const { data, error } = await supabaseServer
      .from('caratteri')
      .select('id, organo, caratteristica, dettaglio, citazione, disegno_chiave, verificato, fonte_id, fonti_testi(titolo, url)')
      .eq('taxon_id', taxon.id)
      .eq('esteso', esteso)
      .order('creato_il', { ascending: true });
    const tutti = data || [];
const tenuti = tutti.filter((c) => !daEscludere(c.fonti_testi?.titolo));
return { data: tenuti, error, tolti: tutti.length - tenuti.length };
  };

  // COMPARA: i caratteri della scheda + tutti gli altri che si trovano nei testi già salvati (si calcolano la prima volta, poi sono salvati)
  if (parametri.get('tutti') === '1') {
    const base = await leggi(false);
    if (base.error) return NextResponse.json({ errore: base.error.message }, { status: 500 });
    if (base.data.length === 0) return NextResponse.json({ errore: 'La scheda non ha ancora caratteri: aprila prima (/api/caratteri?col=' + col + ')' }, { status: 409 });
    const estesi = await leggi(true);
    if (estesi.error) return NextResponse.json({ errore: estesi.error.message }, { status: 500 });
    let nuovi = estesi.data;

    // la scheda ha meno di 8 caratteri = i testi non ne avevano altri: niente da cercare
    if (nuovi.length === 0 && base.data.length >= 8) {
      const { data: righeT } = await supabaseServer
        .from('fonti_testi')
        .select('id, doc_id, titolo, url, testo')
        .eq('taxon_id', taxon.id)
        .eq('stato', 'approvato')
        .not('testo', 'is', null);
      const { usabili } = sceltaTesti(righeT || []);
      if (usabili.length > 0) {
        const gia = base.data.map((c) => c.dettaglio);
        const ia = await chiediGemini(costruisciPrompt(taxon.nome_accettato, usabili, sinonimi, { massimo: 40, gia }), { maxToken: 16384 });
        if (!ia.errore) {
          const { buoni } = verifica(ia.json?.characters, usabili, taxon.nome_accettato, sinonimi);
          const conosciute = new Set(base.data.map((c) => normalizza(c.citazione)));
          const veri = buoni.filter((b) => !conosciute.has(normalizza(b.citazione)));
          if (veri.length > 0) {
            await sceltaDisegniIA(supabaseServer, genere, veri, taxon.famiglia);
            const { error } = await supabaseServer.from('caratteri').insert(
              veri.map((b) => ({
                taxon_id: taxon.id, fonte_id: b.fonte_id, organo: b.organo, caratteristica: b.caratteristica, dettaglio: b.dettaglio,
                citazione: b.citazione, disegno_chiave: b.disegno_chiave || null, lingua: 'it', verificato: true, esteso: true,
              }))
            );
            if (!error) nuovi = (await leggi(true)).data;
          }
        }
      }
    }
    const unione = [...base.data, ...nuovi].map((c) => ({ ...c, fonte: c.fonti_testi?.titolo || null }));
    return NextResponse.json({ taxon: taxon.nome_accettato, nBase: base.data.length, nEstesi: nuovi.length, caratteri: await applicaDisegni(supabaseServer, genere, unione, taxon.famiglia) });
  }

  if (parametri.get('disegni') === '1') {
    const { data, error } = await leggi();
    if (error) return NextResponse.json({ errore: error.message }, { status: 500 });
    const lavoro = data.map((c) => ({ ...c, disegno_chiave: null }));
    const sceltaDisegni = await sceltaDisegniIA(supabaseServer, genere, lavoro, taxon.famiglia);
    if (!sceltaDisegni.errore) {
      for (const c of lavoro) await supabaseServer.from('caratteri').update({ disegno_chiave: c.disegno_chiave || null }).eq('id', c.id);
    }
    const pronti = lavoro.map((c) => ({ ...c, fonte: c.fonti_testi?.titolo || null }));
    return NextResponse.json({ taxon: taxon.nome_accettato, sceltaDisegni, caratteri: await applicaDisegni(supabaseServer, genere, pronti, taxon.famiglia) });
  }

  if (!rifai) {
    const { data, error, tolti } = await leggi();
    if (error) return NextResponse.json({ errore: error.message }, { status: 500 });
    if (data.length > 0 && !tolti) {
      const pronti = data.map((c) => ({ ...c, fonte: c.fonti_testi?.titolo || null }));
      return NextResponse.json({ taxon: taxon.nome_accettato, dallaCache: true, caratteri: await applicaDisegni(supabaseServer, genere, pronti, taxon.famiglia) });
    }
  }

  const { data: righeTutte, error: erroreTesti } = await supabaseServer
    .from('fonti_testi')
    .select('id, doc_id, titolo, url, testo')
    .eq('taxon_id', taxon.id)
    .eq('stato', 'approvato')
    .not('testo', 'is', null);
  if (erroreTesti) return NextResponse.json({ errore: erroreTesti.message }, { status: 500 });
  const righe = (righeTutte || []).filter((r) => !daEscludere(r.titolo));
  if (!righe || righe.length === 0) {
    return NextResponse.json({ errore: 'Nessun testo approvato per questo taxon. Prima apri /api/fonti?col=' + col }, { status: 409 });
  }

  const { usabili, esclusi } = sceltaTesti(righe);
  if (usabili.length === 0) {
    return NextResponse.json({ taxon: taxon.nome_accettato, caratteri: [], esclusi, nota: 'Tutti i testi sono stati esclusi.' });
  }

  const ia = await chiediGemini(costruisciPrompt(taxon.nome_accettato, usabili, sinonimi));
  if (ia.errore) {
    return NextResponse.json({ errore: 'Gemini non ha risposto (non ho salvato niente): ' + ia.errore, tentativi: ia.tentativi }, { status: 502 });
  }

  const { buoni, scartati } = verifica(ia.json?.characters, usabili, taxon.nome_accettato, sinonimi);

  // tra i disegni che hai già fatto per questo genere, l'AI sceglie quello giusto; il codice controlla la scelta
  const sceltaDisegni = await sceltaDisegniIA(supabaseServer, genere, buoni, taxon.famiglia);

  // si sostituiscono i caratteri precedenti SOLO se ce ne sono di nuovi buoni
  if (buoni.length > 0) {
    await supabaseServer.from('caratteri').delete().eq('taxon_id', taxon.id);
    const { error } = await supabaseServer.from('caratteri').insert(
      buoni.map((b) => ({
        taxon_id: taxon.id,
        fonte_id: b.fonte_id,
        organo: b.organo,
        caratteristica: b.caratteristica,
        dettaglio: b.dettaglio,
        citazione: b.citazione,
        disegno_chiave: b.disegno_chiave || null,
        lingua: 'it',
        verificato: true,
      }))
    );
    if (error) return NextResponse.json({ errore: 'Salvataggio fallito: ' + error.message }, { status: 500 });
  }

  return NextResponse.json({
    taxon: taxon.nome_accettato,
    dallaCache: false,
    modello: ia.modello,
    salvati: buoni.length,
    caratteri: await applicaDisegni(
      supabaseServer,
      genere,
      buoni.map((b) => ({ organo: b.organo, caratteristica: b.caratteristica, dettaglio: b.dettaglio, citazione: b.citazione, disegno_chiave: b.disegno_chiave, fonte: b.fonte_titolo, fonti_testi: { titolo: b.fonte_titolo, url: b.fonte_url || null } })),
      taxon.famiglia
    ),
    scartati,
    esclusi,
    sceltaDisegni,
  });
}
