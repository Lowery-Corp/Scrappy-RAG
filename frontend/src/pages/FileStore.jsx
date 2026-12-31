import { useCallback, useEffect, useRef, useState } from "react";
import {
  createFolder as createFolderRequest,
  getBucketFolder,
  renamePath,
  syncBucketStructure,
} from "../services/blob";
import { uploadFile, deleteFile, bulkDeleteFiles, retryFileProcessing } from "../services/user_files"
import CreateFolder from "../components/fileStoreComs/CreateFolder";
import FileRename from "../components/fileStoreComs/FileRename";
import UploadProgress from "../components/fileStoreComs/UploadProgress";
import FileStoreHeader from "../components/fileStoreComs/FileStoreHeader";
import FileDisplay from "../components/fileStoreComs/FileDisplay";
import ModelSelector from "../components/ModelSelector";

const formatFileDate = (value) => {
  if (!value) return "-";

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "-";

  return date.toLocaleDateString();
};

const formatFileSize = (value) => {
  const bytes = Number(value);

  if (!Number.isFinite(bytes) || bytes < 0) return "-";
  if (bytes === 0) return "0 B";

  const units = ["B", "KB", "MB", "GB", "TB"];
  const unitIndex = Math.min(
    Math.floor(Math.log(bytes) / Math.log(1024)),
    units.length - 1,
  );
  const size = bytes / 1024 ** unitIndex;
  const maximumFractionDigits = unitIndex === 0 ? 0 : 1;

  return `${size.toLocaleString(undefined, { maximumFractionDigits })} ${units[unitIndex]}`;
};

const errorDetail = (error) => {
  const detail = error?.response?.data?.detail;
  return typeof detail === "string" ? detail : "Please try again.";
};

export default function FileStore() {
  const [files, setFiles] = useState([]);
  const [folders, setFolders] = useState([]);
  const [currentPath, setCurrentPath] = useState("/");
  const [selectedItems, setSelectedItems] = useState([]);
  const [showNewFolderModal, setShowNewFolderModal] = useState(false);
  const [renameTarget, setRenameTarget] = useState(null);
  const [isDragOver, setIsDragOver] = useState(false);
  const [uploadProgress, setUploadProgress] = useState({});
  const [searchQuery, setSearchQuery] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [fileUploadCounter, setFileUploadCounter] = useState(null);
  const [embeddingModel, setEmbeddingModel] = useState("");
  const [storeError, setStoreError] = useState("");
  const [retryingFileIds, setRetryingFileIds] = useState([]);
  const retryingFileIdsRef = useRef(new Set());
  const loadVersionRef = useRef(0);
  const currentPathRef = useRef(currentPath);
  currentPathRef.current = currentPath;
  const [nextFolderOffset, setNextFolderOffset] = useState(null);
  const [loadingMoreFiles, setLoadingMoreFiles] = useState(false);
  const loadingMoreFilesRef = useRef(false);

  const navigatePath = (path) => {
    loadVersionRef.current += 1;
    currentPathRef.current = path;
    setSelectedItems([]);
    setSearchQuery("");
    setFiles([]);
    setFolders([]);
    setNextFolderOffset(null);
    setIsLoading(true);
    setCurrentPath(path);
  };

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const filteredFolders = folders.filter((folder) =>
    folder.name.toLowerCase().includes(normalizedQuery)
  );

  const filteredFiles = files.filter((file) =>
    file.name.toLowerCase().includes(normalizedQuery)
  );

  const handleSync = async () => {
    try {
      setIsLoading(true);
      await syncBucketStructure();
      await loadFileStructure();
    } catch (error) {
      console.error("Failed to sync bucket structure:", error);
      setStoreError(`Could not sync storage. ${errorDetail(error)}`);
    } finally {
      setIsLoading(false);
    }
  };

  const loadFileStructure = useCallback(async () => {
    const loadVersion = ++loadVersionRef.current;
    const folderPath = currentPathRef.current;
    try {
      setIsLoading(true);
      const response = await getBucketFolder(folderPath);
      const nextFolders = [];
      const nextFiles = [];
      response.items.forEach(({ name, path, type, metadata = {} }) => {
        if (type === "folder") {
          nextFolders.push({
            id: path,
            name,
            type: "folder",
            path,
            createdAt: "-",
          });
        } else {
          nextFiles.push({
            id: path,
            name,
            type: "file",
            size: formatFileSize(metadata.file_size_bytes),
            path,
            createdAt: formatFileDate(metadata.created_at ?? metadata.uploaded_at),
            updatedAt: formatFileDate(metadata.updated_at),
            status: metadata.status ?? "unknown",
            file_id: metadata.file_id,
          });
        }
      });

      if (loadVersion === loadVersionRef.current) {
        setFolders(nextFolders);
        setFiles(nextFiles);
        setNextFolderOffset(response.next_offset);
        setStoreError("");
      }
    } catch (error) {
      console.error("Failed to load bucket structure:", error);
      if (loadVersion === loadVersionRef.current) {
        setStoreError(`Could not load files. ${errorDetail(error)}`);
      }
    } finally {
      if (loadVersion === loadVersionRef.current) setIsLoading(false);
    }
  }, []);

  const loadMoreFiles = async () => {
    if (nextFolderOffset === null || loadingMoreFilesRef.current) return;
    const loadVersion = loadVersionRef.current;
    loadingMoreFilesRef.current = true;
    setLoadingMoreFiles(true);
    try {
      const response = await getBucketFolder(currentPath, nextFolderOffset);
      if (loadVersion !== loadVersionRef.current) return;
      const items = response.items.map(({ name, path, type, metadata = {} }) => ({
        id: path, name, type, path,
        size: type === "file" ? formatFileSize(metadata.file_size_bytes) : undefined,
        createdAt: type === "file" ? formatFileDate(metadata.created_at ?? metadata.uploaded_at) : "-",
        updatedAt: type === "file" ? formatFileDate(metadata.updated_at) : undefined,
        status: metadata.status ?? "unknown",
        file_id: metadata.file_id,
      }));
      setFolders((previous) => [...previous, ...items.filter((item) => item.type === "folder")]);
      setFiles((previous) => [...previous, ...items.filter((item) => item.type === "file")]);
      setNextFolderOffset(response.next_offset);
    } catch (error) {
      setStoreError(`Could not load more files. ${errorDetail(error)}`);
    } finally {
      loadingMoreFilesRef.current = false;
      setLoadingMoreFiles(false);
    }
  };

  useEffect(() => {
    loadFileStructure();
  }, [currentPath, loadFileStructure]);

  const handleFileUpload = async (uploadedFiles) => {
    const filesArray = Array.from(uploadedFiles);
    const failedUploads = [];
    const pendingUploads = [];
    const uploadFolderPath = currentPathRef.current;

    setFileUploadCounter(filesArray.length);

    for (let i = 0; i < filesArray.length; i++) {
      const file = filesArray[i];
      const relativePath = file.webkitRelativePath?.replaceAll("\\", "/") || file.name;
      const relativeFolders = relativePath.split("/").slice(0, -1);
      const uploadPath = `${uploadFolderPath}${relativeFolders.length ? `${relativeFolders.join("/")}/` : ""}`;
      const fileId = `upload-${Date.now()}-${i}`;

      setUploadProgress((prev) => ({
        ...prev,
        [fileId]: { name: relativePath, percent: 0 },
      }));

      try {
        const response = await uploadFile(file, uploadPath, (progressEvent) => {
          const total = progressEvent.total || file.size || 1;
          const percent = Math.round((progressEvent.loaded * 100) / total);

          setUploadProgress((prev) => ({
            ...prev,
            [fileId]: { name: relativePath, percent },
          }));
        }, embeddingModel);
        if (response?.processing_status === "pending") {
          pendingUploads.push(file.name);
        }

        const newFile = {
          id: uploadPath + file.name,
          name: file.name,
          type: "file",
          size: formatFileSize(file.size),
          path: uploadPath + file.name,
          createdAt: response?.created_at
            ? formatFileDate(response.created_at)
            : new Date().toLocaleDateString(),
          updatedAt: response?.updated_at
            ? formatFileDate(response.updated_at)
            : new Date().toLocaleDateString(),
          ...(response || {}),
        };

        // Update remaining count
        setFileUploadCounter(filesArray.length - (i + 1));
        if (uploadPath === currentPathRef.current) {
          setFiles((prev) => [...prev, newFile]);
        }
      } catch (error) {
        console.error(`Failed to upload ${file.name}:`, error);
        failedUploads.push(`${relativePath}: ${errorDetail(error)}`);
        // Still decrement counter even on error
        setFileUploadCounter(filesArray.length - (i + 1));
      } finally {
        setUploadProgress((prev) => {
          const updated = { ...prev };
          delete updated[fileId];
          return updated;
        });
      }
    }

    // Ensure counter is reset to null when done
    setFileUploadCounter(null);

    // Refresh metadata once after the batch; the API updates the stored tree per mutation.
    await loadFileStructure();
    if (failedUploads.length > 0) {
      setStoreError(`Could not upload ${failedUploads.join("; ")}`);
    } else if (pendingUploads.length > 0) {
      setStoreError(`Processing could not start for ${pendingUploads.join(", ")}. Use Retry processing beside the file.`);
    }
  };

  const handleRetryProcessing = async (file) => {
    if (!file.file_id || retryingFileIdsRef.current.has(file.file_id)) return;
    retryingFileIdsRef.current.add(file.file_id);
    setRetryingFileIds([...retryingFileIdsRef.current]);
    try {
      await retryFileProcessing(file.file_id);
      await loadFileStructure();
    } catch (error) {
      setStoreError(`Could not retry ${file.name}. ${errorDetail(error)}`);
    } finally {
      retryingFileIdsRef.current.delete(file.file_id);
      setRetryingFileIds([...retryingFileIdsRef.current]);
    }
  };

  const handleDrop = (e) => {
    e.preventDefault();
    setIsDragOver(false);
    const droppedFiles = e.dataTransfer.files;
    handleFileUpload(droppedFiles);
  };

  const handleDragOver = (e) => {
    e.preventDefault();
    setIsDragOver(true);
  };

  const handleDragLeave = (e) => {
    e.preventDefault();
    setIsDragOver(false);
  };

  const createFolder = async (folderName) => {
    await createFolderRequest(`${currentPath}${folderName}`);
    await loadFileStructure();
  };

  const deleteSelected = async () => {
    const selectedItemIds = [...selectedItems];
    const selectedFiles = files.filter((file) => selectedItemIds.includes(file.id));
    const selectedFolders = folders.filter((folder) =>
      selectedItemIds.includes(folder.id),
    );
    const selectedNames = [...selectedFolders, ...selectedFiles].map((item) => item.name);
    if (selectedNames.length === 0 || !window.confirm(
      `Delete ${selectedNames.length} item(s): ${selectedNames.slice(0, 3).join(", ")}${selectedNames.length > 3 ? ", …" : ""}?`,
    )) return;

    setFiles((prev) => prev.filter((file) => !selectedItemIds.includes(file.id)));
    setFolders((prev) =>
      prev.filter((folder) => !selectedItemIds.includes(folder.id)),
    );
    setSelectedItems([]);

    try {
      await Promise.all([
        ...selectedFolders.map((folder) => bulkDeleteFiles(folder.path)),
        ...selectedFiles.map((file) => deleteFile(file.path)),
      ]);

      await loadFileStructure();
    } catch (error) {
      console.error("Failed to delete selected items:", error);
      await loadFileStructure();
      setStoreError(`Could not delete selected items. ${errorDetail(error)}`);
    }
  };

  const openSelectedFolder = () => {
    const selectedFolder = folders.find((folder) => selectedItems.includes(folder.id));

    if (selectedFolder) {
      navigatePath(selectedFolder.path + "/");
    }
  };

  const startRename = (item) => {
    setRenameTarget(item);
  };

  const confirmRename = async (target, newName) => {
    const parentPath = target.path.slice(0, target.path.lastIndexOf("/") + 1);
    const destinationPath = `${parentPath}${newName}`;

    await renamePath(target.path, destinationPath, target.type === "folder");
    setSelectedItems([]);
    await loadFileStructure();
    setRenameTarget(null);
  };

  const toggleSelection = (itemId) => {
    setSelectedItems((prev) =>
      prev.includes(itemId)
        ? prev.filter((id) => id !== itemId)
        : [...prev, itemId]
    );
  };

  const selectedFolders = selectedItems.filter((id) =>
    folders.some((folder) => folder.id === id)
  );

  const hasOnlyOneFolderSelected =
    selectedFolders.length === 1 && selectedItems.length === 1;

  return (
    <div className="scrappy-store min-h-[calc(100vh-4.25rem)] bg-zinc-950">
      <div className="mx-auto max-w-7xl px-5 py-10 sm:px-8 sm:py-14 lg:px-10">
        {isLoading && (
          <div className="mb-4 flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.12em] text-orange-600 dark:text-orange-300">
            <span className="h-2 w-2 animate-pulse rounded-full bg-orange-500" />
            Syncing workspace
          </div>
        )}

        {storeError && (
          <div role="alert" className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700 dark:border-rose-900 dark:bg-rose-950/30 dark:text-rose-300">
            <span>{storeError}</span>
            <button type="button" onClick={loadFileStructure} className="font-semibold underline underline-offset-2">
              Refresh files
            </button>
          </div>
        )}

        <FileStoreHeader
          onNewFolder={() => setShowNewFolderModal(true)}
          onSync={handleSync}
          onFileUpload={handleFileUpload}
          hasOnlyOneFolderSelected={hasOnlyOneFolderSelected}
          onOpenFolder={openSelectedFolder}
          selectedItems={selectedItems}
          onDeleteSelected={deleteSelected}
          currentPath={currentPath}
          onPathChange={navigatePath}
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
        />

        <div className="mb-6 flex flex-col gap-4 border-b border-cream-line/40 pb-6 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-orange-300">Document processing</p>
            <p className="mt-2 text-sm leading-6 text-cream-muted">Choose an embedding model for files you upload next.</p>
          </div>
          <div className="w-full sm:max-w-xs">
            <ModelSelector kind="embedding" value={embeddingModel} onChange={setEmbeddingModel} />
          </div>
        </div>

        <UploadProgress uploadProgress={uploadProgress} fileUploadCounter={fileUploadCounter}/>

        <FileDisplay
          folders={filteredFolders}
          files={filteredFiles}
          selectedItems={selectedItems}
          onToggleSelection={toggleSelection}
          onDoubleClickFolder={navigatePath}
          onStartRename={startRename}
          onRetryProcessing={handleRetryProcessing}
          retryingFileIds={retryingFileIds}
          isDragOver={isDragOver}
          onDrop={handleDrop}
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
        />
        {nextFolderOffset !== null && (
          <button type="button" onClick={loadMoreFiles} disabled={loadingMoreFiles} className="mt-5 rounded-lg border border-cream-line/60 px-4 py-2 text-sm font-medium text-cream transition hover:border-orange-500 hover:bg-cream-surface/40 disabled:opacity-50">
            {loadingMoreFiles ? "Loading files..." : "Load more files"}
          </button>
        )}
      </div>

      <CreateFolder
        isVisible={showNewFolderModal}
        onClose={() => setShowNewFolderModal(false)}
        onCreateFolder={createFolder}
      />

      <FileRename
        key={renameTarget?.id || renameTarget?.path || "rename"}
        renameTarget={renameTarget}
        onClose={() => setRenameTarget(null)}
        onConfirmRename={confirmRename}
      />
    </div>
  );
}
