'use client';

import { useState } from 'react';
import { PannelloInfo, PannelloAiuto, PannelloFeedback } from './Aiuto';
import InstallaApp from './InstallaApp';
import { useLingua, LINGUE, NOMI_LINGUE, cambiaLingua } from '../lib/i18n';

// Pulsanti della Home: Info, Aiuto, Feedback, selettore Lingua + "Installa l'App".
export default function PulsantiHome() {
  const { l, tr } = useLingua();
  const [aperto, setAperto] = useState(null); // 'info' | 'aiuto' | 'feedback'
  const chiudi = () => setAperto(null);
  const stile = 'rounded border border-gray-400 bg-white/80 px-3 py-1.5 text-sm text-gray-700 hover:bg-gray-50';
  return (
    <div>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => setAperto('info')} className={stile}>ℹ️ {tr('b_info')}</button>
        <button type="button" onClick={() => setAperto('aiuto')} className={stile}>❓ {tr('b_aiuto')}</button>
        <button type="button" onClick={() => setAperto('feedback')} className={stile}>✉️ {tr('b_feedback')}</button>
        <select value={l} onChange={(e) => cambiaLingua(e.target.value)} aria-label={tr('lingua')} title={tr('lingua')} className={stile}>
          {LINGUE.map((x) => (
            <option key={x} value={x}>🌐 {NOMI_LINGUE[x]}</option>
          ))}
        </select>
      </div>
      <InstallaApp />
      {aperto === 'info' && <PannelloInfo onChiudi={chiudi} />}
      {aperto === 'aiuto' && <PannelloAiuto onChiudi={chiudi} />}
      {aperto === 'feedback' && <PannelloFeedback onChiudi={chiudi} />}
    </div>
  );
}
