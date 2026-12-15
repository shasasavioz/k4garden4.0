'use client';

import { useState } from 'react';
import { PannelloInfo, PannelloAiuto, PannelloFeedback } from './Aiuto';
import InstallaApp from './InstallaApp';

// I tre pulsanti della Home (Info, Aiuto, Feedback) + "Installa l'App".
export default function PulsantiHome() {
  const [aperto, setAperto] = useState(null); // 'info' | 'aiuto' | 'feedback'
  const chiudi = () => setAperto(null);
  const stile = 'rounded border border-gray-400 px-3 py-1.5 text-sm text-gray-700 hover:bg-gray-50';
  return (
    <div>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => setAperto('info')} className={stile}>ℹ️ Info</button>
        <button type="button" onClick={() => setAperto('aiuto')} className={stile}>❓ Aiuto</button>
        <button type="button" onClick={() => setAperto('feedback')} className={stile}>✉️ Feedback</button>
      </div>
      <InstallaApp />
      {aperto === 'info' && <PannelloInfo onChiudi={chiudi} />}
      {aperto === 'aiuto' && <PannelloAiuto onChiudi={chiudi} />}
      {aperto === 'feedback' && <PannelloFeedback onChiudi={chiudi} />}
    </div>
  );
}
