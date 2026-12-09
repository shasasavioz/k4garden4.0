import './globals.css';

export const metadata = {
  title: 'K4Garden 4.0',
  description: 'Confronta le piante con lo stesso nome ma autori diversi.',
};

export default function RootLayout({ children }) {
  return (
    <html lang="it">
      <body>{children}</body>
    </html>
  );
}
