// K4Garden 4.0 - PROVA: pareri di WFO e POWO su un nome, cercati per codice IPNI. Non cambia niente di visibile nell'app.
//   https://k4garden40-8dxq.vercel.app/api/pareri?ipni=295165-1&nome=Betula oycoviensis
//   https://k4garden40-8dxq.vercel.app/api/pareri?col=5FXVF          -> i nomi (con codice IPNI) dei testi di quella scheda
//   aggiungi &rifai=1 per ignorare la memoria
import { NextResponse } from 'next/server';
import { supabaseServer } from '../../../lib/supabase-server';
import { parereWfo, parerePowo, parereWcvp, conMemoria } from '../../../lib/pareriFonti';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export async function GET(req) {
  const p = new URL(req.url).searchParams;
  const sb = supabaseServer;
  const rifai = !!p.get('rifai');
  const fine = Date.now() + 52000;

  const uno = async (ipni, nome) => {
    const [wfo, powo, wcvp] = await Promise.all([
      conMemoria(sb, 'WFO', ipni, () => parereWfo(nome, ipni, fine), { rifai }),
      conMemoria(sb, 'POWO', ipni, () => parerePowo(ipni, nome, fine), { rifai }),
      conMemoria(sb, 'WCVP', ipni, () => parereWcvp(ipni, nome, fine), { rifai }),
    ]);
    return { ipni, nome, ipni_link: `https://www.ipni.org/n/${ipni}`, WFO: wfo, POWO: powo, WCVP: wcvp };
  };

  const col = p.get('col');
  if (col) {
    const { data: t } = await sb.from('taxa').select('id, nome_accettato').eq('col_key', col).maybeSingle();
    if (!t) return NextResponse.json({ errore: 'scheda non trovata' });
    const { data: righe } = await sb.from('fonti_testi').select('ipni_id, nome_origine, autore_origine').eq('taxon_id', t.id).not('ipni_id', 'is', null);
    const visti = new Map();
    for (const r of righe || []) {
      const cod = String(r.ipni_id).split(',')[0].trim();
      if (cod && !visti.has(cod)) visti.set(cod, r.nome_origine);
    }
    const elenco = [...visti].slice(0, 3);
    const out = [];
    for (const [cod, nome] of elenco) out.push(await uno(cod, nome));
    return NextResponse.json({ scheda: t.nome_accettato, nomi_mostrati: elenco.length, nomi_totali: visti.size, risultati: out });
  }

  const ipni = (p.get('ipni') || '').trim();
  const nome = (p.get('nome') || '').trim();
  if (!/^\d+-\d+$/.test(ipni) || !nome) return NextResponse.json({ aiuto: 'Scrivi ?ipni=295165-1&nome=Betula oycoviensis oppure ?col=5FXVF' });
  return NextResponse.json(await uno(ipni, nome));
}
