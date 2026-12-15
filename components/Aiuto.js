'use client';

import { useMemo, useState } from 'react';
import { useLingua } from '../lib/i18n';
import { INFO, FONTI_INFO, FAQ } from '../lib/aiutoTesti';

// I testi di Info e Aiuto (in 5 lingue, scritti a mano) sono in lib/aiutoTesti.js.

// ====== PANNELLI ======

function Finestra({ titolo, onChiudi, children }) {
  const { tr } = useLingua();
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/40 p-3 sm:p-8" onClick={onChiudi}>
      <div className="w-full max-w-xl rounded-lg bg-white p-4 shadow-xl sm:p-6" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-3">
          <h2 className="text-lg font-semibold">{titolo}</h2>
          <button type="button" onClick={onChiudi} className="rounded border border-gray-300 px-2 py-0.5 text-sm text-gray-700" aria-label={tr('chiudi')}>
            ✕
          </button>
        </div>
        <div className="mt-3 text-sm text-gray-800">{children}</div>
      </div>
    </div>
  );
}

const pulisci = (t) => String(t || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

export function PannelloInfo({ onChiudi }) {
  const { l } = useLingua();
  const T = INFO[l] || INFO.en;
  const fonti = FONTI_INFO[l] || FONTI_INFO.en;
  return (
    <Finestra titolo={T.titolo} onChiudi={onChiudi}>
      <p className="text-green-900">{T.sub}</p>
      <p className="mt-3">{T.p1}</p>
      <p className="mt-3">{T.p2}</p>
      <p className="mt-3">{T.p3}</p>
      <h3 className="mt-4 font-semibold">{T.fonti}</h3>
      <ul className="mt-1 list-disc space-y-1 pl-5">
        {fonti.map(([n, d]) => (
          <li key={n}>
            <span className="font-medium">{n}</span>: {d}
          </li>
        ))}
      </ul>
      <p className="mt-4 rounded border border-gray-200 bg-gray-50 p-3 text-xs text-gray-700">
        {T.n1}
        <br />
        {T.n2}
        <br />
        {T.n3}
      </p>
      <p className="mt-3 text-xs text-gray-500">{T.dir}</p>
    </Finestra>
  );
}

export function PannelloAiuto({ onChiudi }) {
  const { l, tr } = useLingua();
  const AIUTO = FAQ[l] || FAQ.en;
  const [q, setQ] = useState('');
  const risultati = useMemo(() => {
    const parole = pulisci(q).split(/[^a-z0-9]+/).filter((w) => w.length >= 3);
    if (!parole.length) return AIUTO.map((x) => ({ x, p: 0 }));
    return AIUTO.map((x) => {
      const dom = pulisci(x.d);
      const resto = pulisci(x.k + ' ' + x.r);
      let p = 0;
      for (const w of parole) {
        if (dom.includes(w)) p += 3;
        if (resto.includes(w)) p += 1;
      }
      return { x, p };
    })
      .filter((o) => o.p > 0)
      .sort((a, b) => b.p - a.p);
  }, [q, AIUTO]);

  return (
    <Finestra titolo={tr('b_aiuto')} onChiudi={onChiudi}>
      <input
        type="search"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder={tr('ai_cerca_ph')}
        className="w-full rounded border border-gray-300 px-3 py-2 text-sm"
        autoFocus
      />
      {risultati.length === 0 && (
        <p className="mt-3 rounded border border-yellow-300 bg-yellow-50 p-3">{tr('ai_nulla')}</p>
      )}
      <div className="mt-3 space-y-2">
        {risultati.map(({ x }) => (
          <details key={x.d} className="rounded border border-gray-200 p-2" open={!!q.trim() && risultati.length <= 3}>
            <summary className="cursor-pointer font-medium">{x.d}</summary>
            <p className="mt-2 text-gray-700">{x.r}</p>
          </details>
        ))}
      </div>
    </Finestra>
  );
}

export function PannelloFeedback({ onChiudi }) {
  const { tr } = useLingua();
  const [tipo, setTipo] = useState('errore');
  const [messaggio, setMessaggio] = useState('');
  const [pianta, setPianta] = useState('');
  const [contatto, setContatto] = useState('');
  const [trappola, setTrappola] = useState('');
  const [stato, setStato] = useState('fermo'); // fermo | invio | ok | errore

  async function invia(e) {
    e.preventDefault();
    if (messaggio.trim().length < 5) return;
    setStato('invio');
    try {
      const r = await fetch('/api/feedback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tipo, messaggio, pianta, contatto, trappola }),
      });
      setStato(r.ok ? 'ok' : 'errore');
    } catch (err) {
      setStato('errore');
    }
  }

  return (
    <Finestra titolo={tr('b_feedback')} onChiudi={onChiudi}>
      {stato === 'ok' ? (
        <div>
          <p className="rounded border border-green-300 bg-green-50 p-3">{tr('fb_ok')}</p>
          <button type="button" onClick={onChiudi} className="mt-3 rounded bg-green-800 px-3 py-1.5 text-white">
            {tr('chiudi')}
          </button>
        </div>
      ) : (
        <form onSubmit={invia} className="space-y-3">
          <label className="block">
            <span className="text-xs text-gray-600">{tr('fb_tipo')}</span>
            <select value={tipo} onChange={(e) => setTipo(e.target.value)} className="mt-1 w-full rounded border border-gray-300 px-2 py-2">
              <option value="errore">{tr('fb_errore')}</option>
              <option value="suggerimento">{tr('fb_sugg')}</option>
              <option value="mancante">{tr('fb_manca')}</option>
              <option value="altro">{tr('fb_altro')}</option>
            </select>
          </label>
          <label className="block">
            <span className="text-xs text-gray-600">{tr('fb_pianta')}</span>
            <input value={pianta} onChange={(e) => setPianta(e.target.value)} maxLength={120} className="mt-1 w-full rounded border border-gray-300 px-3 py-2" />
          </label>
          <label className="block">
            <span className="text-xs text-gray-600">{tr('fb_msg')}</span>
            <textarea value={messaggio} onChange={(e) => setMessaggio(e.target.value)} rows={5} maxLength={2000} className="mt-1 w-full rounded border border-gray-300 px-3 py-2" required />
          </label>
          <label className="block">
            <span className="text-xs text-gray-600">{tr('fb_email')}</span>
            <input value={contatto} onChange={(e) => setContatto(e.target.value)} maxLength={120} className="mt-1 w-full rounded border border-gray-300 px-3 py-2" />
          </label>
          {/* campo nascosto: i programmi automatici lo riempiono, le persone no */}
          <input value={trappola} onChange={(e) => setTrappola(e.target.value)} tabIndex={-1} autoComplete="off" className="hidden" aria-hidden="true" />
          {stato === 'errore' && <p className="rounded border border-red-300 bg-red-50 p-2 text-red-800">{tr('fb_ko')}</p>}
          <button type="submit" disabled={stato === 'invio'} className="rounded bg-green-800 px-4 py-2 text-white disabled:opacity-60">
            {stato === 'invio' ? tr('fb_invio') : tr('fb_invia')}
          </button>
        </form>
      )}
    </Finestra>
  );
}
