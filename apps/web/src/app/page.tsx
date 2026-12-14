export default function Home() {
  return (
    <main className="mx-auto flex max-w-2xl flex-1 flex-col justify-center gap-4 px-6 py-16">
      <p className="text-sm font-medium uppercase tracking-wide text-zinc-500">Swarups NXT</p>
      <h1 className="text-4xl font-semibold">Engage</h1>
      <p className="text-lg text-zinc-600">
        One inbox for WhatsApp, web chat, SMS, RCS and voice. Phase 0 foundations are running.
      </p>
      <a className="text-sm underline" href="/api/health">
        System health
      </a>
    </main>
  );
}
