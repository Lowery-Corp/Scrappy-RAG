export default function Admin() {
  return (
    <div className="min-h-[calc(100vh-4.25rem)] bg-zinc-950">
      <section className="mx-auto max-w-7xl px-5 py-14 sm:px-8 sm:py-20 lg:px-10 lg:py-24">
        <p className="text-xs font-bold uppercase tracking-[0.18em] text-orange-300">Administration</p>
        <h1 className="mt-5 text-balance text-4xl font-semibold leading-[1.08] tracking-tight text-cream sm:text-5xl lg:text-6xl">Admin workspace</h1>
        <p className="mt-6 max-w-2xl text-base leading-7 text-cream-muted sm:text-lg sm:leading-8">You have the permissions needed to manage Scrappy resources.</p>
        <div className="mt-12 grid gap-3 border-t border-cream-line/50 pt-6 text-sm sm:grid-cols-[minmax(0,0.35fr)_minmax(0,1fr)] sm:gap-8">
          <span className="font-semibold text-cream">Workspace access</span>
          <p className="max-w-2xl leading-6 text-cream-muted">Administrative features are available according to the permissions on your account.</p>
        </div>
      </section>
    </div>
  );
}
