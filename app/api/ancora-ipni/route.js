// K4Garden 4.0 - riempie il codice IPNI dei testi gia' salvati (colonne ipni_id e ipni_stato di fonti_testi; prima: SQL 62).
//   https://k4garden40-8dxq.vercel.app/api/ancora-ipni            -> lavora su un gruppetto di nomi (n=20) e dice quanti ne restano
//   https://k4garden40-8dxq.vercel.app/api/ancora-ipni?n=30       -> gruppetto piu' grande (massimo 40)
//   https://k4garden40-8dxq.vercel.app/api/ancora-ipni?stato=1    -> solo il riepilogo, senza cercare niente
//   https://k4garden40-8dxq.vercel.app/api/ancora-ipni?riprova=1  -> rimette "da fare" i nomi per cui IPNI non aveva risposto bene ('nessuno' compreso)
// Non cambia NIENTE di visibile nell'app: aggiunge solo il codice accanto a ogni testo.
import { NextResponse } from 'next/server';
import { supabaseServer } from '../../../lib/supabase-server';
import { scegliIpni, codiceIpni } from '../../../lib/ancoraIpni';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const INDIRIZZI = ['https://www.ipni.org/api/1/search?perPage=15&q=', 'https://beta.ipni.org/api/1/search?perPage=15&q='];
const intestazioni = { 'User-Agent': 'K4Garden/4.0', Accept: 'application/json' };

async function chiamaIpni(q) {
  for (const base of INDIRIZZI) {
    try {
      const c = new AbortController();
      const t = setTimeout(() => c.abort(), 12000);
      const r = await fetch(base + encodeURIComponent(q), { headers: intestazioni, signal: c.signal });
      clearTimeout(t);
      if (r.ok) return await r.json();
    } catch (e) {
      // si prova l'altro indirizzo
    }
  }
  return null;
}

async function riepilogo(sb) {
  const conta = async (filtro) => {
    let q = sb.from('fonti_testi').select('id', { count: 'exact', head: true }).not('doc_id', 'like', '\\_\\_%');
    q = filtro(q);
    const { count } = await q;
    return count || 0;
  };
  return {
    da_fare: await conta((q) => q.is('ipni_stato', null)),
    ok: await conta((q) => q.eq('ipni_stato', 'ok')),
    ok_forma: await conta((q) => q.eq('ipni_stato', 'ok_forma')),
    nessuno: await conta((q) => q.eq('ipni_stato', 'nessuno')),
    isonimi: await conta((q) => q.eq('ipni_stato', 'isonimi')),
    ambiguo: await conta((q) => q.eq('ipni_stato', 'ambiguo')),
    senza_autore: await conta((q) => q.eq('ipni_stato', 'senza_autore')),
  };
}

export async function GET(richiesta) {
  const sb = supabaseServer;
  const p = new URL(richiesta.url).searchParams;
  try {
    if (p.get('stato')) return NextResponse.json({ riepilogo: await riepilogo(sb) });
    if (p.get('riprova') === 'tutti') {
      const { error } = await sb.from('fonti_testi').update({ ipni_stato: null, ipni_id: null }).not('ipni_stato', 'is', null);
      if (error) return NextResponse.json({ errore: error.message }, { status: 500 });
      return NextResponse.json({ riepilogo: await riepilogo(sb), nota: 'Tutto rimesso da fare: si riapre il link normale finche da_fare arriva a 0.' });
    }
    if (p.get('forma')) {
      // per il controllo a campione: i nomi "ok_forma" con il nostro autore e quello di IPNI affiancati (e il collegamento a IPNI). Non salva niente.
      const da = Math.max(0, parseInt(p.get('da') || '0', 10) || 0);
      const { data: fo } = await sb.from('fonti_testi').select('nome_origine, autore_origine, ipni_id').eq('ipni_stato', 'ok_forma').order('nome_origine').limit(500);
      const viste = new Map();
      for (const r of fo || []) viste.set(r.nome_origine + '|' + r.autore_origine, r);
      const lista = [...viste.values()].slice(da, da + 12);
      const out = [];
      for (const r of lista) {
        const j = await chiamaIpni(r.nome_origine);
        const x = (j?.results || []).find((y) => codiceIpni(y) === r.ipni_id);
        out.push({ nome: r.nome_origine, autore_nostro: r.autore_origine, autore_ipni: x ? x.authors : '(non ritrovato: apri il collegamento)', collegamento: 'https://www.ipni.org/n/' + r.ipni_id });
      }
      return NextResponse.json({ totale: viste.size, mostrati_da: da, controllo: out, nota: 'Per vedere i successivi si aggiunge &da=12, poi &da=24, e cosi via.' });
    }
    if (p.get('nessuni')) {
      // i primi nomi per cui IPNI non ha trovato niente, con i nomi UGUALI che IPNI ha (di altri autori): per capire se e' una grafia dell'autore. Non salva niente.
      const { data: ness } = await sb.from('fonti_testi').select('nome_origine, autore_origine').eq('ipni_stato', 'nessuno').limit(300);
      const viste = new Map();
      for (const r of ness || []) viste.set(r.nome_origine + '|' + (r.autore_origine || ''), { nome: r.nome_origine, autore: r.autore_origine || '' });
      const out = [];
      for (const c of [...viste.values()].slice(0, 12)) {
        const j = await chiamaIpni(c.nome);
        const uguali = (j?.results || []).filter((x) => String(x.name || '').toLowerCase().replace(/\s+(subsp|ssp|var|f)\.?\s+/, ' ') === c.nome).map((x) => ({ id: x.fqId || x.id, nome: x.name, autori: x.authors }));
        out.push({ nome: c.nome, autore_cercato: c.autore, ipni_ha: j ? uguali : 'IPNI non ha risposto' });
      }
      return NextResponse.json({ nessuni: out });
    }
    if (p.get('ambigui')) {
      // mostra i primi nomi "ambigui" con i candidati che IPNI da' (per capire perche'): non salva niente
      const { data: amb } = await sb.from('fonti_testi').select('nome_origine, autore_origine').eq('ipni_stato', 'ambiguo').limit(300);
      const viste = new Map();
      for (const r of amb || []) viste.set(r.nome_origine + '|' + (r.autore_origine || ''), { nome: r.nome_origine, autore: r.autore_origine || '' });
      const out = [];
      for (const c of [...viste.values()].slice(0, 8)) {
        const j = await chiamaIpni(c.nome);
        out.push({ nome: c.nome, autore: c.autore, ...(j ? scegliIpni(j.results || [], c.nome, c.autore) : { stato: 'IPNI non ha risposto' }) });
      }
      return NextResponse.json({ ambigui: out });
    }
    if (p.get('riprova')) {
      const { error } = await sb.from('fonti_testi').update({ ipni_stato: null }).in('ipni_stato', ['nessuno']);
      if (error) return NextResponse.json({ errore: error.message }, { status: 500 });
      return NextResponse.json({ riepilogo: await riepilogo(sb), nota: 'I nomi "nessuno" sono stati rimessi da fare.' });
    }
    const n = Math.min(40, Math.max(1, parseInt(p.get('n') || '20', 10) || 20));
    const { data: righe, error } = await sb
      .from('fonti_testi')
      .select('nome_origine, autore_origine')
      .is('ipni_stato', null)
      .not('nome_origine', 'is', null)
      .not('doc_id', 'like', '\\_\\_%')
      .limit(400);
    if (error) return NextResponse.json({ errore: 'Controlla di aver lanciato il file SQL 62: ' + error.message }, { status: 500 });
    const coppie = new Map();
    for (const r of righe || []) {
      const k = r.nome_origine + '|' + (r.autore_origine || '');
      if (!coppie.has(k)) coppie.set(k, { nome: r.nome_origine, autore: r.autore_origine || '' });
    }
    const lavoro = [...coppie.values()].slice(0, n);
    const inizio = Date.now();
    const esito = [];
    let erroriDiSeguito = 0;
    for (const c of lavoro) {
      if (Date.now() - inizio > 48000) break; // resta tempo per rispondere
      let s;
      if (!c.autore.trim()) {
        s = { stato: 'senza_autore', ipni_id: null, candidati: [] };
      } else {
        const j = await chiamaIpni(c.nome);
        if (!j) {
          erroriDiSeguito++;
          esito.push({ nome: c.nome, autore: c.autore, stato: 'IPNI non ha risposto (si riprova)' });
          if (erroriDiSeguito >= 3) break;
          continue;
        }
        erroriDiSeguito = 0;
        let risultati = j.results || [];
        s = scegliIpni(risultati, c.nome, c.autore);
        if (s.stato === 'nessuno') {
          // IPNI ordina per somiglianza e puo' non mostrare il nome cercato: si riprova con l'autore e, per i nomi a tre parole, con il rango
          const parole = c.nome.split(' ');
          const varianti = [c.nome + ' ' + c.autore];
          if (parole.length === 3) for (const rg of ['subsp.', 'var.', 'f.']) varianti.push(parole[0] + ' ' + parole[1] + ' ' + rg + ' ' + parole[2]);
          for (const v of varianti) {
            if (Date.now() - inizio > 45000) break;
            const jj = await chiamaIpni(v);
            if (jj) risultati = risultati.concat(jj.results || []);
          }
          s = scegliIpni(risultati, c.nome, c.autore);
        }
      }
      const dati = { ipni_id: s.ipni_id, ipni_stato: s.stato };
      let e2 = null;
      if (c.autore) {
        ({ error: e2 } = await sb.from('fonti_testi').update(dati).eq('nome_origine', c.nome).eq('autore_origine', c.autore).is('ipni_stato', null));
      } else {
        // autore assente: nel database puo' essere vuoto oppure null
        ({ error: e2 } = await sb.from('fonti_testi').update(dati).eq('nome_origine', c.nome).eq('autore_origine', '').is('ipni_stato', null));
        if (!e2) ({ error: e2 } = await sb.from('fonti_testi').update(dati).eq('nome_origine', c.nome).is('autore_origine', null).is('ipni_stato', null));
      }
      esito.push({ nome: c.nome, autore: c.autore, stato: e2 ? 'errore salvataggio: ' + e2.message : s.stato, ipni_id: s.ipni_id, candidati: s.stato === 'ambiguo' ? s.candidati : undefined });
      await new Promise((r) => setTimeout(r, 250)); // senza martellare IPNI
    }
    return NextResponse.json({ elaborati: esito.length, esito, riepilogo: await riepilogo(sb), nota: 'Se da_fare e\' ancora maggiore di zero, si riapre lo stesso link.' });
  } catch (e) {
    return NextResponse.json({ errore: e.message }, { status: 500 });
  }
}
