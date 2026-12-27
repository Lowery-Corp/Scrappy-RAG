import UploadFileButton from "./UploadFileButton";
import SyncBlogButton from "./SyncBlobButton";
import NewFolderButton from "./NewFolderButton";

export default function FileStoreHeader({
  onNewFolder,
  onSync,
  onFileUpload,
  hasOnlyOneFolderSelected,
  onOpenFolder,
  selectedItems,
  onDeleteSelected,
  currentPath,
  onPathChange,
  searchQuery,
  onSearchChange,
}) {
  const pathSegments = currentPath.split("/").filter(Boolean);

  return (
    <div className="mb-5 rounded-2xl border border-zinc-200 bg-white p-4 shadow-sm shadow-zinc-900/5 dark:border-zinc-800 dark:bg-zinc-900 sm:p-5">
      <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-orange-600 dark:text-orange-300">
            Workspace
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-zinc-950 dark:text-cream">
            File store
          </h1>

          <div className="mt-1 flex flex-wrap items-center gap-1 text-sm text-zinc-500 dark:text-cream-muted/80">
            <button
              onClick={() => onPathChange("/")}
            className="rounded-md px-1.5 py-0.5 font-medium transition hover:bg-zinc-100 hover:text-orange-600 dark:hover:bg-zinc-800 dark:hover:text-orange-300"
            >
              Home
            </button>

            {pathSegments.map((segment, index) => {
              const targetPath =
                "/" + pathSegments.slice(0, index + 1).join("/") + "/";

              return (
                <div key={index} className="flex min-w-0 items-center gap-1">
                  <span className="text-zinc-300 dark:text-zinc-600">/</span>
                  <button
                    onClick={() => onPathChange(targetPath)}
                    className="truncate rounded-md px-1.5 py-0.5 font-medium transition hover:bg-zinc-100 hover:text-orange-600 dark:hover:bg-zinc-800 dark:hover:text-orange-300"
                    title={segment}
                  >
                    {segment}
                  </button>
                </div>
              );
            })}
          </div>
        </div>

        <div className="flex flex-col gap-2 lg:flex-row lg:items-center">
          <div className="relative w-full lg:w-72">
            <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-sm text-zinc-400 dark:text-cream-muted/70">
              <span aria-hidden="true">⌕</span>
            </span>

            <input
              type="text"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Search loaded files"
              className="
                h-10 w-full rounded-xl border border-zinc-200 bg-zinc-50 pl-9 pr-3
                text-sm text-zinc-900 caret-zinc-900
                placeholder:text-zinc-400
                outline-none transition
                focus:border-orange-500 focus:bg-white focus:ring-4 focus:ring-orange-500/10
                dark:border-zinc-700 dark:bg-zinc-800
                dark:text-cream dark:caret-zinc-100
                dark:placeholder:text-zinc-400
              "
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <NewFolderButton
              onNewFolder={onNewFolder}
              className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-zinc-200 bg-white px-3.5 text-sm font-semibold text-zinc-700 transition hover:border-orange-200 hover:bg-orange-50 hover:text-orange-700 dark:border-zinc-700 dark:bg-zinc-800 dark:text-cream-muted dark:hover:border-orange-500/50 dark:hover:bg-orange-500/10 dark:hover:text-orange-300"
            />

            <SyncBlogButton
              onSync={onSync}
              className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-zinc-200 bg-white px-3.5 text-sm font-semibold text-zinc-700 transition hover:border-orange-200 hover:bg-orange-50 hover:text-orange-700 dark:border-zinc-700 dark:bg-zinc-800 dark:text-cream-muted dark:hover:border-orange-500/50 dark:hover:bg-orange-500/10 dark:hover:text-orange-300"
            />

            <UploadFileButton
              onFileUpload={onFileUpload}
              className="inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-xl bg-orange-700 px-3.5 text-sm font-semibold text-white shadow-sm transition hover:bg-orange-800"
            />

            {hasOnlyOneFolderSelected && (
              <button
                onClick={onOpenFolder}
                className="inline-flex h-10 items-center rounded-xl border border-zinc-200 bg-white px-3.5 text-sm font-semibold text-zinc-700 transition hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-800 dark:text-cream-muted dark:hover:bg-zinc-700"
              >
                Open
              </button>
            )}

            {selectedItems.length > 0 && (
              <button
                onClick={onDeleteSelected}
                className="inline-flex h-10 items-center rounded-xl bg-rose-600 px-3.5 text-sm font-semibold text-white transition hover:bg-rose-700"
              >
                Delete
                <span className="ml-2 rounded-full bg-white/20 px-2 py-0.5 text-xs">
                  {selectedItems.length}
                </span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
