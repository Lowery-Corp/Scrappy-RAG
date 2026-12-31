import { Link } from "react-router";
import { useAuth } from "../auth/AuthProvider";
import ProductPreview from "../components/about/ProductPreview";

const steps = [
  ["01", "Bring your files together", "Upload documents into folders and keep their names, status, and processing details in one place."],
  ["02", "See when they are ready", "Follow each file from upload through processing. Ready documents become available for chat."],
  ["03", "Ask with the right context", "Choose the documents for a conversation and get answers grounded in that selection."],
];

const layers = [
  ["Workspace", "React + Vite", "A responsive place to organize files, choose models, and revisit conversations."],
  ["Application API", "FastAPI", "Routes for files, processing jobs, conversations, and account access."],
  ["Storage and processing", "PostgreSQL + object storage + worker", "File content and metadata stay connected as documents are parsed and indexed."],
];

export default function About() {
  const { isAuthenticated } = useAuth();
  const startPath = isAuthenticated ? "/store" : "/user/create";

  return (
    <div className="scrappy-about bg-white text-zinc-900 dark:bg-zinc-950 dark:text-cream">
      <section className="border-b border-zinc-200 dark:border-zinc-800">
        <div className="mx-auto grid max-w-7xl items-center gap-12 px-5 py-14 sm:px-8 sm:py-20 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)] lg:gap-14 lg:px-10 lg:py-24">
          <div className="max-w-xl">
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-orange-700 dark:text-orange-300">Your document workspace</p>
            <h1 className="mt-5 max-w-2xl text-balance text-4xl font-semibold leading-[1.08] tracking-tight text-zinc-950 dark:text-cream sm:text-5xl lg:text-6xl">
              From scattered files to clearer answers.
            </h1>
            <p className="mt-6 max-w-lg text-base leading-7 text-zinc-600 dark:text-cream-muted sm:text-lg sm:leading-8">
              Scrappy gives your documents a home, makes ready files searchable,
              and keeps each chat focused on the sources you choose.
            </p>
            <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center">
              <Link to={startPath} className="inline-flex min-h-12 items-center justify-center gap-3 rounded-lg bg-orange-700 px-5 py-3 text-sm font-semibold text-white transition hover:bg-orange-800 dark:bg-orange-700 dark:hover:bg-orange-800">
                {isAuthenticated ? "Open file store" : "Create an account"}<span aria-hidden="true">→</span>
              </Link>
              {isAuthenticated ? (
                <Link to="/chat/new" className="inline-flex min-h-12 items-center justify-center rounded-lg border border-zinc-300 px-5 py-3 text-sm font-semibold text-zinc-800 transition hover:border-orange-300 hover:bg-orange-50 dark:border-zinc-700 dark:text-cream dark:hover:border-orange-500 dark:hover:bg-zinc-900">
                  Start a chat
                </Link>
              ) : (
                <a href="#how-it-works" className="inline-flex min-h-12 items-center justify-center rounded-lg border border-zinc-300 px-5 py-3 text-sm font-semibold text-zinc-800 transition hover:border-orange-300 hover:bg-orange-50 dark:border-zinc-700 dark:text-cream dark:hover:border-orange-500 dark:hover:bg-zinc-900">
                  See how it works
                </a>
              )}
            </div>
            <div className="mt-6 text-sm text-zinc-500 dark:text-cream-muted/80">Organize files · Track progress · Ask from selected sources</div>
          </div>
          <ProductPreview />
        </div>
      </section>

      <section id="how-it-works" aria-labelledby="workflow-heading" className="scroll-mt-24 bg-zinc-50 py-16 dark:bg-zinc-900/50 sm:py-20">
        <div className="mx-auto max-w-7xl px-5 sm:px-8 lg:px-10">
          <div className="max-w-2xl">
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-orange-700 dark:text-orange-300">How Scrappy works</p>
            <h2 id="workflow-heading" className="mt-3 text-balance text-3xl font-semibold tracking-tight text-zinc-950 dark:text-cream sm:text-4xl">One flow, from upload to answer.</h2>
            <p className="mt-4 text-base leading-7 text-zinc-600 dark:text-cream-muted">Your file store, processing status, and conversations stay connected.</p>
          </div>
          <ol className="mt-10 grid gap-8 md:grid-cols-3 md:gap-6">
            {steps.map(([number, title, description]) => (
              <li key={number} className="border-t-2 border-zinc-300 pt-5 dark:border-zinc-700">
                <span className="text-sm font-semibold tabular-nums text-orange-700 dark:text-orange-300">{number}</span>
                <h3 className="mt-5 text-xl font-semibold tracking-tight text-zinc-950 dark:text-cream">{title}</h3>
                <p className="mt-3 max-w-sm text-sm leading-6 text-zinc-600 dark:text-cream-muted">{description}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section aria-labelledby="architecture-heading" className="border-t border-zinc-200 py-16 dark:border-zinc-800 sm:py-20">
        <div className="mx-auto grid max-w-7xl gap-10 px-5 sm:px-8 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] lg:gap-16 lg:px-10">
          <div className="max-w-md">
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-orange-700 dark:text-orange-300">Under the hood</p>
            <h2 id="architecture-heading" className="mt-3 text-balance text-3xl font-semibold tracking-tight text-zinc-950 dark:text-cream sm:text-4xl">Simple on the surface. Built in clear layers.</h2>
            <p className="mt-4 text-base leading-7 text-zinc-600 dark:text-cream-muted">The interface, API, and processing services each have a focused job, so the document workflow stays understandable as it grows.</p>
          </div>
          <ul className="divide-y divide-zinc-200 border-y border-zinc-200 dark:divide-zinc-800 dark:border-zinc-800">
            {layers.map(([name, technology, detail]) => (
              <li key={name} className="grid gap-2 py-5 sm:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] sm:gap-6">
                <div>
                  <h3 className="text-sm font-semibold text-zinc-950 dark:text-cream">{name}</h3>
                  <p className="mt-1 text-xs font-medium text-orange-700 dark:text-orange-300">{technology}</p>
                </div>
                <p className="text-sm leading-6 text-zinc-600 dark:text-cream-muted">{detail}</p>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="bg-zinc-950 py-12 text-cream dark:border-t dark:border-cream-line/40 sm:py-14">
        <div className="mx-auto flex max-w-7xl flex-col gap-6 px-5 sm:px-8 md:flex-row md:items-center md:justify-between lg:px-10">
          <div>
            <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">Put your documents to work.</h2>
            <p className="mt-2 text-sm leading-6 text-cream-muted">Start with a file. Keep the context as the conversation grows.</p>
          </div>
          <Link to={startPath} className="inline-flex min-h-12 shrink-0 items-center justify-center gap-3 self-start rounded-lg bg-cream px-5 py-3 text-sm font-semibold text-zinc-950 transition hover:bg-cream-muted">
            {isAuthenticated ? "Go to file store" : "Get started"}<span aria-hidden="true">→</span>
          </Link>
        </div>
      </section>
    </div>
  );
}
