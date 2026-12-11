// /api/caratteri?col=77VBG
// Prende i testi APPROVATI gia' salvati in "fonti_testi" (prima: /api/fonti?col=...),
// chiede a Gemini di proporre i caratteri, li controlla e salva solo quelli verificati in "caratteri".
// Se ci sono gia' caratteri salvati li legge; con &rifai=1 li rifa.
import { NextResponse } from 'next/server';
import { supabaseServer } from '../../../lib/supabase-server';
import { chiediGemini } from '../../../lib/gemini';
import { sceltaTesti, costruisciPrompt, verifica } from '../../../lib/caratteri';
import { applicaDisegni } from '../../../lib/disegni';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export async function GET(richiesta) {
  const parametri = new URL(richiesta.url).searchParams;
  const col = (parametri.get('col') || '').trim();
  const rifai = parametri.get('rifai') === '1';
  if (!col) return NextResponse.json({ errore: 'Manca ?col=CODICE (per esempio ?col=77VBG)' }, { status: 400 });

  const { data: taxon } = await supabaseServer.from('taxa').select('id, nome_accettato, dati').eq('col_key', col).maybeSingle();
  if (!taxon) return NextResponse.json({ errore: 'Taxon non trovato in "taxa". Cercalo prima con /api/cerca.' }, { status: 404 });

  const genere = taxon.nome_accettato.split(' ')[0];
  const sinonimi = (taxon.dati?.sinonimi || []).filter((x) => x.cercabile).map((x) => x.nome);

  const leggi = async () => {
    const { data, error } = await supabaseServer
      .from('caratteri')
      .select('organo, caratteristica, dettaglio, citazione, verificato, fonte_id, fonti_testi(titolo, url)')
      .eq('taxon_id', taxon.id)
      .order('creato_il', { ascending: true });
    return { data: data || [], error };
  };

  if (!rifai) {
    const { data, error } = await leggi();
    if (error) return NextResponse.json({ errore: error.message }, { status: 500 });
    if (data.length > 0) {
      const pronti = data.map((c) => ({ ...c, fonte: c.fonti_testi?.titolo || null }));
      return NextResponse.json({ taxon: taxon.nome_accettato, dallaCache: true, caratteri: await applicaDisegni(supabaseServer, genere, pronti) });
    }
  }

  const { data: righe, error: erroreTesti } = await supabaseServer
    .from('fonti_testi')
    .select('id, doc_id, titolo, url, testo')
    .eq('taxon_id', taxon.id)
    .eq('stato', 'approvato')
    .not('testo', 'is', null);
  if (erroreTesti) return NextResponse.json({ errore: erroreTesti.message }, { status: 500 });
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
      buoni.map((b) => ({ organo: b.organo, caratteristica: b.caratteristica, dettaglio: b.dettaglio, citazione: b.citazione, fonte: b.fonte_titolo }))
    ),
    scartati,
    esclusi,
  });
}
