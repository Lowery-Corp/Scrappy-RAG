import { useCallback, useMemo, useState } from "react";
import { Link } from "react-router-dom";

const formatFileDate = (value) => {
  if (!value) return "-";

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "-";

  return date.toLocaleDateString();
};

export default function ChatFileSelector({
  selectedChatId,
  userFiles,
  selectedFileIds,
  onFileSelect,
  busy = false,
  className = "",
}) {
  const [searchQuery, setSearchQuery] = useState("");

  const getFileName = useCallback((file) => {
    return file.name || String(file.storage_key).split("/").pop() || "Untitled File";
  }, []);

  const removeNonePdfFiles = useCallback(
    (files) => {
      return files.filter((file) => {
        const fileName = getFileName(file);
        const fileExtension = fileName.split(".").pop().toLowerCase();
        return fileExtension === "pdf";
      });
    },
    [getFileName],
  );

  const onlyCompleteFiles = useCallback((files) => {
    return files.filter(
      (file) => String(file.status || "").toLowerCase() === "complete",
    );
  }, []);

  const sortFilesByName = useCallback((files) => {
    return [...files].sort((a, b) => {
      const nameA = (a.name || "").toLowerCase();
      const nameB = (b.name || "").toLowerCase();

      if (nameA < nameB) return -1;
      if (nameA > nameB) return 1;

      return 0;
    });
  }, []);

  const selectedFiles = useMemo(() => {
    const completeUserFiles = onlyCompleteFiles(userFiles);
    const parsedSelectedFiles = completeUserFiles.filter((file) =>
      selectedFileIds.includes(file.file_id),
    );

    const selectedFilesWithNames = parsedSelectedFiles.map((file) => ({
      ...file,
      name: getFileName(file),
    }));

    const filteredPdfFiles = removeNonePdfFiles(selectedFilesWithNames);

    return sortFilesByName(filteredPdfFiles);
  }, [getFileName, onlyCompleteFiles, removeNonePdfFiles, selectedFileIds, sortFilesByName, userFiles]);

  const files = useMemo(() => {
    const completeUserFiles = onlyCompleteFiles(userFiles);
    const notSelectedFiles = completeUserFiles.filter(
      (file) => !selectedFileIds.includes(file.file_id),
    );

    const filesWithNames = notSelectedFiles.map((file) => ({
      ...file,
      name: getFileName(file),
    }));

    const filteredPdfFiles = removeNonePdfFiles(filesWithNames);

    return sortFilesByName(filteredPdfFiles);
  }, [getFileName, onlyCompleteFiles, removeNonePdfFiles, selectedFileIds, sortFilesByName, userFiles]);

  const normalizedSearchQuery = searchQuery.trim().toLowerCase();

  const filteredSelectedFiles = selectedFiles.filter((file) =>
    file.name.toLowerCase().includes(normalizedSearchQuery),
  );

  const filteredFiles = files.filter((file) =>
    file.name.toLowerCase().includes(normalizedSearchQuery),
  );

  return (
    <aside className={`flex w-full flex-col overflow-hidden rounded-xl border border-cream-line/40 bg-zinc-900/60 lg:h-[calc(100vh-4.25rem)] lg:w-72 lg:shrink-0 lg:rounded-none lg:border-y-0 lg:border-r-0 xl:w-80 ${className}`}>
      <div className="shrink-0 border-b border-cream-line/40 p-4 text-left">
        <div className="flex items-center justify-between gap-2">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-orange-300">Context</p>
            <h2 className="mt-2 text-2xl font-semibold tracking-tight text-cream">Your files</h2>
          </div>

          <Link
            to="/store"
            className="rounded-lg border border-orange-800 bg-orange-950/40 px-2.5 py-1.5 text-xs font-medium text-orange-200 transition-colors hover:border-orange-500 hover:bg-orange-900/50"
          >
            Upload
          </Link>
        </div>

        <label className="mt-3 block">
          <span className="sr-only">Search Files</span>
          <input
            type="search"
            value={searchQuery}
            onChange={(event) => setSearchQuery(event.target.value)}
            placeholder="Search files..."
            className="h-10 w-full rounded-lg border border-cream-line/50 bg-zinc-950 px-3 text-sm text-cream outline-none transition-colors placeholder:text-cream-muted/60 focus:border-orange-500 focus:ring-2 focus:ring-orange-500/10"
          />
        </label>
      </div>

      <div className="max-h-[28%] shrink-0 overflow-hidden border-b border-cream-line/40 px-3 py-3 text-left">
        { selectedChatId ?
          <>
            <h2 className="m-0 px-2 text-xs font-normal tracking-wide text-zinc-500 dark:text-cream-muted/80">
              Selected Files
            </h2>
            <div className="mt-1.5 max-h-[calc(100%-1.25rem)] overflow-y-auto pr-1">
              {filteredSelectedFiles.length > 0 ? (
                <div className="space-y-1">
                  {filteredSelectedFiles.map((file) => {
                    const fileId = file.file_id;
                    const fileName = file.name;
                    const isSelected = false;
                    const isActive = false;
                    const updatedAt = formatFileDate(file.updated_at);

                    return (
                      <div
                        key={fileId}
                        className={`group min-w-56 rounded-md border px-2 py-1 text-left transition-colors lg:min-w-0 ${
                          isActive
                            ? "border-orange-300 bg-orange-50 dark:border-orange-700 dark:bg-orange-950/40"
                            : "border-transparent bg-transparent hover:bg-zinc-50 dark:hover:bg-zinc-700/60"
                        } ${isSelected ? "ring-1 ring-red-400 dark:ring-red-500" : ""}`}
                      >
                        <button
                          type="button"
                          onClick={() => onFileSelect(fileId)}
                          disabled={busy}
                          aria-label={`Remove ${fileName} from chat`}
                          className="w-full min-w-0 text-left"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <p className="m-0 min-w-0 overflow-hidden text-ellipsis whitespace-nowrap text-xs font-normal text-zinc-800 dark:text-cream">
                              {fileName}
                            </p>

                            <span className="hidden shrink-0 text-xs font-normal text-zinc-400 dark:text-cream-muted/70 xl:inline">
                              {updatedAt}
                            </span>
                          </div>
                        </button>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <p className="text-xs font-normal text-zinc-400 dark:text-cream-muted/70">
                  {searchQuery
                    ? "No selected files match your search"
                    : "No files selected"}
                </p>
              )}
            </div>
          </>
        : <p className="text-xs font-normal text-zinc-400 dark:text-cream-muted/70">
            Select files to attach to your new chat.
          </p>
        }
      </div>

      <div className="flex min-h-0 flex-1 flex-col overflow-hidden p-2">
        <h2 className="m-0 shrink-0 px-2 text-xs font-normal tracking-wide text-zinc-500 dark:text-cream-muted/80">
          All Files
        </h2>

        <div className="mt-1.5 min-h-0 flex-1 overflow-y-auto pr-1">
          {filteredFiles.length > 0 ? (
            <div className="flex gap-1 lg:flex-col">
              {filteredFiles.map((file) => {
                const fileId = file.file_id;
                const fileName = file.name;
                const isSelected = false;
                const isActive = false;
                const updatedAt = formatFileDate(file.updated_at);

                return (
                  <div
                    key={fileId}
                    className={`group min-w-56 rounded-md border px-2 py-1 text-left transition-colors lg:min-w-0 ${
                      isActive
                        ? "border-orange-300 bg-orange-50 dark:border-orange-700 dark:bg-orange-950/40"
                        : "border-transparent bg-transparent hover:bg-zinc-50 dark:hover:bg-zinc-700/60"
                    } ${isSelected ? "ring-1 ring-red-400 dark:ring-red-500" : ""}`}
                  >
                    <button
                      type="button"
                      onClick={() => onFileSelect(fileId)}
                      disabled={busy}
                      aria-label={`Add ${fileName} to chat`}
                      className="w-full min-w-0 text-left"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <p className="m-0 min-w-0 overflow-hidden text-ellipsis whitespace-nowrap text-xs font-normal text-zinc-800 dark:text-cream">
                          {fileName}
                        </p>

                        <span className="hidden shrink-0 text-xs font-normal text-zinc-400 dark:text-cream-muted/70 xl:inline">
                          {updatedAt}
                        </span>
                      </div>
                    </button>
                  </div>
                );
              })}
            </div>
          ) : (
            <p className="px-2 py-1 text-xs font-normal text-zinc-400 dark:text-cream-muted/70">
              {searchQuery ? "No files match your search" : "No available files"}
            </p>
          )}
        </div>
      </div>
    </aside>
  );
}
