// Servizio minimo: serve solo perche' il telefono accetti l'installazione. Non salva niente in memoria.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', () => {});
