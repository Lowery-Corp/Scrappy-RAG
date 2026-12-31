import { useState } from "react";

export default function FileDisplay({
  folders,
  files,
  selectedItems,
  onToggleSelection,
  onDoubleClickFolder,
  onStartRename,
  onRetryProcessing,
  retryingFileIds = [],
  isDragOver,
  onDrop,
  onDragOver,
  onDragLeave,
}) {
  const [loadingFolderId, setLoadingFolderId] = useState(null);

  const getFileIcon = (fileName) => {
    const ext = fileName.split(".").pop()?.toLowerCase();

    switch (ext) {
      case "pdf":
        return "PDF";
      case "doc":
      case "docx":
        return "DOC";
      case "xls":
      case "xlsx":
        return "XLS";
      case "ppt":
      case "pptx":
        return "PPT";
      case "jpg":
      case "jpeg":
      case "png":
      case "gif":
        return "IMG";
      case "mp4":
      case "avi":
      case "mov":
        return "VID";
      case "mp3":
      case "wav":
        return "AUD";
      case "zip":
      case "rar":
        return "ZIP";
      default:
        return "FILE";
    }
  };

  const getStatusBadgeClasses = (status) => {
    switch (String(status || "").toLowerCase()) {
      case "uploaded":
        return "bg-blue-50 text-blue-700 ring-blue-600/20 dark:bg-blue-400/10 dark:text-blue-300 dark:ring-blue-400/30";
      case "processing":
        return "bg-amber-50 text-amber-700 ring-amber-600/20 dark:bg-amber-400/10 dark:text-amber-300 dark:ring-amber-400/30";
      case "complete":
        return "bg-emerald-50 text-emerald-700 ring-emerald-600/20 dark:bg-emerald-400/10 dark:text-emerald-300 dark:ring-emerald-400/30";
      case "failed":
        return "bg-rose-50 text-rose-700 ring-rose-600/20 dark:bg-rose-400/10 dark:text-rose-300 dark:ring-rose-400/30";
      default:
        return "bg-zinc-100 text-zinc-700 ring-zinc-500/20 dark:bg-zinc-700 dark:text-cream-muted dark:ring-zinc-500/30";
    }
  };

  const formatStatus = (status) => {
    const normalizedStatus = String(status || "unknown").toLowerCase();
    return normalizedStatus.charAt(0).toUpperCase() + normalizedStatus.slice(1);
  };

  const handleFolderClick = async (folder) => {
    try {
      setLoadingFolderId(folder.id);
      await Promise.resolve(onDoubleClickFolder(folder.path + "/"));
    } finally {
      setLoadingFolderId(null);
    }
  };

  const items = [
    ...folders.map((folder) => ({ ...folder, itemType: "folder" })),
    ...files.map((file) => ({ ...file, itemType: "file" })),
  ];

  return (
    <div
      className={`scrappy-file-list relative overflow-hidden border-y border-cream-line/40 bg-zinc-900/30 transition-colors ${
        isDragOver
          ? "ring-2 ring-orange-500 bg-orange-50 dark:bg-orange-900/10"
          : ""
      }`}
      onDrop={onDrop}
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
    >
      {isDragOver && (
        <div className="absolute inset-0 z-10 flex items-center justify-center bg-orange-500/10 backdrop-blur-[1px]">
          <div className="text-center text-orange-600 dark:text-orange-400">
            <div className="mb-2 text-2xl">⇧</div>
            <div className="text-sm font-semibold">Drop files to upload</div>
          </div>
        </div>
      )}

      {items.length === 0 ? (
        <div className="px-4 py-16 text-center">
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-orange-300">Empty folder</p>
          <h3 className="mt-3 text-2xl font-semibold tracking-tight text-cream">
            This folder is empty
          </h3>
          <p className="mx-auto mt-3 max-w-sm text-sm leading-6 text-cream-muted">
            Upload a document or create a folder to start organizing your workspace.
          </p>
        </div>
      ) : (
        <div>
          <div className="hidden grid-cols-[36px_minmax(0,1.8fr)_100px_100px_130px_130px_70px] items-center border-b border-cream-line/40 bg-zinc-900/60 px-4 py-3 text-[11px] font-semibold uppercase tracking-[0.16em] text-cream-muted md:grid">
            <div />
            <div>Name</div>
            <div>Size</div>
            <div>Status</div>
            <div>Created</div>
            <div>Updated</div>
            <div />
          </div>

          {items.map((item, index) => {
            const isLast = index === items.length - 1;
            const isFolder = item.itemType === "folder";
            const isLoading = isFolder && loadingFolderId === item.id;
            const isSelected = selectedItems.includes(item.id);
            const ItemLabel = isFolder ? "button" : "div";

            return (
              <div
                key={item.id}
                className={`group grid grid-cols-[32px_minmax(0,1fr)_auto] grid-rows-[auto_auto] items-center gap-x-3 gap-y-1 px-4 py-4 transition md:grid-cols-[36px_minmax(0,1.8fr)_100px_100px_130px_130px_70px] md:grid-rows-1 md:gap-0 ${
                  isSelected
                    ? "bg-orange-50/70 dark:bg-orange-500/10"
                    : "hover:bg-cream-surface/30"
                } ${!isLast ? "border-b border-cream-line/30" : ""} ${
                  isLoading ? "opacity-70" : ""
                }`}
              >
                <div className="flex items-center">
                  <input
                    type="checkbox"
                    checked={isSelected}
                    onChange={() => onToggleSelection(item.id)}
                    onClick={(e) => e.stopPropagation()}
                    className="h-4 w-4 rounded border-zinc-300 text-orange-600 focus:ring-orange-500 dark:border-zinc-600 dark:bg-zinc-800"
                    aria-label={`Select ${item.name}`}
                  />
                </div>

                <ItemLabel
                  {...(isFolder ? { type: "button", onClick: () => handleFolderClick(item) } : {})}
                  className={`flex min-w-0 items-center gap-3 text-left ${
                    isFolder ? "cursor-pointer" : "cursor-default"
                  }`}
                >
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-cream-surface/80 text-[9px] font-bold tracking-tight text-cream-muted">
                    {isFolder ? "DIR" : getFileIcon(item.name)}
                  </div>

                  <div className="min-w-0">
                    <div className="truncate text-sm font-semibold text-zinc-900 dark:text-cream">
                      {item.name}
                    </div>
                    {isFolder && isLoading && (
                      <div className="mt-0.5 text-[11px] text-orange-600 dark:text-orange-400">
                        Loading...
                      </div>
                    )}
                  </div>
                </ItemLabel>

                <div className="col-start-3 row-start-1 truncate text-right text-xs text-zinc-500 md:col-auto md:row-auto md:pr-3 dark:text-cream-muted/80">
                  {isFolder ? "—" : item.size}
                </div>

                <div className="col-start-2 row-start-2 pr-3 md:col-auto md:row-auto">
                  {isFolder ? (
                    <span className="text-xs text-zinc-400 dark:text-cream-muted/70">Folder</span>
                  ) : (
                    <span
                      className={`inline-flex max-w-full items-center rounded-full px-2 py-0.5 text-[11px] font-medium leading-5 ring-1 ring-inset ${getStatusBadgeClasses(item.status)}`}
                      title={formatStatus(item.status)}
                    >
                      <span className="truncate">{formatStatus(item.status)}</span>
                    </span>
                  )}
                </div>

                <div className="hidden truncate pr-3 text-xs text-zinc-500 md:block dark:text-cream-muted/80">
                  {item.createdAt}
                </div>

                <div className="hidden truncate pr-3 text-xs text-zinc-500 md:block dark:text-cream-muted/80">
                  {item.updatedAt ?? item.createdAt}
                </div>

                <div className="col-start-3 row-start-2 flex justify-end md:col-auto md:row-auto">
                  {!isFolder && item.file_id && ["uploaded", "failed"].includes(String(item.status).toLowerCase()) && (
                    <button
                      type="button"
                      onClick={() => onRetryProcessing(item)}
                      disabled={retryingFileIds.includes(item.file_id)}
                      className="rounded-lg px-2 py-1 text-xs font-medium text-orange-300 transition hover:bg-orange-500/10 disabled:opacity-50"
                      aria-label={`Retry processing ${item.name}`}
                    >
                      {retryingFileIds.includes(item.file_id) ? "Retrying…" : "Retry processing"}
                    </button>
                  )}
                  {!isFolder || !isLoading ? (
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        onStartRename(item);
                      }}
                      className="rounded-lg px-2 py-1 text-xs font-medium text-cream-muted transition hover:bg-cream-surface hover:text-orange-300 md:opacity-0 md:group-hover:opacity-100"
                      aria-label={`Rename ${item.name}`}
                    >
                      Rename
                    </button>
                  ) : null}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
