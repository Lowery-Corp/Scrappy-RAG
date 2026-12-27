import { Link } from "react-router";

export default function Unauthorized() {
  return (
    <div className="min-h-[calc(100vh-4.25rem)] bg-zinc-950">
      <section className="mx-auto max-w-7xl px-5 py-14 sm:px-8 sm:py-20 lg:px-10 lg:py-24">
        <p className="text-xs font-bold uppercase tracking-[0.18em] text-amber-300">Account access</p>
        <h1 className="mt-5 max-w-3xl text-balance text-4xl font-semibold leading-[1.08] tracking-tight text-cream sm:text-5xl lg:text-6xl">Access restricted</h1>
        <p className="mt-6 max-w-xl text-base leading-7 text-cream-muted sm:text-lg sm:leading-8">You do not have permission to view this page.</p>
        <div className="mt-10 border-t border-cream-line/50 pt-6">
          <Link to="/about" className="inline-flex min-h-12 items-center justify-center gap-2 rounded-lg border border-cream-line/60 px-5 py-3 text-sm font-semibold text-cream transition hover:border-orange-500 hover:bg-cream-surface/40">
            Return to About <span aria-hidden="true">→</span>
          </Link>
        </div>
      </section>
    </div>
  );
}
