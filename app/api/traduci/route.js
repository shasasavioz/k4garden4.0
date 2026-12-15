// /api/traduci  (POST { lingua: 'en', frasi: ['foglie glabre', ...] })  ->  { t: { 'foglie glabre': 'leaves glabrous', ... } }
// L'italiano resta SEMPRE l'originale (tabella "caratteri"). Qui si traducono, una volta sola per lingua, le frasi gia' verificate
// e si salvano in "traduzioni" (chiave: testo italiano + lingua), cosi' valgono per tutte le schede e per tutti gli utenti di quella lingua.
// Controlli: solo frasi che esistono davvero in "caratteri"; i numeri devono essere identici; se qualcosa non torna resta l'italiano.
import { createHash } from 'crypto';
import { NextResponse } from 'next/server';
import { supabaseServer } from '../../../lib/supabase-server';
import { chiediGemini } from '../../../lib/gemini';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const LINGUE = { en: 'English', de: 'German', fr: 'French', es: 'Spanish' };
const hash = (t) => createHash('md5').update(t).digest('hex');
const numeri = (t) => (String(t).match(/\d+(?:[.,]\d+)?/g) || []).map((n) => n.replace(',', '.')).sort().join('|');

export async function POST(richiesta) {
  let corpo;
  try {
    corpo = await richiesta.json();
  } catch (e) {
    return NextResponse.json({ errore: 'JSON non valido' }, { status: 400 });
  }
  const lingua = String(corpo?.lingua || '');
  if (!LINGUE[lingua]) return NextResponse.json({ t: {} });
  const frasi = [...new Set((Array.isArray(corpo?.frasi) ? corpo.frasi : []).map((f) => String(f || '').trim()).filter((f) => f && f.length <= 400))].slice(0, 60);
  if (!frasi.length) return NextResponse.json({ t: {} });

  const t = {};
  const { data: gia } = await supabaseServer.from('traduzioni').select('originale, tradotto').eq('lingua', lingua).in('hash', frasi.map(hash));
  for (const r of gia || []) t[r.originale] = r.tradotto;

  const mancanti = frasi.filter((f) => !(f in t));
  if (mancanti.length) {
    // solo frasi che esistono davvero tra i caratteri salvati (nessuno puo' far tradurre testo qualsiasi)
    const { data: esistenti } = await supabaseServer.from('caratteri').select('dettaglio').in('dettaglio', mancanti);
    const ok = new Set((esistenti || []).map((r) => r.dettaglio));
    const daFare = mancanti.filter((f) => ok.has(f));
    if (daFare.length) {
      const prompt =
        'Traduci in ' + LINGUE[lingua] + ' queste brevi frasi di descrizione botanica (scritte in italiano). Regole: usa la terminologia botanica corretta della lingua di arrivo; ' +
        'non aggiungere, togliere o spiegare nulla; mantieni identici numeri, misure e unita\'; non tradurre nomi latini di piante. ' +
        'Rispondi SOLO con JSON: {"t":[{"i":1,"x":"traduzione"}, ...]} con lo stesso numero d\'ordine i.\n\n' +
        daFare.map((f, i) => (i + 1) + '. ' + f).join('\n');
      const ia = await chiediGemini(prompt, { maxToken: 8192 });
      if (!ia.errore) {
        const nuove = [];
        for (const r of Array.isArray(ia.json?.t) ? ia.json.t : []) {
          const orig = daFare[(Number(r?.i) || 0) - 1];
          const x = String(r?.x || '').trim();
          if (!orig || !x || x.length > orig.length * 3 + 20) continue;
          if (numeri(orig) !== numeri(x)) continue; // i numeri devono essere identici
          t[orig] = x;
          nuove.push({ hash: hash(orig), lingua, originale: orig, tradotto: x });
        }
        if (nuove.length) await supabaseServer.from('traduzioni').upsert(nuove, { onConflict: 'hash,lingua' });
      }
    }
  }
  return NextResponse.json({ t });
}
