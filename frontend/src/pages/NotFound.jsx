import { Link } from "react-router";

export default function NotFound() {
  return (
    <div className="min-h-[calc(100vh-4.25rem)] bg-zinc-950">
      <section className="mx-auto max-w-7xl px-5 py-14 sm:px-8 sm:py-20 lg:px-10 lg:py-24">
        <p className="text-xs font-bold uppercase tracking-[0.18em] text-orange-300">404 · Page not found</p>
        <h1 className="mt-5 max-w-3xl text-balance text-4xl font-semibold leading-[1.08] tracking-tight text-cream sm:text-5xl lg:text-6xl">Page not found</h1>
        <p className="mt-6 max-w-xl text-base leading-7 text-cream-muted sm:text-lg sm:leading-8">The page you’re looking for doesn’t exist or may have moved.</p>
        <div className="mt-10 border-t border-cream-line/50 pt-6">
          <Link to="/" className="inline-flex min-h-12 items-center justify-center gap-2 rounded-lg bg-orange-700 px-5 py-3 text-sm font-semibold text-white transition hover:bg-orange-800">
            Return to workspace <span aria-hidden="true">→</span>
          </Link>
        </div>
      </section>
    </div>
  );
}
