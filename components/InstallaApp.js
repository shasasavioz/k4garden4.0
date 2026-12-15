'use client';

import { useEffect, useState } from 'react';
import { useLingua } from '../lib/i18n';

// Pulsante "Installa l'App": su Android/Chrome apre la finestra di installazione; su iPhone spiega i due passaggi.
export default function InstallaApp() {
  const { tr } = useLingua();
  const [evento, setEvento] = useState(null);
  const [installata, setInstallata] = useState(false);
  const [aiuto, setAiuto] = useState(false);
  const [iphone, setIphone] = useState(false);

  useEffect(() => {
    try {
      if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
      setIphone(/iphone|ipad|ipod/i.test(navigator.userAgent));
      if (window.matchMedia('(display-mode: standalone)').matches || navigator.standalone) setInstallata(true);
    } catch (e) { /* niente */ }
    const prima = (e) => { e.preventDefault(); setEvento(e); };
    const dopo = () => setInstallata(true);
    window.addEventListener('beforeinstallprompt', prima);
    window.addEventListener('appinstalled', dopo);
    return () => { window.removeEventListener('beforeinstallprompt', prima); window.removeEventListener('appinstalled', dopo); };
  }, []);

  if (installata) return null;

  async function clic() {
    if (evento) {
      evento.prompt();
      try { await evento.userChoice; } catch (e) { /* niente */ }
      setEvento(null);
    } else setAiuto(true);
  }

  return (
    <div className="mt-3">
      <button type="button" onClick={clic} className="rounded border border-green-800 px-3 py-1.5 text-sm text-green-900 hover:bg-green-50">
        📲 {tr('b_installa')}
      </button>
      {aiuto && (
        <p className="mt-2 rounded border border-gray-300 bg-gray-50 p-3 text-sm text-gray-700">
          {iphone ? tr('inst_iphone') : tr('inst_altro')}
        </p>
      )}
    </div>
  );
}
