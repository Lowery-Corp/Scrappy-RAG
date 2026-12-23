import { useCallback, useEffect, useState } from "react";
import {
  createFolder as createFolderRequest,
  getBucketStructure,
  renamePath,
  syncBucketStructure,
} from "../services/blob";
import { uploadFile, deleteFile, bulkDeleteFiles } from "../services/user_files"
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
    } finally {
      setIsLoading(false);
    }
  };

  const getNodeAtPath = useCallback((structure, path) => {
    if (!structure || path === "/") return structure || {};

    const parts = path.split("/").filter(Boolean);
    let current = structure;

    for (const part of parts) {
      if (!current?.[part] || typeof current[part] !== "object") {
        return {};
      }
      current = current[part];
    }

    return current;
  }, []);

  const loadFileStructure = useCallback(async () => {
    try {
      setIsLoading(true);

      const response = await getBucketStructure();

      const structure = response?.bucket_structure ?? response ?? {};
      const fileMetadata = response?.file_metadata ?? {};
      const currentFolder = getNodeAtPath(structure, currentPath);

      const nextFolders = [];
      const nextFiles = [];
      let idCounter = 1;

      Object.entries(currentFolder).forEach(([name, value]) => {
        const itemPath = currentPath === "/" ? `/${name}` : `${currentPath}${name}`;

        if (value && typeof value === "object") {
          nextFolders.push({
            id: `folder-${idCounter++}`,
            name,
            type: "folder",
            path: itemPath,
            createdAt: new Date().toISOString().split("T")[0],
          });
        } else {
          const metadata = fileMetadata[itemPath] ?? {};
          nextFiles.push({
            id: `file-${idCounter++}`,
            name,
            type: "file",
            size: formatFileSize(metadata.file_size_bytes),
            path: itemPath,
            createdAt: formatFileDate(metadata.created_at ?? metadata.uploaded_at),
            updatedAt: formatFileDate(metadata.updated_at),
            status: metadata.status ?? "unknown",
          });
        }
      });

      setFolders(nextFolders);
      setFiles(nextFiles);
    } catch (error) {
      console.error("Failed to load bucket structure:", error);
      setFolders([]);
      setFiles([]);
    } finally {
      setIsLoading(false);
    }
  }, [currentPath, getNodeAtPath]);

  useEffect(() => {
    loadFileStructure();
  }, [loadFileStructure]);

  const handleFileUpload = async (uploadedFiles) => {
    const filesArray = Array.from(uploadedFiles);

    setFileUploadCounter(filesArray.length);

    for (let i = 0; i < filesArray.length; i++) {
      const file = filesArray[i];
      const fileId = `upload-${Date.now()}-${file.name}`;

      setUploadProgress((prev) => ({
        ...prev,
        [fileId]: 0,
      }));

      try {
        const response = await uploadFile(file, currentPath, (progressEvent) => {
          const total = progressEvent.total || file.size || 1;
          const percent = Math.round((progressEvent.loaded * 100) / total);

          setUploadProgress((prev) => ({
            ...prev,
            [fileId]: percent,
          }));
        }, embeddingModel);

        const newFile = {
          id: `file-${Date.now()}-${file.name}`,
          name: file.name,
          type: "file",
          size: formatFileSize(file.size),
          path: currentPath + file.name,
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
        setFiles((prev) => [...prev, newFile]);
      } catch (error) {
        console.error(`Failed to upload ${file.name}:`, error);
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

    // sync after all uploads to refresh structure and get any new metadata
    handleSync().catch((error) =>
      console.error("Failed to sync after deletion:", error)
    );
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
    try {
      await createFolderRequest(`${currentPath}${folderName}`);
      await handleSync();
    } catch (error) {
      console.error("Failed to create folder:", error);
    }
  };

  const deleteSelected = async () => {
    if (
      selectedItems.length === 0 ||
      !confirm(`Delete ${selectedItems.length} item(s)?`)
    ) {
      return;
    }

    const selectedItemIds = [...selectedItems];
    const selectedFiles = files.filter((file) => selectedItemIds.includes(file.id));
    const selectedFolders = folders.filter((folder) =>
      selectedItemIds.includes(folder.id),
    );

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

      await handleSync();
    } catch (error) {
      console.error("Failed to delete selected items:", error);
      await loadFileStructure();
    }
  };

  const openSelectedFolder = () => {
    const selectedFolder = folders.find((folder) => selectedItems.includes(folder.id));

    if (selectedFolder) {
      setCurrentPath(selectedFolder.path + "/");
      setSelectedItems([]);
    }
  };

  const startRename = (item) => {
    setRenameTarget(item);
  };

  const confirmRename = async (target, newName) => {
    const parentPath = target.path.slice(0, target.path.lastIndexOf("/") + 1);
    const destinationPath = `${parentPath}${newName}`;

    try {
      await renamePath(target.path, destinationPath, target.type === "folder");
      await handleSync();
    } catch (error) {
      console.error("Failed to rename path:", error);
    } finally {
      setRenameTarget(null);
    }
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
    <div className="min-h-[calc(100vh-4.25rem)] bg-slate-50 dark:bg-slate-950">
      <div className="mx-auto max-w-[1600px] px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
        {isLoading && (
          <div className="mb-4 flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.12em] text-indigo-600 dark:text-indigo-300">
            <span className="h-2 w-2 animate-pulse rounded-full bg-indigo-500" />
            Syncing workspace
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
          onPathChange={setCurrentPath}
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
        />

        <div className="my-3">
          <ModelSelector kind="embedding" value={embeddingModel} onChange={setEmbeddingModel} />
        </div>

        <UploadProgress uploadProgress={uploadProgress} fileUploadCounter={fileUploadCounter}/>

        <FileDisplay
          folders={filteredFolders}
          files={filteredFiles}
          selectedItems={selectedItems}
          onToggleSelection={toggleSelection}
          onDoubleClickFolder={setCurrentPath}
          onStartRename={startRename}
          isDragOver={isDragOver}
          onDrop={handleDrop}
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
        />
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
