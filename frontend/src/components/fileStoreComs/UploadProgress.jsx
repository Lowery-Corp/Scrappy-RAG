export default function UploadProgress({ uploadProgress, fileUploadCounter }) {
  if (Object.keys(uploadProgress).length === 0) return null;

  return (
    <div className="mb-5 rounded-2xl border border-zinc-200 bg-white p-4 shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
      <h3 className="mb-3 text-sm font-semibold text-zinc-900 dark:text-cream">
        Uploading Files... {fileUploadCounter !== null ? `(${fileUploadCounter} remaining)` : ""}
      </h3>
      {Object.entries(uploadProgress).map(([fileId, progress]) => (
        <div key={fileId} className="mb-2">
          <div className="mb-1 flex justify-between text-xs font-medium text-zinc-500 dark:text-cream-muted/80">
            <span className="truncate pr-2">{progress.name}</span>
            <span>{progress.percent}%</span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-800">
            <div
              className="h-2 rounded-full bg-orange-700 transition-all duration-300"
              style={{ width: `${progress.percent}%` }}
            />
          </div>
        </div>
      ))}
    </div>
  );
}
