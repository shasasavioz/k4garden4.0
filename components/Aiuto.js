'use client';

import { useMemo, useState } from 'react';

// ====== TESTI (si modificano qui, sono tutti scritti a mano: niente AI) ======

const FONTI_INFO = [
  ['COL XR (Catalogue of Life, via GBIF)', 'decide il nome accettato, i sinonimi, la famiglia: ha sempre l’ultima parola.'],
  ['Plazi / Flora Europaea', 'trattamenti botanici pubblicati (descrizioni delle specie).'],
  ['World Flora Online (WFO)', 'pagine descrittive e altre flore raccolte lì.'],
  ['Flora della Bulgaria (Stoyanov et al. 2021)', 'descrizioni tradotte dal bulgaro con un glossario.'],
  ['IPNI e Biodiversity Heritage Library (BHL)', 'descrizioni originali (protologhi) e flore antiche digitalizzate.'],
  ['Tela Botanica', 'flora francese (Description de Coste).'],
  ['Testi inseriti a mano', 'dal curatore, quando una fonte non è leggibile dal programma.'],
];

const AIUTO = [
  {
    d: 'Come è strutturata l’App?',
    k: 'struttura home ricerca scheda pagine sezioni come funziona',
    r: 'La Home ha la barra di ricerca e i pulsanti Info, Aiuto e Feedback. Cercando un nome si apre la scheda: in alto nome, autore, famiglia, sinonimi e i pulsanti per le specie o sottospecie collegate; sotto, i caratteri con il disegnino, la frase in italiano, la citazione originale e la fonte. “Compara due specie” mette due schede a confronto.',
  },
  {
    d: 'Come cerco una pianta?',
    k: 'cercare ricerca nome specie genere autore scrivere barra',
    r: 'Scrivi il nome latino nella barra (anche solo il binomio, senza autore) e scegli dai suggerimenti. Se il nome ha più significati (omonimi) vedrai le schede di tutti. Se scrivi un sinonimo, l’App ti porta alla scheda del nome accettato.',
  },
  {
    d: 'Chi decide il nome accettato?',
    k: 'nome accettato sinonimi col xr catalogue of life gbif taxonomia',
    r: 'COL XR (Catalogue of Life, letto tramite GBIF). Le altre checklist (WFO, WCVP, flore nazionali) vengono mostrate come “altri pareri”, ma non cambiano mai la scheda.',
  },
  {
    d: 'Cosa significa “da completare”?',
    k: 'da completare scheda vuota pochi caratteri mancano dati vuota',
    r: 'La scheda ha meno di 3 caratteri verificati: nessuna fonte leggibile ne ha dati abbastanza. Ogni notte l’App riprova a cercare altri testi per le schede che qualcuno ha aperto e sono rimaste povere; se riapri la scheda dopo qualche giorno, può essersi riempita.',
  },
  {
    d: 'Cosa sono i disegnini e “da disegnare”?',
    k: 'disegni disegnini icone simboli da disegnare illustrazioni',
    r: 'Ogni carattere (per esempio “foglie glabre” o “petali gialli”) ha un piccolo disegno. “Da disegnare” significa che quel simbolo non esiste ancora: lo prepara il curatore. Il disegno è un simbolo del carattere, non un ritratto della pianta.',
  },
  {
    d: 'Come leggo la fonte di un carattere?',
    k: 'fonte citazione link cliccabile originale testo sorgente',
    r: 'Sotto ogni carattere vedi la citazione originale tra virgolette e il nome della fonte. Se il nome è sottolineato in blu, cliccandolo si apre la pagina della fonte (per esempio il trattamento su Plazi).',
  },
  {
    d: 'Le frasi sono scritte dall’intelligenza artificiale? Può inventare?',
    k: 'ai intelligenza artificiale gemini inventa traduzione affidabile',
    r: 'L’AI traduce in italiano e ordina le frasi che stanno già nelle fonti. Ogni carattere deve avere la citazione originale, che il programma controlla nel testo della fonte (e anche i numeri). Quello che non si trova nella fonte viene scartato. La scelta del nome e della famiglia non è dell’AI.',
  },
  {
    d: 'Perché una sottospecie non ha i dati della specie?',
    k: 'sottospecie varietà subsp var specie dati infraspecifico forma',
    r: 'Per regola, la scheda di una sottospecie o varietà mostra solo dati che riguardano proprio quel livello. Una specie può avere caratteri diversi dalle sue sottospecie, quindi mescolarli darebbe informazioni false. Le forme (f.) non hanno scheda propria.',
  },
  {
    d: 'Cosa significa “Ora riconosciute come specie a sé”?',
    k: 'elevate elevata specie a sé sottospecie promosse riconosciute',
    r: 'Sono taxa che un tempo erano sottospecie o varietà e che oggi COL XR considera specie autonome. Il pulsante verde ti porta alle loro schede.',
  },
  {
    d: 'Cosa significano “auct.” e “nom. illeg.”?',
    k: 'auct. auct nom. illeg. omonimi nome usato erroneamente sensu applicato',
    r: '“auct.” indica un nome usato da certi autori per una pianta diversa da quella del tipo (uso “sensu auct.”). “nom. illeg.” è un nome illegittimo. L’App li segnala per non farti confondere due piante con lo stesso nome; la scheda resta quella decisa da COL XR.',
  },
  {
    d: 'Come funziona “Compara due specie”?',
    k: 'compara confronto confrontare due specie differenze tabella',
    r: 'Scegli due schede e vedi i caratteri affiancati, riga per riga. Compaiono solo gli aspetti presenti in entrambe; una nota in fondo dice quanti aspetti ci sono in una sola. L’areale non entra nel confronto.',
  },
  {
    d: 'Cos’è l’areale?',
    k: 'areale distribuzione geografica nativo introdotta wcvp',
    r: 'Dove la specie è nativa e dove è introdotta, secondo WCVP. Si vede solo nelle schede di specie, non nelle sottospecie.',
  },
  {
    d: 'In che lingue sono le fonti?',
    k: 'lingue tradotto bulgaro francese latino tedesco inglese russo',
    r: 'Inglese, francese, tedesco, latino, bulgaro e altre. Il testo mostrato è sempre in italiano; la citazione originale resta nella lingua della fonte.',
  },
  {
    d: 'Perché una scheda ha pochi caratteri o sono diversi dal mio libro?',
    k: 'pochi caratteri differenze errore sbagliato libro flora diverso manca',
    r: 'Dipende da quali fonti sono leggibili per quel taxon. Ogni carattere cita la sua fonte: confrontala con il tuo libro. Se trovi un errore, usa il pulsante Feedback indicando il nome della pianta e la frase: un carattere sbagliato si toglie.',
  },
  {
    d: 'Come installo l’App sul telefono?',
    k: 'installare app telefono cellulare schermata home scaricare icona',
    r: 'Premi “Installa l’App” in alto nella Home. Su Android si apre la finestra di installazione; su iPhone, in Safari, tocca Condividi e poi “Aggiungi alla schermata Home”.',
  },
  {
    d: 'Come segnalo un errore o faccio un suggerimento?',
    k: 'segnalare errore suggerimento feedback contatto scrivere commento',
    r: 'Premi il pulsante Feedback in alto, scrivi il messaggio (se riguarda una pianta, indica il nome) e invia. Il messaggio arriva al curatore.',
  },
];

// ====== PANNELLI ======

function Finestra({ titolo, onChiudi, children }) {
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/40 p-3 sm:p-8" onClick={onChiudi}>
      <div className="w-full max-w-xl rounded-lg bg-white p-4 shadow-xl sm:p-6" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-3">
          <h2 className="text-lg font-semibold">{titolo}</h2>
          <button type="button" onClick={onChiudi} className="rounded border border-gray-300 px-2 py-0.5 text-sm text-gray-700" aria-label="Chiudi">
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
  return (
    <Finestra titolo="Informazioni su K4Garden" onChiudi={onChiudi}>
      <p className="text-green-900">Chiavi tassonomiche per giardini ed orti botanici</p>
      <p className="mt-3">
        K4Garden è un’applicazione ideata nel 2026 da Savioz Shasa, giardiniere del Giardino Botanico Alpino Paradisia (Valnontey, Cogne), per supportare
        giardinieri e curatori botanici nella determinazione critica delle collezioni viventi.
      </p>
      <p className="mt-3">
        L’app consulta ed incrocia dati provenienti da database botanici ufficiali (COL XR, GBIF, WFO, WCVP, IPNI, BHL e altre flore digitali), ma è un
        progetto indipendente: non è affiliata, appoggiata né sponsorizzata da nessuno di questi enti.
      </p>
      <p className="mt-3">Il nome accettato lo decide sempre COL XR; i dati delle sottospecie non si mescolano mai con quelli della specie.</p>
      <h3 className="mt-4 font-semibold">Fonti usate</h3>
      <ul className="mt-1 list-disc space-y-1 pl-5">
        {FONTI_INFO.map(([n, d]) => (
          <li key={n}>
            <span className="font-medium">{n}</span>: {d}
          </li>
        ))}
      </ul>
      <p className="mt-4 rounded border border-gray-200 bg-gray-50 p-3 text-xs text-gray-700">
        Nota: K4Garden è progettato per specie botaniche spontanee, non per cultivar orticole.
        <br />
        L’elaborazione può richiedere alcuni secondi per consentire all’AI di tradurre e ordinare i testi delle fonti.
        <br />
        L’intelligenza artificiale può commettere errori: verificare sempre i caratteri diagnostici sulle flore ufficiali.
      </p>
      <p className="mt-3 text-xs text-gray-500">
        Per le opere ancora protette da diritto d’autore l’App usa solo i fatti scientifici (misure, forme, colori) e mostra citazioni brevi, mai il testo intero.
        Per segnalare errori usa il pulsante Feedback.
      </p>
    </Finestra>
  );
}

export function PannelloAiuto({ onChiudi }) {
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
  }, [q]);

  return (
    <Finestra titolo="Aiuto" onChiudi={onChiudi}>
      <input
        type="search"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Cerca nell’aiuto (per esempio: disegni, sottospecie, installare)"
        className="w-full rounded border border-gray-300 px-3 py-2 text-sm"
        autoFocus
      />
      {risultati.length === 0 && (
        <p className="mt-3 rounded border border-yellow-300 bg-yellow-50 p-3">
          Nessuna risposta trovata. Prova con altre parole oppure scrivi al curatore con il pulsante Feedback.
        </p>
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
    <Finestra titolo="Feedback" onChiudi={onChiudi}>
      {stato === 'ok' ? (
        <div>
          <p className="rounded border border-green-300 bg-green-50 p-3">Grazie! Il messaggio è arrivato al curatore.</p>
          <button type="button" onClick={onChiudi} className="mt-3 rounded bg-green-800 px-3 py-1.5 text-white">
            Chiudi
          </button>
        </div>
      ) : (
        <form onSubmit={invia} className="space-y-3">
          <label className="block">
            <span className="text-xs text-gray-600">Di cosa si tratta?</span>
            <select value={tipo} onChange={(e) => setTipo(e.target.value)} className="mt-1 w-full rounded border border-gray-300 px-2 py-2">
              <option value="errore">Ho trovato un errore</option>
              <option value="suggerimento">Ho un suggerimento</option>
              <option value="mancante">Manca una pianta / un dato</option>
              <option value="altro">Altro</option>
            </select>
          </label>
          <label className="block">
            <span className="text-xs text-gray-600">Pianta (se riguarda una scheda)</span>
            <input value={pianta} onChange={(e) => setPianta(e.target.value)} maxLength={120} className="mt-1 w-full rounded border border-gray-300 px-3 py-2" />
          </label>
          <label className="block">
            <span className="text-xs text-gray-600">Messaggio</span>
            <textarea value={messaggio} onChange={(e) => setMessaggio(e.target.value)} rows={5} maxLength={2000} className="mt-1 w-full rounded border border-gray-300 px-3 py-2" required />
          </label>
          <label className="block">
            <span className="text-xs text-gray-600">Email (facoltativa, solo se vuoi una risposta)</span>
            <input value={contatto} onChange={(e) => setContatto(e.target.value)} maxLength={120} className="mt-1 w-full rounded border border-gray-300 px-3 py-2" />
          </label>
          {/* campo nascosto: i programmi automatici lo riempiono, le persone no */}
          <input value={trappola} onChange={(e) => setTrappola(e.target.value)} tabIndex={-1} autoComplete="off" className="hidden" aria-hidden="true" />
          {stato === 'errore' && <p className="rounded border border-red-300 bg-red-50 p-2 text-red-800">Non sono riuscito a inviare. Riprova tra poco.</p>}
          <button type="submit" disabled={stato === 'invio'} className="rounded bg-green-800 px-4 py-2 text-white disabled:opacity-60">
            {stato === 'invio' ? 'Invio…' : 'Invia'}
          </button>
        </form>
      )}
    </Finestra>
  );
}
