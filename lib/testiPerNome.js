// I testi di "fonti_testi" ricordano il NOME botanico con cui sono scritti (colonna nome_origine, minuscolo, senza rango: "pulsatilla hungarica")
// e il suo AUTORE (colonna autore_origine: "Soó"). Senza autore un testo non si sposta mai: il nome da solo non basta (omonimi).
// Quando si apre una scheda, COL XR ci dà il suo nome accettato e i suoi sinonimi del momento: i testi scritti sotto quei nomi, che stanno
// ancora su un'altra scheda, passano a questa (insieme ai caratteri che ne derivano). Così se COL XR unisce o separa i taxa, i testi seguono il nome.

const RANGHI = /^(subsp|ssp|var|subvar|f|fo|forma|nothosubsp|nothovar|prol|agg)\.?$/;

// "Pulsatilla pratensis subsp. hungarica" -> "pulsatilla pratensis hungarica"; "Salix × rubens" -> "salix x rubens"
export const chiaveNome = (n) =>
  String(n || '')
    .toLowerCase()
    .replace(/×/g, ' x ')
    .replace(/\s+/g, ' ')
    .trim()
    .split(' ')
    .filter((p) => p && !RANGHI.test(p))
    .join(' ');

// solo le lettere: "(Soó) Soó" e "(Soo) Soo" non coincidono, ma "Soó" e "soó." sì
export const chiaveAutore = (a) => String(a || '').toLowerCase().replace(/[^a-z\u00c0-\u024f]/g, '');

const parole = (k) => String(k).split(' ').length;
// una scheda di sottospecie/varieta' (3 o piu' parole) non prende i testi del binomio della sua specie madre: sono testi di specie
const testoDellaSpecieMadre = (nomeTesto, nomeScheda) => parole(nomeScheda) >= 3 && nomeTesto === nomeScheda.split(' ').slice(0, 2).join(' ');

// schede: [{ id, nome, autore, sinonimi: [{ nome, nomeCompleto, autore }] }]  (i dati di COL XR appena letti)
// Restituisce un elenco di frasi che dicono cosa è stato spostato (vuoto = niente da fare). Non lancia mai errori.
export async function riallineaTesti(sb, schede) {
  const log = [];
  for (const s of schede) {
    try {
      const voci = new Map(); // nome (chiave) -> autore (chiave)
      voci.set(chiaveNome(s.nome), chiaveAutore(s.autore));
      for (const x of s.sinonimi || []) {
        if (/\bauct\b|\bnon\b/i.test(x.nomeCompleto || x.nome || '')) continue;
        const k = chiaveNome(x.nome);
        if (parole(k) < 2 || voci.has(k)) continue;
        voci.set(k, chiaveAutore(x.autore));
      }
      const nomi = [...voci.keys()].filter(Boolean);
      if (!nomi.length) continue;
      const { data: righe, error } = await sb.from('fonti_testi').select('id, taxon_id, nome_origine, autore_origine').in('nome_origine', nomi).neq('taxon_id', s.id);
      if (error || !righe?.length) continue; // se la colonna non c'è ancora (SQL 54 non lanciato) si salta
      const { data: tx } = await sb.from('taxa').select('id, nome_accettato, autore, dati').in('id', [...new Set(righe.map((r) => r.taxon_id))]);
      const proprietario = new Map((tx || []).map((t) => [t.id, t]));
      const daSpostare = [];
      for (const r of righe) {
        const x = proprietario.get(r.taxon_id);
        if (!x) continue;
        // il testo si sposta solo se il SUO autore è quello che COL XR dà a questo nome su questa scheda (due piante con lo stesso nome e autori diversi non si confondono)
        const autoreTesto = chiaveAutore(r.autore_origine);
        if (!autoreTesto || autoreTesto !== voci.get(r.nome_origine)) continue;
        // due schede con LO STESSO nome accettato (per esempio la specie e la sua sottospecie nominale, o un vecchio duplicato): i testi sono di entrambe, non si tolgono a nessuna
        if (chiaveNome(x.nome_accettato) === chiaveNome(s.nome)) continue;
        if (testoDellaSpecieMadre(r.nome_origine, chiaveNome(s.nome))) continue;
        // l'attuale proprietario rivendica ancora quel nome? (come nome accettato o come sinonimo)
        let rivendica = false;
        let autoreX = '';
        if (chiaveNome(x.nome_accettato) === r.nome_origine) {
          rivendica = true;
          autoreX = chiaveAutore(x.autore);
        } else {
          const e = (x.dati?.sinonimi || []).find((y) => chiaveNome(y.nome) === r.nome_origine);
          if (e) {
            rivendica = true;
            autoreX = chiaveAutore(e.autore);
          }
        }
        // lo rivendica ancora: si sposta solo se è proprio lo stesso nome (stesso autore); omonimi con autori diversi restano dove sono
        if (rivendica && !(autoreX && autoreX === voci.get(r.nome_origine))) continue;
        daSpostare.push({ r, da: x.nome_accettato });
      }
      if (!daSpostare.length) continue;
      const fatti = [];
      for (const { r, da } of daSpostare) {
        const { error: e2 } = await sb.from('fonti_testi').update({ taxon_id: s.id }).eq('id', r.id);
        if (!e2) fatti.push({ id: r.id, da, nome: r.nome_origine });
      }
      if (fatti.length) {
        await sb.from('caratteri').update({ taxon_id: s.id }).in('fonte_id', fatti.map((f) => f.id));
        for (const f of fatti) log.push('testo scritto sotto «' + f.nome + '» spostato da «' + f.da + '» a «' + s.nome + '»');
      }
    } catch (e) {
      log.push('riallineamento saltato per ' + s.nome + ': ' + e.message);
    }
  }
  return log;
}
