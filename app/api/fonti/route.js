// /api/fonti?col=77VBG   (col = codice COL del taxon, quello in taxa.col_key)
// Raccoglie i testi descrittivi da piu' fonti (Plazi, WFO) e li salva in "fonti_testi".
// Per ogni fonte: se i testi sono gia' salvati li legge da li' (veloce), altrimenti li cerca, li controlla e li salva.
//   &fonte=plazi | wfo   lavora solo su quella fonte
//   &rifai=1             cerca di nuovo (anche se ci sono gia')
//   &sinonimo=Nome       cerca i testi sotto il nome di un SINONIMO (secondo COL XR) e li salva nella scheda del taxon accettato
import { NextResponse } from 'next/server';
import { supabaseServer } from '../../../lib/supabase-server';
import { cercaPlazi, valutaTestoBotanico } from '../../../lib/plazi';
import { cercaWfo } from '../../../lib/wfo';
import { cercaTela } from '../../../lib/tela';
import { cercaBhl } from '../../../lib/bhl';
import { cercaChiaviBhl } from '../../../lib/bhlChiavi';
import { cercaFloraBulgaria } from '../../../lib/floraBulgaria';
import { cercaIpni } from '../../../lib/ipni';
import { chiaveNome } from '../../../lib/testiPerNome';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

// sottospecie/varieta' VERA: tre parole col secondo e il terzo diversi. L'autonimo ("Hedera helix" rango SUBSPECIES, o "Hedera helix helix") e' la specie stessa: i testi della specie valgono.
const infra = (rango, nome) => {
  if (!['SUBSPECIES', 'VARIETY'].includes(String(rango || '').toUpperCase())) return false;
  const p = String(nome || '').trim().split(/\s+/);
  return p.length >= 3 && p[2].toLowerCase() !== p[1].toLowerCase();
};
// un NOME infraspecifico (3 parole, la terza diversa dalla seconda) cercato in PLAZI/WFO darebbe il testo della SPECIE di un altro binomio (es. Alyssum montanum macrocarpum -> A. montanum): vietato, qualunque sia il rango scritto
const infraNome = (nome) => {
  const p = String(nome || '').trim().split(/\s+/);
  if (p.length >= 2 && /^[x×]$/i.test(p[1])) return p.length >= 5; // ibridi: «Salix × rubens» e' una specie
  return p.length >= 3 && p[2].toLowerCase() !== p[1].toLowerCase();
};
const soloSpecie = (n) => ({ documenti: [], log: [n + ': fonte a livello di specie, non usata per sottospecie/varieta\''], riuscita: true });

// Ogni fonte: nome nella tabella + funzione di ricerca. Aggiungere una fonte = aggiungere una riga qui.
const FONTI = [
  // PLAZI e WFO cercano per binomio (specie): per sottospecie e varieta' darebbero il testo della SPECIE, vietato -> nessun testo
  { nome: 'PLAZI', chiave: 'plazi', cerca: (nome, autore, rango) => (infra(rango, nome) || infraNome(nome) ? soloSpecie('PLAZI') : cercaPlazi(nome)) },
  { nome: 'WFO', chiave: 'wfo', cerca: (nome, autore, rango) => (infra(rango, nome) || infraNome(nome) ? soloSpecie('WFO') : cercaWfo(nome, autore)) },
  // chiavi dicotomiche di BHL lette a ritroso: usa l'AI (costo), quindi solo se richiesta (&fonte=chiavi): lo fa il lavoro notturno
  // flora bulgara (Stoyanov et al. 2021) letta dalla tabella flora_bulgaria: veloce, nessun costo
  { nome: 'FLORA_BG', chiave: 'bg', cerca: (nome, autore, rango, sinonimi) => cercaFloraBulgaria(nome, rango, sinonimi) },
  // protologo (citazione originale) secondo IPNI, letto in BHL se IPNI da' il collegamento: lo chiama il lavoro notturno (&fonte=ipni)
  { nome: 'IPNI', chiave: 'ipni', soloEsplicita: true, cerca: (nome, autore, rango, sinonimi) => cercaIpni(nome, rango, autore, sinonimi) },
  { nome: 'BHL-CHIAVE', chiave: 'chiavi', soloEsplicita: true, cerca: (nome, autore, rango, sinonimi) => cercaChiaviBhl(nome, rango, sinonimi) },
  { nome: 'TELA', chiave: 'tela', cerca: (nome, autore, rango) => cercaTela(nome, rango) }, // Description de Coste (pubblico dominio, in francese)
  // BHL: flore antiche fino al 1929. Cerca da solo anche sotto alcuni sinonimi; per questo parte solo se richiesta (&fonte=bhl), non nelle ricerche normali
  { nome: 'BHL', chiave: 'bhl', soloEsplicita: true, cerca: async (nome, autore, rango, sinonimi) => {
      const t0 = Date.now();
      const esito = await cercaBhl(nome, rango, sinonimi, autore);
      // se l'indice dei nomi non ha dato nulla, si leggono le pagine delle flore cercando le voci numerate con il nome abbreviato (senza AI, tempo corto)
      if (esito.riuscita && !(esito.documenti || []).length && Date.now() - t0 < 12000) {
        try {
          const v = await cercaChiaviBhl(nome, rango, sinonimi, { senzaAI: true, tempoMax: 12000, maxPagine: 60, senzaNomiGrandi: true });
          esito.documenti = v.documenti;
          esito.log = [...(esito.log || []), ...(v.log || []).map((x) => 'voci: ' + x)];
        } catch (e) {
          esito.log = [...(esito.log || []), 'voci: ' + e.message];
        }
      }
      return esito;
    } },
];

// Il segnaposto "nessun testo trovato" ricorda che la ricerca e' stata fatta, ma non vale per sempre: scade dopo un tempo diverso per ogni fonte
// e quando cambia VERSIONE_RICERCA (si cambia ogni volta che una correzione puo' far trovare testi prima introvabili).
const VERSIONE_RICERCA = 'v5'; // v4: BHL legge piu' pagine per volume (v5: chiavi senza limite d'anno, nome in qualunque punto della riga; BHL senza limite del 1929)
// quanto vale il segnaposto «nessun testo» per fonte: BHL e Plazi cambiano poco (si ricontrolla solo quando cambia la versione della ricerca o ogni 6 mesi);
// WFO e Tela possono aggiungere pagine, e Tela era in manutenzione
const GIORNI_SEGNAPOSTO = { IPNI: 60, FLORA_BG: 30, 'BHL-CHIAVE': 180, BHL: 180, PLAZI: 90, WFO: 30, TELA: 7 };
const MOTIVO_NESSUNO = 'nessun_testo_' + VERSIONE_RICERCA;
function segnapostoScaduto(r) {
  if (r.doc_id !== '__nessuno__') return false;
  if (r.motivo_scarto !== MOTIVO_NESSUNO) return true;
  const ms = Date.parse(r.preso_il || '') || 0;
  return Date.now() - ms > (GIORNI_SEGNAPOSTO[r.fonte] || 30) * 86400000;
}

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
    .select('id, nome_accettato, autore, rango, dati')
    .eq('col_key', col)
    .maybeSingle();
  if (erroreTaxon) return NextResponse.json({ errore: erroreTaxon.message }, { status: 500 });
  if (!taxon) {
    return NextResponse.json({ errore: 'Taxon non trovato in "taxa". Cercalo prima con /api/cerca.' }, { status: 404 });
  }

  const sinonimoRichiesto = (parametri.get('sinonimo') || '').trim();
  if (sinonimoRichiesto) {
    return await cercaSottoSinonimo(taxon, sinonimoRichiesto, rifai, soloFonte);
  }

  const elenca = async (nomeFonte) => {
    const { data, error } = await supabaseServer
      .from('fonti_testi')
      .select('id, fonte, doc_id, titolo, url, lingua, licenza, stato, motivo_scarto, punteggio, preso_il, testo')
      .eq('taxon_id', taxon.id)
      .eq('fonte', nomeFonte)
      .not('doc_id', 'like', '__sin__%')
      .order('punteggio', { ascending: false });
    return { data: data || [], error };
  };

  const resoconto = [];
  let nuoviApprovati = 0;
  for (const fonte of FONTI) {
    if (soloFonte && soloFonte !== fonte.chiave) continue;
    if (fonte.soloEsplicita && soloFonte !== fonte.chiave) continue;

    if (!rifai) {
      const { data, error } = await elenca(fonte.nome);
      if (error) return NextResponse.json({ errore: error.message }, { status: 500 });
      if (data.some((r) => !segnapostoScaduto(r))) {
        resoconto.push({ fonte: fonte.nome, dallaCache: true, testi: riassumi(data) });
        continue;
      }
    }

    let esito;
    try {
      esito = await fonte.cerca(taxon.nome_accettato, taxon.autore, taxon.rango, taxon.dati?.sinonimi || []);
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
      const v = d.valido ? { valido: true, punteggio: d.punteggio || 10, motivo: null } : valutaTestoBotanico(d.corpo);
      return {
        taxon_id: taxon.id,
        nome_origine: chiaveNome(taxon.nome_accettato), // il nome con cui il testo e' stato cercato: se COL XR cambia i taxa, il testo segue il nome
        autore_origine: taxon.autore || '',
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
        motivo_scarto: MOTIVO_NESSUNO,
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
    nuoviApprovati += righe.filter((r) => r.stato === 'approvato').length;
    const { data } = await elenca(fonte.nome);
    resoconto.push({ fonte: fonte.nome, dallaCache: false, log: esito.log, testi: riassumi(data) });
  }

  return NextResponse.json({ taxon: taxon.nome_accettato, nuoviApprovati, fonti: resoconto });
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

// Cerca i testi sotto il nome di un sinonimo. Il nome deve essere nell'elenco dei sinonimi di COL XR salvato nella scheda.
// I testi trovati vengono salvati nella scheda del taxon ACCETTATO (con "[sin. Nome]" nel titolo); un segnaposto "__sin__:Nome" ricorda che la ricerca è fatta.
async function cercaSottoSinonimo(taxon, nome, rifai, soloFonte) {
  const sin = (taxon.dati?.sinonimi || []).find((x) => x.cercabile && (x.nome === nome || x.nomeCompleto === nome));
  if (!sin) {
    return NextResponse.json({ errore: 'Questo nome non è un sinonimo cercabile secondo COL XR: ' + nome }, { status: 400 });
  }
  const resoconto = [];
  let nuoviApprovati = 0;
  for (const fonte of FONTI) {
    if (soloFonte && soloFonte !== fonte.chiave) continue;
    if (fonte.soloEsplicita && soloFonte !== fonte.chiave) continue;
    const segnaposto = '__sin__:' + sin.nome;

    if (!rifai) {
      const { data: fatto } = await supabaseServer
        .from('fonti_testi')
        .select('id')
        .eq('taxon_id', taxon.id)
        .eq('fonte', fonte.nome)
        .eq('doc_id', segnaposto)
        .limit(1);
      if (fatto && fatto.length) {
        resoconto.push({ fonte: fonte.nome, dallaCache: true });
        continue;
      }
    }

    let esito;
    try {
      esito = ['plazi', 'wfo'].includes(fonte.chiave) && infra(taxon.rango, taxon.nome_accettato)
        ? soloSpecie(fonte.nome) // scheda di sottospecie/varieta': niente testi di specie nemmeno sotto i sinonimi
        : await fonte.cerca(sin.nome, sin.autore, sin.rango);
    } catch (e) {
      resoconto.push({ fonte: fonte.nome, errore: 'non risponde: ' + e.message });
      continue;
    }
    if (!esito.riuscita) {
      resoconto.push({ fonte: fonte.nome, errore: 'non ha risposto bene (non ho salvato niente)', log: esito.log });
      continue;
    }

    const righe = esito.documenti.map((d) => {
      const v = d.valido ? { valido: true, punteggio: d.punteggio || 10, motivo: null } : valutaTestoBotanico(d.corpo);
      return {
        taxon_id: taxon.id,
        nome_origine: chiaveNome(sin.nome),
        autore_origine: sin.autore || '',
        fonte: fonte.nome,
        doc_id: d.docId,
        url: d.url,
        titolo: '[sin. ' + sin.nome + '] ' + [d.titolo, d.autori, d.anno].filter(Boolean).join(' · '),
        lingua: d.lingua || null,
        testo: d.corpo,
        licenza: d.licenza || 'da verificare',
        stato: v.valido ? 'approvato' : 'scartato',
        motivo_scarto: v.motivo,
        punteggio: v.punteggio,
        preso_il: new Date().toISOString(),
      };
    });
    if (righe.length) {
      // se lo stesso documento c'è già (trovato con un altro nome) resta com'è
      const { data: nuovi, error } = await supabaseServer
        .from('fonti_testi')
        .upsert(righe, { onConflict: 'taxon_id,fonte,doc_id', ignoreDuplicates: true })
        .select('id, stato');
      if (error) {
        resoconto.push({ fonte: fonte.nome, errore: 'salvataggio fallito: ' + error.message });
        continue;
      }
      nuoviApprovati += (nuovi || []).filter((r) => r.stato === 'approvato').length;
    }
    await supabaseServer.from('fonti_testi').upsert(
      [{ taxon_id: taxon.id, fonte: fonte.nome, doc_id: segnaposto, titolo: 'Ricerca fatta sotto il sinonimo ' + sin.nome, stato: 'scartato', motivo_scarto: 'ricerca_sinonimo', punteggio: 0, preso_il: new Date().toISOString() }],
      { onConflict: 'taxon_id,fonte,doc_id' }
    );
    resoconto.push({ fonte: fonte.nome, dallaCache: false, trovati: righe.length, log: esito.log });
  }
  return NextResponse.json({ taxon: taxon.nome_accettato, sinonimo: sin.nome, nuoviApprovati, fonti: resoconto });
}
