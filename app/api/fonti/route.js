// /api/fonti?col=77VBG   (col = codice COL del taxon, quello in taxa.col_key)
// Raccoglie i testi descrittivi da piu' fonti (Plazi, WFO) e li salva in "fonti_testi".
// Per ogni fonte: se i testi sono gia' salvati li legge da li' (veloce), altrimenti li cerca, li controlla e li salva.
//   &fonte=plazi | wfo   lavora solo su quella fonte
//   &rifai=1             cerca di nuovo (anche se ci sono gia')
import { NextResponse } from 'next/server';
import { supabaseServer } from '../../../lib/supabase-server';
import { cercaPlazi, valutaTestoBotanico } from '../../../lib/plazi';
import { cercaWfo } from '../../../lib/wfo';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

// Ogni fonte: nome nella tabella + funzione di ricerca. Aggiungere una fonte = aggiungere una riga qui.
const FONTI = [
  { nome: 'PLAZI', chiave: 'plazi', cerca: (t) => cercaPlazi(t.nome_accettato) },
  { nome: 'WFO', chiave: 'wfo', cerca: (t) => cercaWfo(t.nome_accettato, t.autore) },
];

export async function GET(richiesta) {
  const parametri = new URL(richiesta.url).searchParams;
  const col = (parametri.get('col') || '').trim();
  const rifai = parametri.get('rifai') === '1';
  const soloFonte = (parametri.get('fonte') || '').toLowerCase();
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

  const elenca = async (nomeFonte) => {
    const { data, error } = await supabaseServer
      .from('fonti_testi')
      .select('id, fonte, doc_id, titolo, url, lingua, licenza, stato, motivo_scarto, punteggio, preso_il, testo')
      .eq('taxon_id', taxon.id)
      .eq('fonte', nomeFonte)
      .order('punteggio', { ascending: false });
    return { data: data || [], error };
  };

  const resoconto = [];
  for (const fonte of FONTI) {
    if (soloFonte && soloFonte !== fonte.chiave) continue;

    if (!rifai) {
      const { data, error } = await elenca(fonte.nome);
      if (error) return NextResponse.json({ errore: error.message }, { status: 500 });
      if (data.length > 0) {
        resoconto.push({ fonte: fonte.nome, dallaCache: true, testi: riassumi(data) });
        continue;
      }
    }

    let esito;
    try {
      esito = await fonte.cerca(taxon);
    } catch (e) {
      resoconto.push({ fonte: fonte.nome, errore: 'non risponde: ' + e.message });
      continue;
    }
    // ricerca fallita: non si salva niente (altrimenti si ricorderebbe un "nessun testo" falso)
    if (!esito.riuscita) {
      resoconto.push({ fonte: fonte.nome, errore: 'non ha risposto bene: riprova tra poco (non ho salvato niente)', log: esito.log });
      continue;
    }

    const righe = esito.documenti.map((d) => {
      const v = valutaTestoBotanico(d.corpo);
      return {
        taxon_id: taxon.id,
        fonte: fonte.nome,
        doc_id: d.docId,
        url: d.url,
        titolo: [d.titolo, d.autori, d.anno].filter(Boolean).join(' · '),
        lingua: d.lingua || null,
        testo: d.corpo,
        licenza: d.licenza || 'da verificare',
        stato: v.valido ? 'approvato' : 'scartato',
        motivo_scarto: v.motivo,
        punteggio: v.punteggio,
        preso_il: new Date().toISOString(),
      };
    });

    // la ricerca ha risposto ma non c'e' niente: segnaposto, cosi' la prossima volta non si riparte da capo
    if (righe.length === 0) {
      righe.push({
        taxon_id: taxon.id,
        fonte: fonte.nome,
        doc_id: '__nessuno__',
        titolo: 'Nessun testo trovato',
        stato: 'scartato',
        motivo_scarto: 'nessun_testo',
        punteggio: 0,
        preso_il: new Date().toISOString(),
      });
    }

    const { error: erroreSalva } = await supabaseServer
      .from('fonti_testi')
      .upsert(righe, { onConflict: 'taxon_id,fonte,doc_id' });
    if (erroreSalva) {
      resoconto.push({ fonte: fonte.nome, errore: 'salvataggio fallito: ' + erroreSalva.message, log: esito.log });
      continue;
    }
    const { data } = await elenca(fonte.nome);
    resoconto.push({ fonte: fonte.nome, dallaCache: false, log: esito.log, testi: riassumi(data) });
  }

  return NextResponse.json({ taxon: taxon.nome_accettato, fonti: resoconto });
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
