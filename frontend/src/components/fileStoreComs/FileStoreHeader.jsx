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
    <header className="mb-8 border-b border-cream-line/40 pb-8">
      <div className="flex flex-col gap-7 xl:flex-row xl:items-end xl:justify-between">
        <div className="min-w-0">
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-orange-300">
            Workspace
          </p>
          <h1 className="mt-3 text-4xl font-semibold leading-[1.08] tracking-tight text-cream sm:text-5xl">
            File store
          </h1>
          <p className="mt-3 max-w-lg text-sm leading-6 text-cream-muted sm:text-base">
            Keep your files, folders, and processing status together.
          </p>

          <nav aria-label="Folder path" className="mt-4 flex flex-wrap items-center gap-1 text-sm text-cream-muted">
            <button
              type="button"
              onClick={() => onPathChange("/")}
              className="rounded-md px-1.5 py-0.5 font-medium transition hover:bg-cream-surface hover:text-cream"
            >
              Home
            </button>

            {pathSegments.map((segment, index) => {
              const targetPath =
                "/" + pathSegments.slice(0, index + 1).join("/") + "/";

              return (
                <div key={index} className="flex min-w-0 items-center gap-1">
                  <span className="text-cream-line">/</span>
                  <button
                    type="button"
                    onClick={() => onPathChange(targetPath)}
                    className="truncate rounded-md px-1.5 py-0.5 font-medium transition hover:bg-cream-surface hover:text-cream"
                    title={segment}
                  >
                    {segment}
                  </button>
                </div>
              );
            })}
          </nav>
        </div>

        <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
          <div className="relative w-full lg:w-64">
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Search loaded files"
              className="h-11 w-full rounded-lg border border-cream-line/50 bg-zinc-900 px-3 text-sm text-cream placeholder:text-cream-muted/60 outline-none transition focus:border-orange-500 focus:ring-4 focus:ring-orange-500/10"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <NewFolderButton
              onNewFolder={onNewFolder}
              className="inline-flex h-11 items-center gap-1.5 rounded-lg border border-cream-line/50 bg-zinc-900 px-3.5 text-sm font-semibold text-cream-muted transition hover:border-orange-500 hover:text-cream"
            />

            <SyncBlogButton
              onSync={onSync}
              className="inline-flex h-11 items-center gap-1.5 rounded-lg border border-cream-line/50 bg-zinc-900 px-3.5 text-sm font-semibold text-cream-muted transition hover:border-orange-500 hover:text-cream"
            />

            <UploadFileButton
              onFileUpload={onFileUpload}
              className="inline-flex h-11 cursor-pointer items-center gap-1.5 rounded-lg bg-orange-700 px-3.5 text-sm font-semibold text-white transition hover:bg-orange-800"
            />

            {hasOnlyOneFolderSelected && (
              <button
                onClick={onOpenFolder}
                className="inline-flex h-11 items-center rounded-lg border border-cream-line/50 bg-zinc-900 px-3.5 text-sm font-semibold text-cream-muted transition hover:border-orange-500 hover:text-cream"
              >
                Open
              </button>
            )}

            {selectedItems.length > 0 && (
              <button
                onClick={onDeleteSelected}
                className="inline-flex h-11 items-center rounded-lg bg-rose-700 px-3.5 text-sm font-semibold text-white transition hover:bg-rose-800"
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
    </header>
  );
}
