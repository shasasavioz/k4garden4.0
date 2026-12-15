// Dati per installare K4Garden sul telefono (Next la collega da sola alla pagina).
export default function manifest() {
  return {
    name: 'K4Garden 4.0',
    short_name: 'K4Garden',
    description: 'Schede delle piante con caratteri, disegni e fonti',
    start_url: '/',
    display: 'standalone',
    background_color: '#ffffff',
    theme_color: '#166534',
    icons: [
      { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
    ],
  };
}
