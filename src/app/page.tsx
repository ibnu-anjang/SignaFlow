export default function HomePage() {
  return (
    <main className="min-h-screen flex items-center justify-center p-6">
      <div className="max-w-lg w-full space-y-4 rounded-xl border border-neutral-800 bg-neutral-900 p-6">
        <h1 className="text-2xl font-semibold tracking-tight">SignaFlow</h1>
        <p className="text-sm text-neutral-400">
          Platform Digital Signage Offline-First untuk Layar Kiosk Vertikal 9:16 (1080x1920).
        </p>
        <div className="flex flex-wrap gap-3 pt-2 text-sm">
          <a
            href="/simulasi.html"
            className="rounded-lg bg-emerald-400 px-4 py-2 font-medium text-neutral-950 hover:bg-emerald-300"
          >
            Simulasi Backend Interaktif
          </a>
          <a
            href="/console.html"
            className="rounded-lg border border-emerald-500/40 px-4 py-2 font-medium text-emerald-300 hover:bg-emerald-950/40"
          >
            Admin Console (HTML/JS)
          </a>
          <a
            href="/kiosk.html"
            className="rounded-lg border border-neutral-700 px-4 py-2 font-medium hover:bg-neutral-800"
          >
            Kiosk Player (9:16)
          </a>
        </div>
      </div>
    </main>
  );
}
