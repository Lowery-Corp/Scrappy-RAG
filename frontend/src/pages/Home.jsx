import { useAuth } from "../auth/AuthProvider";

export default function Home() {
  const { user } = useAuth();

  return (
    <div className="min-h-[calc(100vh-4.25rem)] bg-zinc-950">
      <section className="mx-auto max-w-7xl px-5 py-14 sm:px-8 sm:py-20 lg:px-10 lg:py-24">
        <p className="text-xs font-bold uppercase tracking-[0.18em] text-orange-300">Your workspace</p>
        <h1 className="mt-5 text-balance text-4xl font-semibold leading-[1.08] tracking-tight text-cream sm:text-5xl lg:text-6xl">Welcome home.</h1>
        <p className="mt-6 max-w-2xl text-base leading-7 text-cream-muted sm:text-lg sm:leading-8">
          Signed in as <span className="font-semibold text-cream">{user?.username}</span>. Your documents and conversations are ready to explore.
        </p>

        <div className="mt-12 grid gap-8 sm:grid-cols-2 sm:gap-6">
          <div className="border-t border-cream-line/50 pt-5">
            <span className="text-sm font-semibold text-orange-300">01</span>
            <h2 className="mt-5 text-xl font-semibold text-cream">Your session</h2>
            <p className="mt-3 text-sm leading-6 text-cream-muted">You are signed in to your Scrappy workspace.</p>
          </div>
          <div className="border-t border-cream-line/50 pt-5">
            <span className="text-sm font-semibold text-orange-300">02</span>
            <h2 className="mt-5 text-xl font-semibold text-cream">Your permissions</h2>
            <p className="mt-3 text-sm leading-6 text-cream-muted">{user?.permissions?.length || 0} active permissions</p>
          </div>
        </div>
      </section>
    </div>
  );
}
