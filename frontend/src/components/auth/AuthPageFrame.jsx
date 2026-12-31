const workflow = [
  ["01", "Store your files"],
  ["02", "Follow their progress"],
  ["03", "Ask from your sources"],
];

export default function AuthPageFrame({ title, description, formTitle, children }) {
  return (
    <div className="scrappy-auth min-h-[calc(100vh-4.25rem)] bg-zinc-950">
      <div className="mx-auto grid min-h-[calc(100vh-4.25rem)] max-w-7xl items-center gap-9 px-5 py-10 sm:px-8 sm:py-16 lg:grid-cols-[minmax(0,1fr)_minmax(0,0.82fr)] lg:gap-16 lg:px-10 lg:py-20">
        <section className="max-w-xl">
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-orange-300">Your document workspace</p>
          <h1 className="mt-4 text-balance text-4xl font-semibold leading-[1.08] tracking-tight text-cream sm:text-5xl lg:text-6xl">
            {title}
          </h1>
          <p className="mt-5 max-w-lg text-base leading-7 text-cream-muted sm:text-lg sm:leading-8">
            {description}
          </p>
          <ol className="mt-12 hidden border-t border-cream-line/50 pt-5 lg:grid lg:grid-cols-3 lg:gap-5">
            {workflow.map(([number, label]) => (
              <li key={number} className="text-sm text-cream-muted">
                <span className="mb-3 block font-semibold text-orange-300">{number}</span>
                {label}
              </li>
            ))}
          </ol>
        </section>

        <section className="min-w-0 rounded-xl border border-cream-line/50 bg-zinc-900/70 p-6 sm:p-8" aria-label={formTitle}>
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-orange-300">Account access</p>
          <h2 className="mt-3 text-2xl font-semibold tracking-tight text-cream">{formTitle}</h2>
          <div className="mt-7">{children}</div>
        </section>
      </div>
    </div>
  );
}
