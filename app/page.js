export default function Home() {
  return (
    <main className="mx-auto max-w-2xl p-8">
      <h1 className="text-3xl font-semibold">K4Garden 4.0</h1>
      <p className="mt-3 text-sm text-gray-600">
        Le fondamenta sono pronte. Controlla il collegamento al database su{' '}
        <a className="underline" href="/api/salute">/api/salute</a>.
      </p>
    </main>
  );
}
