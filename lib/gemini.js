// K4Garden 4.0 - chiamata a Gemini (senza librerie: solo fetch).
// Prova i modelli in ordine; se uno e' occupato o ha finito la quota, passa al successivo.

const MODELLI = ['gemini-3.1-flash-lite', 'gemini-3.5-flash-lite', 'gemini-3.8-flash'];

// Restituisce { json, modello } oppure { errore, tentativi }.
export async function chiediGemini(prompt, { maxToken = 8192 } = {}) {
  const chiave = process.env.GEMINI_API_KEY;
  if (!chiave) return { errore: 'GEMINI_API_KEY non impostata', tentativi: [] };

  const tentativi = [];
  for (const modello of MODELLI) {
    try {
      const r = await fetch(
        'https://generativelanguage.googleapis.com/v1beta/models/' + modello + ':generateContent',
        {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-goog-api-key': chiave },
          body: JSON.stringify({
            contents: [{ role: 'user', parts: [{ text: prompt }] }],
            generationConfig: { temperature: 0, maxOutputTokens: maxToken, responseMimeType: 'application/json' },
          }),
          signal: AbortSignal.timeout(45000),
        }
      );
      if (!r.ok) {
        let messaggio = '';
        try {
          messaggio = (await r.json())?.error?.message || '';
        } catch (e) {}
        tentativi.push(modello + ': HTTP ' + r.status + ' ' + messaggio.slice(0, 120));
        continue; // 429 / 503 / modello inesistente: provo il prossimo
      }
      const dati = await r.json();
      const testo = (dati?.candidates?.[0]?.content?.parts || []).map((p) => p.text || '').join('');
      try {
        return { json: JSON.parse(testo), modello };
      } catch (e) {
        tentativi.push(modello + ': risposta non in JSON');
      }
    } catch (e) {
      tentativi.push(modello + ': ' + e.message);
    }
  }
  return { errore: 'nessun modello ha risposto', tentativi };
}
