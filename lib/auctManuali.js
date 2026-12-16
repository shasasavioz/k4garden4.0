// K4Garden 4.0 - Segnalazioni "auct." inserite a mano, per i casi in cui la fonte (Dryades, GBIF) ha il nome scritto male
// e quindi la ricerca non arriva alla specie giusta. Sono FATTI verificati dal curatore: si aggiungono a quelli trovati
// automaticamente e COL XR decide sempre se la scheda della specie esiste.
// Formato: usato = nome cercato; binomio/autore = specie a cui porta; sensu = come si cita l'uso; fonte = da dove viene.
const ELENCO = [
  {
    usato: 'Androsace vandellii',
    binomio: 'Androsace argentea',
    autore: '(C.F.Gaertn.) Lapeyr.',
    sensu: ['auct. ital.'],
    fonte: "Dryades (Flora d'Italia, id 3781; la voce ha il nome scritto male, inserita a mano)",
  },
];

const chiave = (n) => String(n || '').trim().split(/\s+/).slice(0, 2).join(' ').toLowerCase();

// Segnalazioni nello stesso formato di quelle automatiche. Non lancia.
export function auctManuali(nome) {
  const k = chiave(nome);
  if (!k) return [];
  return ELENCO.filter((x) => chiave(x.usato) === k).map((x) => ({
    binomio: x.binomio,
    autore: x.autore,
    nome_usato: x.usato,
    sensu: [...x.sensu],
    fonti: [x.fonte],
  }));
}
