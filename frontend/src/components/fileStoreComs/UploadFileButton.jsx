import React, { useEffect, useRef, useState } from "react";

export default function UploadFileButton({ onFileUpload, className = "" }) {
  const [open, setOpen] = useState(false);
  const wrapperRef = useRef(null);
  const fileInputRef = useRef(null);
  const folderInputRef = useRef(null);

  const handleFiles = (event) => {
    const fileList = event.target.files;
    if (!fileList || fileList.length === 0) return;
    onFileUpload(Array.from(fileList));
    event.target.value = "";
    setOpen(false);
  };

  useEffect(() => {
    const handleClickOutside = (event) => {
      if (!wrapperRef.current?.contains(event.target)) {
        setOpen(false);
      }
    };

    const handleEscape = (event) => {
      if (event.key === "Escape") setOpen(false);
    };

    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleEscape);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleEscape);
    };
  }, []);

  return (
    <div ref={wrapperRef} className="relative inline-block">
      <button
        type="button"
        aria-expanded={open}
        aria-haspopup="menu"
        onClick={() => setOpen((prev) => !prev)}
        className={className}
      >
        <span aria-hidden="true">↑</span> Upload
      </button>

      {open && (
        <div role="menu" className="absolute left-0 top-full z-20 mt-2 min-w-[190px] overflow-hidden rounded-xl border border-zinc-200 bg-white p-1 shadow-xl shadow-zinc-900/10 dark:border-zinc-700 dark:bg-zinc-900">
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="block w-full rounded-lg px-3 py-2 text-left text-sm font-medium text-zinc-700 transition hover:bg-orange-50 hover:text-orange-700 dark:text-cream-muted dark:hover:bg-orange-500/10 dark:hover:text-orange-300"
          >
            Upload Files
          </button>

          <button
            type="button"
            onClick={() => folderInputRef.current?.click()}
            className="mt-1 block w-full rounded-lg border-t border-zinc-100 px-3 py-2 text-left text-sm font-medium text-zinc-700 transition hover:bg-orange-50 hover:text-orange-700 dark:border-zinc-800 dark:text-cream-muted dark:hover:bg-orange-500/10 dark:hover:text-orange-300"
          >
            Upload Folder
          </button>
        </div>
      )}

      <input
        ref={fileInputRef}
        type="file"
        multiple
        className="hidden"
        onChange={handleFiles}
      />

      <input
        ref={folderInputRef}
        type="file"
        multiple
        webkitdirectory=""
        className="hidden"
        onChange={handleFiles}
      />
    </div>
  );
}
