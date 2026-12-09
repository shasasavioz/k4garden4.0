'use client';

import { useState } from 'react';

export default function Home() {
  const [nome, setNome] = useState('');
  const [stato, setStato] = useState('fermo'); // fermo | cerco | fatto | errore
  const [risposta, setRisposta] = useState(null);

  function inviaForm(evento) {
    evento.preventDefault();
    eseguiRicerca(nome);
  }

  async function eseguiRicerca(testo) {
    const q = String(testo || '').trim();
    if (q.length < 3) return;
    setNome(q);
    setStato('cerco');
    setRisposta(null);
    try {
      const r = await fetch('/api/cerca?q=' + encodeURIComponent(q));
      const dati = await r.json();
      setRisposta(dati);
      setStato(dati.errore ? 'errore' : 'fatto');
    } catch (e) {
      setRisposta({ errore: 'Non riesco a contattare il server.' });
      setStato('errore');
    }
  }

  return (
    <main className="mx-auto max-w-2xl p-6">
      <h1 className="text-3xl font-semibold">K4Garden 4.0</h1>
      <p className="mt-1 text-sm text-gray-600">Scrivi il nome di una pianta: COL XR decide il nome accettato.</p>

      <form onSubmit={inviaForm} className="mt-6 flex gap-2">
        <input
          value={nome}
          onChange={(e) => setNome(e.target.value)}
          placeholder="es. Potentilla pusilla"
          className="flex-1 rounded border border-gray-300 px-3 py-2"
        />
        <button className="rounded bg-green-800 px-4 py-2 text-white" disabled={stato === 'cerco'}>
          {stato === 'cerco' ? 'Cerco…' : 'Cerca'}
        </button>
      </form>

      {stato === 'errore' && (
        <p className="mt-6 rounded border border-red-300 bg-red-50 p-3 text-sm text-red-800">
          {risposta?.errore}
        </p>
      )}

      {stato === 'fatto' && risposta?.candidati?.length > 1 && (
        <section className="mt-6 rounded border border-blue-200 bg-blue-50 p-4 text-sm">
          <p className="font-medium">
            Attenzione: per «{risposta.cercato}» COL XR conosce {risposta.candidati.length} taxa con questo nome.
          </p>
          <ul className="mt-2 space-y-2">
            {risposta.candidati.map((c) => (
              <li key={c.chiave} className="rounded border border-blue-100 bg-white p-2">
                <span className="italic">{c.nome}</span> {c.autore}{' '}
                <span className="text-gray-500">· {c.rango?.toLowerCase()} · {c.stato?.toLowerCase()}</span>
                {c.accettatoNome && (
                  <div className="text-gray-700">
                    → accettato come <span className="italic">{c.accettatoNome}</span>{' '}
                    <button
                      type="button"
                      onClick={() => eseguiRicerca(c.accettatoNome)}
                      className="ml-1 rounded border border-green-800 px-2 py-0.5 text-xs text-green-800"
                    >
                      Apri
                    </button>
                  </div>
                )}
                {!c.accettatoNome && (
                  <button
                    type="button"
                    onClick={() => eseguiRicerca(c.nomeCompleto)}
                    className="mt-1 rounded border border-green-800 px-2 py-0.5 text-xs text-green-800"
                  >
                    Apri
                  </button>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      {stato === 'fatto' && risposta && !risposta.trovato && (
        <p className="mt-6 rounded border border-yellow-300 bg-yellow-50 p-3 text-sm">
          COL XR non ha una corrispondenza esatta per «{risposta.cercato}». Controlla l&apos;ortografia.
        </p>
      )}

           {stato === 'fatto' && risposta?.trovato && (risposta.candidati?.length || 0) <= 1 && (
        <section className="mt-6 rounded border border-gray-200 bg-white p-4">
          <h2 className="text-xl">
            <span className="italic">{risposta.taxon.nome}</span>{' '}
            <span className="text-gray-600">{risposta.taxon.autore}</span>
          </h2>
          <p className="mt-1 text-sm text-gray-600">
            {risposta.taxon.rango?.toLowerCase()} · {risposta.taxon.famiglia}
          </p>
          {risposta.taxon.eraSinonimo && (
            <p className="mt-2 text-sm text-amber-800">
              Il nome cercato era un sinonimo: COL XR lo accetta come <span className="italic">{risposta.taxon.nome}</span>.
            </p>
          )}
        </section>
      )}
    </main>
  );
}
