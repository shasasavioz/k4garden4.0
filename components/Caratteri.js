'use client';

import { useEffect, useState } from 'react';
import { useLingua } from '../lib/i18n';
import { useTraduzioni } from '../lib/useTraduzioni';

// Caratteri di un taxon, letti dal database (se mancano, si preparano la prima volta: ci vuole qualche secondo).
export default function Caratteri({ colKey, sinonimiDaCercare = [], escludi = [] }) {
  const esc = escludi.length ? '&escludi=' + encodeURIComponent(escludi.join('|')) : '';
  const { tr } = useLingua();
  const [stato, setStato] = useState('carico'); // carico | fatto | vuoto | errore
  const [lista, setLista] = useState([]);
  const [messaggio, setMessaggio] = useState('');
  const [curatore, setCuratore] = useState(false);
  const [avanzamento, setAvanzamento] = useState('');
  const dett = useTraduzioni(lista);

  useEffect(() => {
    setCuratore(new URLSearchParams(window.location.search).get('curatore') === '1');
  }, []);

  useEffect(() => {
    let annullato = false;
    async function carica() {
      setStato('carico');
      try {
        let r = await fetch('/api/caratteri?col=' + encodeURIComponent(colKey) + esc);
        let d = await r.json();
        if (r.status === 409) {
          // nessun testo salvato: prima si raccolgono le fonti, poi si riprova
          await fetch('/api/fonti?col=' + encodeURIComponent(colKey));
          r = await fetch('/api/caratteri?col=' + encodeURIComponent(colKey) + esc);
          d = await r.json();
        }
        if (annullato) return;
        if (r.status === 409) {
          // nessun testo sotto il nome accettato: si prova ancora sotto i sinonimi
          setStato('vuoto');
          setMessaggio(tr('ca_nessuna_fonte'));
        } else if (d.errore) {
          setStato('errore');
          setMessaggio(d.errore);
          return;
        } else {
          setLista(d.caratteri || []);
          setStato((d.caratteri || []).length ? 'fatto' : 'vuoto');
          if (!(d.caratteri || []).length) setMessaggio(tr('ca_nessun_car'));
        }

        // la scheda ha già 8 caratteri (il massimo): non c'è niente da aggiungere, si evitano tutte le ricerche
        if ((d.caratteri || []).length >= 8) {
          setAvanzamento('');
          return;
        }

        // Ogni volta che una ricerca porta testi nuovi, i caratteri si rifanno SUBITO e compaiono; appena sono 8 ci si ferma.
        let quanti = (d.caratteri || []).length;
        async function aggiorna() {
          setAvanzamento(tr('ca_nuovo'));
          try {
            const r2 = await fetch('/api/caratteri?col=' + encodeURIComponent(colKey) + esc + '&rifai=1');
            const d2 = await r2.json();
            if (!annullato && (d2.caratteri || []).length) {
              setLista(d2.caratteri);
              setStato('fatto');
              quanti = d2.caratteri.length;
            }
          } catch (e) {
            // restano i caratteri di prima
          }
        }

        // fonti aggiunte dopo la prima volta (Tela Botanica, BHL): se il taxon non le ha ancora cercate si cercano ora (se sono già salvate la risposta è immediata)
        for (const fonteExtra of ['tela', 'bhl']) {
          if (annullato) return;
          let nuovi = 0;
          try {
            setAvanzamento(tr('ca_cerco_in', { fonte: fonteExtra === 'tela' ? 'Tela Botanica' : 'Biodiversity Heritage Library' }));
            const rt = await fetch('/api/fonti?col=' + encodeURIComponent(colKey) + '&fonte=' + fonteExtra);
            const dt = await rt.json();
            nuovi = dt.nuoviApprovati || 0;
          } catch (e) {
            // la fonte non risponde: la scheda funziona lo stesso
          }
          if (nuovi > 0 && !annullato) await aggiorna();
          if (quanti >= 8) {
            if (!annullato) setAvanzamento('');
            return;
          }
        }

        // poi si cerca anche sotto i sinonimi (secondo COL XR): i testi finiscono nella scheda del nome accettato
        for (let i = 0; i < sinonimiDaCercare.length; i++) {
          if (annullato) return;
          setAvanzamento(tr('ca_sin', { i: i + 1, n: sinonimiDaCercare.length }));
          let nuovi = 0;
          try {
            const rs = await fetch('/api/fonti?col=' + encodeURIComponent(colKey) + '&sinonimo=' + encodeURIComponent(sinonimiDaCercare[i]));
            const ds = await rs.json();
            nuovi = ds.nuoviApprovati || 0;
          } catch (e) {
            // un sinonimo che non risponde non blocca la scheda
          }
          if (nuovi > 0 && !annullato) {
            await aggiorna();
            if (quanti >= 8) break; // basta: la scheda e' piena
          }
        }
        if (annullato) return;
        if (!annullato) setAvanzamento('');
      } catch (e) {
        if (!annullato) {
          setStato('errore');
          setMessaggio(tr('ca_err'));
        }
      }
    }
    carica();
    return () => {
      annullato = true;
    };
  }, [colKey, esc]);

  const etichettaOrgano = (o) => {
    const k = 'o_' + String(o || '').toLowerCase();
    const v = tr(k);
    return v === k ? o : v;
  };
  if (stato === 'carico') return <p className="mt-4 text-sm text-gray-500">{tr('ca_prep')}</p>;
  if (stato !== 'fatto')
    return (
      <div className="mt-4 text-sm text-gray-600">
        <p>{messaggio}</p>
        {avanzamento && <p className="mt-1 text-gray-500">{avanzamento}</p>}
      </div>
    );

  return (
    <>
    {avanzamento && <p className="mt-4 text-sm text-gray-500">{avanzamento}</p>}
    <ul className="mt-4 grid grid-cols-2 gap-2 sm:gap-3">
      {lista.map((c, i) => (
        <li key={i} className="flex min-w-0 flex-col gap-2 rounded border border-gray-200 bg-white p-2 sm:flex-row sm:gap-3 sm:p-3">
          {c.svg ? (
            <div className="flex shrink-0 gap-1">
              <div className="h-14 w-14 shrink-0 rounded border border-gray-200 bg-white sm:h-16 sm:w-16" dangerouslySetInnerHTML={{ __html: c.svg }} />
              {c.svg2 && <div className="h-14 w-14 shrink-0 rounded border border-gray-200 bg-white sm:h-16 sm:w-16" dangerouslySetInnerHTML={{ __html: c.svg2 }} />}
            </div>
          ) : (
            <div className="flex h-14 w-14 shrink-0 items-center sm:h-16 sm:w-16 justify-center rounded border border-dashed border-gray-300 text-[10px] text-gray-400">
              {c.chiave ? tr('ca_da_disegnare') : ''}
            </div>
          )}
          <div className="min-w-0 break-words text-xs sm:text-sm">
            <div className="text-[10px] uppercase tracking-wide text-gray-500">{etichettaOrgano(c.organo)}</div>
            <div>{dett(c)}</div>
            <div className="mt-1 text-xs text-gray-500">
              «{c.citazione}» —{' '}
              {/^https?:\/\//.test(String(c.fonti_testi?.url || '')) ? (
                <a href={c.fonti_testi.url} target="_blank" rel="noopener noreferrer" className="text-blue-700 underline hover:text-blue-900">
                  {c.fonte || c.fonti_testi?.titolo}
                </a>
              ) : (
                c.fonte || c.fonti_testi?.titolo
              )}
            </div>
            {curatore && (
              <div className="mt-1 break-all text-[10px] text-blue-700">
                {c.chiave ? tr('ca_chiave', { k: c.chiave }) : tr('ca_nessun_disegno', { k: c.perche })}
              </div>
            )}
          </div>
        </li>
      ))}
    </ul>
    </>
  );
}
