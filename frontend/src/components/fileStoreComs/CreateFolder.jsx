import { useRef, useState } from "react";

export default function CreateFolder({ isVisible, onClose, onCreateFolder }) {
  const [folderName, setFolderName] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const pendingRef = useRef(false);

  const handleSubmit = async () => {
    if (folderName.trim() && !pendingRef.current) {
      pendingRef.current = true;
      setPending(true);
      setError("");
      try {
        await onCreateFolder(folderName.trim());
        setFolderName("");
        onClose();
      } catch (cause) {
        const detail = cause?.response?.data?.detail;
        setError(typeof detail === "string" ? detail : "Could not create the folder. Please try again.");
      } finally {
        pendingRef.current = false;
        setPending(false);
      }
    }
  };

  const handleClose = () => {
    if (pendingRef.current) return;
    setFolderName("");
    setError("");
    onClose();
  };

  if (!isVisible) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/45 p-4 backdrop-blur-sm" onMouseDown={(event) => event.target === event.currentTarget && handleClose()}>
      <div role="dialog" aria-modal="true" aria-labelledby="create-folder-title" className="w-full max-w-md rounded-3xl border border-zinc-200 bg-white p-6 shadow-2xl dark:border-zinc-700 dark:bg-zinc-900">
        <p className="text-xs font-semibold uppercase tracking-[0.14em] text-orange-600 dark:text-orange-300">File store</p>
        <h2 id="create-folder-title" className="mb-5 mt-1 text-xl font-bold tracking-tight text-zinc-950 dark:text-cream">
          Create New Folder
        </h2>
        <input
          aria-label="Folder name"
          type="text"
          value={folderName}
          onChange={(e) => setFolderName(e.target.value)}
          placeholder="Folder name"
          className="h-12 w-full rounded-xl border border-zinc-200 bg-zinc-50 px-4 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-orange-500 focus:bg-white focus:outline-none focus:ring-4 focus:ring-orange-500/10 dark:border-zinc-700 dark:bg-zinc-800 dark:text-cream"
          onKeyDown={(e) => e.key === "Enter" && handleSubmit()}
          autoFocus
        />
        {error && <p role="alert" className="mt-2 text-sm text-rose-600">{error}</p>}
        <div className="mt-5 flex gap-3">
          <button
            onClick={handleClose}
            disabled={pending}
            className="h-11 flex-1 rounded-xl border border-zinc-200 px-4 text-sm font-semibold text-zinc-600 transition hover:bg-zinc-50 dark:border-zinc-700 dark:text-cream-muted dark:hover:bg-zinc-800"
          >
            Cancel
          </button>
          <button
            onClick={handleSubmit}
            disabled={!folderName.trim() || pending}
            className="h-11 flex-1 rounded-xl bg-orange-700 px-4 text-sm font-semibold text-white transition hover:bg-orange-800 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Create
          </button>
        </div>
      </div>
    </div>
  );
}
