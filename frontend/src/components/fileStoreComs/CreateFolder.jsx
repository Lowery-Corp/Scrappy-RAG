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
      <div role="dialog" aria-modal="true" aria-labelledby="create-folder-title" className="w-full max-w-md rounded-xl border border-cream-line/60 bg-zinc-900 p-6 shadow-2xl sm:p-8">
        <p className="text-xs font-bold uppercase tracking-[0.18em] text-orange-300">File store</p>
        <h2 id="create-folder-title" className="mb-6 mt-3 text-2xl font-semibold tracking-tight text-cream">
          Create New Folder
        </h2>
        <input
          aria-label="Folder name"
          type="text"
          value={folderName}
          onChange={(e) => setFolderName(e.target.value)}
          placeholder="Folder name"
          className="h-12 w-full rounded-lg border border-cream-line/60 bg-zinc-950 px-4 text-sm text-cream placeholder:text-cream-muted/60 focus:border-orange-500 focus:outline-none focus:ring-4 focus:ring-orange-500/10"
          onKeyDown={(e) => e.key === "Enter" && handleSubmit()}
          autoFocus
        />
        {error && <p role="alert" className="mt-2 text-sm text-rose-300">{error}</p>}
        <div className="mt-5 flex gap-3">
          <button
            onClick={handleClose}
            disabled={pending}
            className="h-11 flex-1 rounded-lg border border-cream-line/60 px-4 text-sm font-semibold text-cream-muted transition hover:bg-cream-surface"
          >
            Cancel
          </button>
          <button
            onClick={handleSubmit}
            disabled={!folderName.trim() || pending}
            className="h-11 flex-1 rounded-lg bg-orange-700 px-4 text-sm font-semibold text-white transition hover:bg-orange-800 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Create
          </button>
        </div>
      </div>
    </div>
  );
}
