export default function ProductPreview() {
  return (
    <div aria-hidden="true" className="relative mx-auto w-full max-w-xl pb-5">
      <div className="overflow-hidden rounded-xl border border-zinc-200 bg-white shadow-xl shadow-zinc-900/10 dark:border-cream-line/50 dark:bg-zinc-900 dark:shadow-black/20">
        <div className="flex items-center justify-between border-b border-zinc-200 bg-zinc-50 px-4 py-3 dark:border-zinc-700 dark:bg-zinc-900">
          <div className="flex items-center gap-2">
            <span className="flex h-6 w-6 items-center justify-center rounded-md bg-orange-700 text-[11px] font-bold text-white">S</span>
            <span className="text-xs font-semibold text-zinc-800 dark:text-cream">Document workspace</span>
          </div>
          <div className="flex gap-1.5">
            <span className="h-1.5 w-1.5 rounded-full bg-zinc-300 dark:bg-zinc-600" />
            <span className="h-1.5 w-1.5 rounded-full bg-zinc-300 dark:bg-zinc-600" />
            <span className="h-1.5 w-1.5 rounded-full bg-zinc-300 dark:bg-zinc-600" />
          </div>
        </div>

        <div className="grid min-h-64 grid-cols-[98px_minmax(0,1fr)] sm:min-h-80 sm:grid-cols-[148px_minmax(0,1fr)]">
          <div className="border-r border-zinc-200 bg-zinc-50/70 p-2.5 dark:border-zinc-700 dark:bg-zinc-950/40 sm:p-4">
            <p className="text-[9px] font-bold uppercase tracking-wider text-zinc-500 dark:text-cream-muted/80 sm:text-[10px]">Your files</p>
            <div className="mt-4 rounded-md border border-orange-200 bg-orange-50 p-2 dark:border-orange-800 dark:bg-orange-950/50">
              <div className="h-5 w-5 rounded bg-orange-200 dark:bg-orange-800" />
              <p className="mt-2 truncate text-[10px] font-semibold text-zinc-800 dark:text-cream sm:text-xs">report.pdf</p>
              <p className="mt-0.5 text-[9px] text-orange-700 dark:text-orange-300 sm:text-[10px]">Selected</p>
            </div>
            <div className="mt-2 rounded-md border border-zinc-200 bg-white p-2 dark:border-zinc-800 dark:bg-zinc-900">
              <div className="h-5 w-5 rounded bg-zinc-200 dark:bg-zinc-700" />
              <p className="mt-2 truncate text-[10px] font-medium text-zinc-600 dark:text-cream-muted sm:text-xs">notes.pdf</p>
            </div>
          </div>

          <div className="flex min-w-0 flex-col justify-between p-3 sm:p-5">
            <div>
              <div className="flex items-center justify-between gap-2 border-b border-zinc-100 pb-3 dark:border-zinc-800">
                <span className="text-xs font-semibold text-zinc-800 dark:text-cream sm:text-sm">Document chat</span>
                <span className="rounded-full bg-emerald-50 px-2 py-1 text-[9px] font-semibold text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300 sm:text-[10px]">1 source</span>
              </div>
              <div className="ml-auto mt-5 max-w-[90%] rounded-lg rounded-tr-sm bg-orange-700 px-3 py-2 text-[10px] leading-4 text-white sm:text-xs sm:leading-5">
                Summarize the key points in this document.
              </div>
              <div className="mt-3 max-w-[95%] rounded-lg rounded-tl-sm border border-zinc-200 bg-zinc-50 px-3 py-2 text-[10px] leading-4 text-zinc-700 dark:border-zinc-700 dark:bg-zinc-800 dark:text-cream-muted sm:text-xs sm:leading-5">
                Answers draw from the documents selected for this conversation.
                <div className="mt-2 border-t border-zinc-200 pt-2 text-[9px] font-semibold text-orange-700 dark:border-zinc-700 dark:text-orange-300 sm:text-[10px]">Source · report.pdf</div>
              </div>
            </div>
            <div className="mt-5 rounded-md border border-zinc-200 px-3 py-2 text-[10px] text-zinc-400 dark:border-zinc-700 dark:text-cream-muted/70 sm:text-xs">Ask about your selected files…</div>
          </div>
        </div>
      </div>

      <div className="absolute bottom-0 right-4 flex items-center gap-2 rounded-lg border border-zinc-200 bg-white px-3 py-2 shadow-md shadow-zinc-900/10 dark:border-cream-line/50 dark:bg-cream-surface dark:shadow-black/20">
        <span className="h-2 w-2 rounded-full bg-emerald-500" />
        <span className="text-[10px] font-semibold text-zinc-700 dark:text-cream sm:text-xs">Ready to ask</span>
      </div>
    </div>
  );
}
