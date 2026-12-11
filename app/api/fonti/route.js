// /api/fonti?col=77VBG   (col = codice COL del taxon, quello in taxa.col_key)
// 1) se i testi Plazi di quel taxon sono gia' salvati in "fonti_testi", li legge da li' (veloce);
// 2) altrimenti li cerca su Plazi, li controlla e li salva. Con &rifai=1 li cerca di nuovo.
import { NextResponse } from 'next/server';
import { supabaseServer } from '../../../lib/supabase-server';
import { cercaPlazi, valutaTestoBotanico } from '../../../lib/plazi';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export async function GET(richiesta) {
  const parametri = new URL(richiesta.url).searchParams;
  const col = (parametri.get('col') || '').trim();
  const rifai = parametri.get('rifai') === '1';
  if (!col) {
    return NextResponse.json({ errore: 'Manca ?col=CODICE (per esempio ?col=77VBG)' }, { status: 400 });
  }

  const { data: taxon, error: erroreTaxon } = await supabaseServer
    .from('taxa')
    .select('id, nome_accettato, autore')
    .eq('col_key', col)
    .maybeSingle();
  if (erroreTaxon) return NextResponse.json({ errore: erroreTaxon.message }, { status: 500 });
  if (!taxon) {
    return NextResponse.json({ errore: 'Taxon non trovato in "taxa". Cercalo prima con /api/cerca.' }, { status: 404 });
  }

  const elenca = async () => {
    const { data, error } = await supabaseServer
      .from('fonti_testi')
      .select('id, fonte, doc_id, titolo, url, lingua, licenza, stato, motivo_scarto, punteggio, preso_il, testo')
      .eq('taxon_id', taxon.id)
      .eq('fonte', 'PLAZI')
      .order('punteggio', { ascending: false });
    return { data: data || [], error };
  };

  if (!rifai) {
    const { data, error } = await elenca();
    if (error) return NextResponse.json({ errore: error.message }, { status: 500 });
    if (data.length > 0) {
      return NextResponse.json({ taxon: taxon.nome_accettato, dallaCache: true, fonti: riassumi(data) });
    }
  }

  let esito;
  try {
    esito = await cercaPlazi(taxon.nome_accettato);
  } catch (e) {
    return NextResponse.json({ errore: 'Plazi non risponde: ' + e.message }, { status: 502 });
  }

  if (!esito.riuscita) {
    return NextResponse.json(
      { errore: 'Plazi non ha risposto bene: riprova tra poco (non ho salvato niente).', log: esito.log },
      { status: 502 }
    );
  }

  const righe = esito.documenti.map((d) => {
    const v = valutaTestoBotanico(d.corpo);
    return {
      taxon_id: taxon.id,
      fonte: 'PLAZI',
      doc_id: d.docId,
      url: d.url,
      titolo: [d.titolo, d.autori, d.anno].filter(Boolean).join(' · '),
      lingua: d.lingua || null,
      testo: d.corpo,
      licenza: d.licenza || 'da verificare (Plazi TreatmentBank)',
      stato: v.valido ? 'approvato' : 'scartato',
      motivo_scarto: v.motivo,
      punteggio: v.punteggio,
      preso_il: new Date().toISOString(),
    };
  });

  // nessun trattamento utile: si salva un segnaposto, cosi' la prossima volta non si riparte da capo
  if (righe.length === 0) {
    righe.push({
      taxon_id: taxon.id,
      fonte: 'PLAZI',
      doc_id: '__nessuno__',
      titolo: 'Nessun trattamento trovato',
      stato: 'scartato',
      motivo_scarto: 'nessun_trattamento',
      punteggio: 0,
      preso_il: new Date().toISOString(),
    });
  }

  const { error: erroreSalva } = await supabaseServer
    .from('fonti_testi')
    .upsert(righe, { onConflict: 'taxon_id,fonte,doc_id' });
  if (erroreSalva) {
    return NextResponse.json({ errore: 'Salvataggio fallito: ' + erroreSalva.message, log: esito.log }, { status: 500 });
  }

  const { data } = await elenca();
  return NextResponse.json({ taxon: taxon.nome_accettato, dallaCache: false, log: esito.log, fonti: riassumi(data) });
}

// risposta compatta: titolo, stato, lunghezza e l'inizio del testo (non tutto)
function riassumi(righe) {
  return righe.map((r) => ({
    doc_id: r.doc_id,
    titolo: r.titolo,
    url: r.url,
    stato: r.stato,
    motivo_scarto: r.motivo_scarto,
    punteggio: r.punteggio,
    licenza: r.licenza,
    lunghezza_testo: r.testo ? r.testo.length : 0,
    inizio_testo: r.testo ? r.testo.slice(0, 700) : null,
  }));
}
