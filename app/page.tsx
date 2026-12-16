"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  FolderPlus,
  Upload,
  Trash2,
  Search,
  Folder,
  FileText,
  FileSpreadsheet,
  Image as ImageIcon,
  ChevronRight,
  ExternalLink,
  X,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Cloud,
  HardDrive,
  LayoutDashboard,
  FolderKanban,
  ArrowUpRight,
  CheckSquare,
  Square,
} from "lucide-react";
import {
  ACADEMIC_STORAGE_BUCKET,
  StorageBucketRecord,
  StorageFileRecord,
  StorageFolderRecord,
  formatBytes,
  getFileExtension,
  isAllowedDocumentFile,
  sanitizeSegment,
  supabase,
} from "@/lib/supabase";

interface ToastMessage {
  type: "success" | "error";
  text: string;
}

type ActiveView = "console" | "dashboard";
type DashboardKindFilter = "all" | "folder" | "file";
type FileFilterType = "all" | "pdf" | "docx" | "xlsx" | "jpg";

export default function HomePage() {
  const [buckets, setBuckets] = useState<StorageBucketRecord[]>([]);
  const [folders, setFolders] = useState<StorageFolderRecord[]>([]);
  const [files, setFiles] = useState<StorageFileRecord[]>([]);

  const [activeView, setActiveView] = useState<ActiveView>("console");
  const [selectedBucketId, setSelectedBucketId] = useState<string | null>(null);
  const [currentFolderId, setCurrentFolderId] = useState<string | null>(null);

  const [selectedFolderIds, setSelectedFolderIds] = useState<string[]>([]);
  const [selectedFileIds, setSelectedFileIds] = useState<string[]>([]);
  const [isDeletingSelected, setIsDeletingSelected] = useState<boolean>(false);

  const [searchQuery, setSearchQuery] = useState<string>("");
  const [dashboardSearchQuery, setDashboardSearchQuery] = useState<string>("");
  const [dashboardKindFilter, setDashboardKindFilter] =
    useState<DashboardKindFilter>("all");
  const [dashboardExtFilter, setDashboardExtFilter] =
    useState<FileFilterType>("all");

  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isUploading, setIsUploading] = useState<boolean>(false);
  const [isDragging, setIsDragging] = useState<boolean>(false);
  const [toast, setToast] = useState<ToastMessage | null>(null);

  const [isCreateBucketOpen, setIsCreateBucketOpen] = useState<boolean>(false);
  const [newBucketName, setNewBucketName] = useState<string>("");
  const [newBucketDesc, setNewBucketDesc] = useState<string>("");
  const [isCreatingBucket, setIsCreatingBucket] = useState<boolean>(false);

  const [isCreateFolderOpen, setIsCreateFolderOpen] = useState<boolean>(false);
  const [newFolderName, setNewFolderName] = useState<string>("");
  const [isCreatingFolder, setIsCreatingFolder] = useState<boolean>(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const showToast = useCallback((type: "success" | "error", text: string) => {
    setToast({ type, text });
  }, []);

  useEffect(() => {
    if (!toast) {
      return;
    }
    const timer = setTimeout(() => {
      setToast(null);
    }, 4500);
    return () => clearTimeout(timer);
  }, [toast]);

  const clearSelection = useCallback(() => {
    setSelectedFolderIds([]);
    setSelectedFileIds([]);
  }, []);

  const fetchAllData = useCallback(
    async (preferredBucketId?: string | null) => {
      setIsLoading(true);
      try {
        const [bucketsRes, foldersRes, filesRes] = await Promise.all([
          supabase
            .from("storage_buckets")
            .select("*")
            .order("created_at", { ascending: true }),
          supabase
            .from("storage_folders")
            .select("*")
            .order("name", { ascending: true }),
          supabase
            .from("storage_files")
            .select("*")
            .order("uploaded_at", { ascending: false }),
        ]);

        if (bucketsRes.error) {
          throw bucketsRes.error;
        }
        if (foldersRes.error) {
          throw foldersRes.error;
        }
        if (filesRes.error) {
          throw filesRes.error;
        }

        const loadedBuckets = (bucketsRes.data || []) as StorageBucketRecord[];
        const loadedFolders = (foldersRes.data || []) as StorageFolderRecord[];
        const loadedFiles = (filesRes.data || []) as StorageFileRecord[];

        setBuckets(loadedBuckets);
        setFolders(loadedFolders);
        setFiles(loadedFiles);

        setSelectedBucketId((prev) => {
          const targetId = preferredBucketId ?? prev;
          if (targetId && loadedBuckets.some((b) => b.id === targetId)) {
            return targetId;
          }
          return loadedBuckets.length > 0 ? loadedBuckets[0].id : null;
        });
      } catch (err: unknown) {
        const message =
          err instanceof Error
            ? err.message
            : "Gagal memuat data dari Supabase.";
        showToast("error", message);
      } finally {
        setIsLoading(false);
      }
    },
    [showToast]
  );

  useEffect(() => {
    fetchAllData();
  }, [fetchAllData]);

  const bucketNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const bucket of buckets) {
      map.set(bucket.id, bucket.name);
    }
    return map;
  }, [buckets]);

  const activeBucket = useMemo(() => {
    return buckets.find((b) => b.id === selectedBucketId) || null;
  }, [buckets, selectedBucketId]);

  const currentFolder = useMemo(() => {
    if (!currentFolderId) {
      return null;
    }
    return folders.find((f) => f.id === currentFolderId) || null;
  }, [folders, currentFolderId]);

  const breadcrumbChain = useMemo(() => {
    if (!currentFolder) {
      return [];
    }
    const chain: StorageFolderRecord[] = [];
    let pointer: StorageFolderRecord | undefined = currentFolder;
    const visited = new Set<string>();

    while (pointer && !visited.has(pointer.id)) {
      visited.add(pointer.id);
      chain.unshift(pointer);
      pointer = pointer.parent_folder_id
        ? folders.find((item) => item.id === pointer?.parent_folder_id)
        : undefined;
    }
    return chain;
  }, [currentFolder, folders]);

  const bucketItemCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const bucket of buckets) {
      const folderCount = folders.filter((f) => f.bucket_id === bucket.id).length;
      const fileCount = files.filter((fl) => fl.bucket_id === bucket.id).length;
      counts.set(bucket.id, folderCount + fileCount);
    }
    return counts;
  }, [buckets, folders, files]);

  const totalUsedBytes = useMemo(() => {
    return files.reduce((acc, item) => acc + (Number(item.file_size) || 0), 0);
  }, [files]);

  const isConsoleSearching = searchQuery.trim().length > 0;

  const visibleFolders = useMemo(() => {
    if (!activeBucket) {
      return [];
    }
    const keyword = searchQuery.trim().toLowerCase();

    return folders.filter((folder) => {
      if (folder.bucket_id !== activeBucket.id) {
        return false;
      }
      if (keyword.length > 0) {
        return (
          folder.name.toLowerCase().includes(keyword) ||
          folder.folder_path.toLowerCase().includes(keyword)
        );
      }
      if (currentFolderId) {
        return folder.parent_folder_id === currentFolderId;
      }
      return folder.parent_folder_id === null;
    });
  }, [activeBucket, folders, searchQuery, currentFolderId]);

  const visibleFiles = useMemo(() => {
    if (!activeBucket) {
      return [];
    }
    const keyword = searchQuery.trim().toLowerCase();

    return files.filter((file) => {
      if (file.bucket_id !== activeBucket.id) {
        return false;
      }
      if (keyword.length > 0) {
        return (
          file.file_name.toLowerCase().includes(keyword) ||
          file.folder_path.toLowerCase().includes(keyword) ||
          file.file_extension.toLowerCase().includes(keyword)
        );
      }
      if (currentFolderId) {
        return file.folder_id === currentFolderId;
      }
      return file.folder_id === null;
    });
  }, [activeBucket, files, searchQuery, currentFolderId]);

  const dashboardFilteredFolders = useMemo(() => {
    if (dashboardKindFilter === "file" || dashboardExtFilter !== "all") {
      return [];
    }
    const keyword = dashboardSearchQuery.trim().toLowerCase();

    return folders.filter((folder) => {
      if (!keyword) {
        return true;
      }
      const bucketLabel = (
        bucketNameById.get(folder.bucket_id) || ""
      ).toLowerCase();
      return (
        folder.name.toLowerCase().includes(keyword) ||
        folder.folder_path.toLowerCase().includes(keyword) ||
        bucketLabel.includes(keyword)
      );
    });
  }, [
    folders,
    dashboardSearchQuery,
    dashboardKindFilter,
    dashboardExtFilter,
    bucketNameById,
  ]);

  const dashboardFilteredFiles = useMemo(() => {
    if (dashboardKindFilter === "folder") {
      return [];
    }
    const keyword = dashboardSearchQuery.trim().toLowerCase();

    return files.filter((file) => {
      const ext = file.file_extension.toLowerCase();
      if (dashboardExtFilter !== "all") {
        if (dashboardExtFilter === "jpg") {
          if (ext !== "jpg" && ext !== "jpeg") {
            return false;
          }
        } else if (ext !== dashboardExtFilter) {
          return false;
        }
      }

      if (!keyword) {
        return true;
      }

      const bucketLabel = (bucketNameById.get(file.bucket_id) || "").toLowerCase();
      return (
        file.file_name.toLowerCase().includes(keyword) ||
        file.folder_path.toLowerCase().includes(keyword) ||
        bucketLabel.includes(keyword) ||
        ext.includes(keyword)
      );
    });
  }, [
    files,
    dashboardSearchQuery,
    dashboardKindFilter,
    dashboardExtFilter,
    bucketNameById,
  ]);

  const toggleFolderSelection = (folderId: string) => {
    setSelectedFolderIds((prev) =>
      prev.includes(folderId)
        ? prev.filter((id) => id !== folderId)
        : [...prev, folderId]
    );
  };

  const toggleFileSelection = (fileId: string) => {
    setSelectedFileIds((prev) =>
      prev.includes(fileId)
        ? prev.filter((id) => id !== fileId)
        : [...prev, fileId]
    );
  };

  const handleToggleSelectAllInView = (
    targetFolders: StorageFolderRecord[],
    targetFiles: StorageFileRecord[]
  ) => {
    const folderIdsInView = targetFolders.map((f) => f.id);
    const fileIdsInView = targetFiles.map((fl) => fl.id);

    const allSelected =
      (folderIdsInView.length > 0 || fileIdsInView.length > 0) &&
      folderIdsInView.every((id) => selectedFolderIds.includes(id)) &&
      fileIdsInView.every((id) => selectedFileIds.includes(id));

    if (allSelected) {
      setSelectedFolderIds((prev) =>
        prev.filter((id) => !folderIdsInView.includes(id))
      );
      setSelectedFileIds((prev) =>
        prev.filter((id) => !fileIdsInView.includes(id))
      );
    } else {
      setSelectedFolderIds((prev) =>
        Array.from(new Set([...prev, ...folderIdsInView]))
      );
      setSelectedFileIds((prev) =>
        Array.from(new Set([...prev, ...fileIdsInView]))
      );
    }
  };

  const performBatchDelete = async (
    folderIdsToDelete: string[],
    fileIdsToDelete: string[]
  ) => {
    if (folderIdsToDelete.length === 0 && fileIdsToDelete.length === 0) {
      return;
    }

    const totalCount = folderIdsToDelete.length + fileIdsToDelete.length;
    const confirmed = window.confirm(
      `Hapus ${totalCount} item terpilih (${folderIdsToDelete.length} folder, ${fileIdsToDelete.length} file)?`
    );
    if (!confirmed) {
      return;
    }

    setIsDeletingSelected(true);
    try {
      const targetFolders = folders.filter((f) =>
        folderIdsToDelete.includes(f.id)
      );

      const filesFromSelectedFolders = files.filter((file) =>
        targetFolders.some(
          (folder) =>
            file.bucket_id === folder.bucket_id &&
            (file.folder_id === folder.id ||
              file.folder_path === folder.folder_path ||
              file.folder_path.startsWith(`${folder.folder_path}/`))
        )
      );

      const directSelectedFiles = files.filter((file) =>
        fileIdsToDelete.includes(file.id)
      );

      const combinedFilesMap = new Map<string, StorageFileRecord>();
      for (const item of [...filesFromSelectedFolders, ...directSelectedFiles]) {
        combinedFilesMap.set(item.id, item);
      }
      const allFilesToRemove = Array.from(combinedFilesMap.values());

      if (allFilesToRemove.length > 0) {
        const storagePaths = allFilesToRemove.map((f) => f.storage_path);
        const { error: storageErr } = await supabase.storage
          .from(ACADEMIC_STORAGE_BUCKET)
          .remove(storagePaths);

        if (storageErr) {
          throw storageErr;
        }

        const fileIdsToRemove = allFilesToRemove.map((f) => f.id);
        const { error: filesDbErr } = await supabase
          .from("storage_files")
          .delete()
          .in("id", fileIdsToRemove);

        if (filesDbErr) {
          throw filesDbErr;
        }
      }

      if (folderIdsToDelete.length > 0) {
        const { error: foldersDbErr } = await supabase
          .from("storage_folders")
          .delete()
          .in("id", folderIdsToDelete);

        if (foldersDbErr) {
          throw foldersDbErr;
        }

        if (currentFolderId && folderIdsToDelete.includes(currentFolderId)) {
          setCurrentFolderId(null);
        }
      }

      clearSelection();
      await fetchAllData(activeBucket?.id ?? null);
      showToast("success", `${totalCount} item terpilih berhasil dihapus.`);
    } catch (err: unknown) {
      const message =
        err instanceof Error
          ? err.message
          : "Gagal menghapus item yang dipilih.";
      showToast("error", message);
    } finally {
      setIsDeletingSelected(false);
    }
  };

  const handleSelectBucket = (bucketId: string) => {
    setActiveView("console");
    setSelectedBucketId(bucketId);
    setCurrentFolderId(null);
    setSearchQuery("");
    clearSelection();
  };

  const handleJumpToFolderLocation = (folder: StorageFolderRecord) => {
    setSelectedBucketId(folder.bucket_id);
    setCurrentFolderId(folder.id);
    setSearchQuery("");
    clearSelection();
    setActiveView("console");
  };

  const handleJumpToFileLocation = (file: StorageFileRecord) => {
    setSelectedBucketId(file.bucket_id);
    setCurrentFolderId(file.folder_id || null);
    setSearchQuery("");
    clearSelection();
    setActiveView("console");
  };

  const handleCreateBucket = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = newBucketName
      .trim()
      .replace(/\s+/g, "-")
      .replace(/[^a-zA-Z0-9-]/g, "");

    if (!cleanName) {
      showToast(
        "error",
        "Nama penyimpanan tidak valid. Gunakan huruf, angka, atau tanda hubung."
      );
      return;
    }

    setIsCreatingBucket(true);
    try {
      const descriptionText =
        newBucketDesc.trim() || `Penyimpanan dokumen untuk ${cleanName}`;

      const { data, error } = await supabase
        .from("storage_buckets")
        .insert({
          name: cleanName,
          description: descriptionText,
        })
        .select("*")
        .single();

      if (error) {
        throw error;
      }

      setNewBucketName("");
      setNewBucketDesc("");
      setIsCreateBucketOpen(false);
      setCurrentFolderId(null);
      clearSelection();
      setActiveView("console");
      await fetchAllData(data.id);
      showToast("success", `Penyimpanan "${cleanName}" berhasil dibuat.`);
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : "Gagal membuat penyimpanan baru.";
      showToast("error", message);
    } finally {
      setIsCreatingBucket(false);
    }
  };

  const handleDeleteBucket = async () => {
    if (!activeBucket) {
      return;
    }

    const confirmed = window.confirm(
      `Hapus penyimpanan "${activeBucket.name}" beserta seluruh folder dan file di dalamnya?`
    );
    if (!confirmed) {
      return;
    }

    try {
      const bucketFiles = files.filter((f) => f.bucket_id === activeBucket.id);
      if (bucketFiles.length > 0) {
        const pathsToRemove = bucketFiles.map((f) => f.storage_path);
        const { error: storageError } = await supabase.storage
          .from(ACADEMIC_STORAGE_BUCKET)
          .remove(pathsToRemove);

        if (storageError) {
          throw storageError;
        }
      }

      const { error: dbError } = await supabase
        .from("storage_buckets")
        .delete()
        .eq("id", activeBucket.id);

      if (dbError) {
        throw dbError;
      }

      setCurrentFolderId(null);
      clearSelection();
      await fetchAllData(null);
      showToast("success", `Penyimpanan "${activeBucket.name}" berhasil dihapus.`);
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : "Gagal menghapus penyimpanan.";
      showToast("error", message);
    }
  };

  const handleCreateFolder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeBucket) {
      return;
    }

    const cleanFolderName = sanitizeSegment(newFolderName);
    if (!cleanFolderName) {
      showToast("error", "Nama folder tidak valid.");
      return;
    }

    const computedPath = currentFolder
      ? `${currentFolder.folder_path}/${cleanFolderName}`
      : cleanFolderName;

    setIsCreatingFolder(true);
    try {
      const { error } = await supabase.from("storage_folders").insert({
        bucket_id: activeBucket.id,
        parent_folder_id: currentFolder ? currentFolder.id : null,
        name: cleanFolderName,
        folder_path: computedPath,
      });

      if (error) {
        throw error;
      }

      setNewFolderName("");
      setIsCreateFolderOpen(false);
      await fetchAllData(activeBucket.id);
      showToast("success", `Folder "${cleanFolderName}" berhasil dibuat.`);
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : "Gagal membuat folder.";
      showToast("error", message);
    } finally {
      setIsCreatingFolder(false);
    }
  };

  const processFileUploads = async (fileList: FileList | File[]) => {
    if (!activeBucket) {
      showToast("error", "Pilih penyimpanan terlebih dahulu.");
      return;
    }

    const incomingFiles = Array.from(fileList);
    if (incomingFiles.length === 0) {
      return;
    }

    const validFiles = incomingFiles.filter((file) => isAllowedDocumentFile(file));
    const rejectedFiles = incomingFiles.filter((file) => !isAllowedDocumentFile(file));

    if (rejectedFiles.length > 0) {
      showToast(
        "error",
        `Format tidak didukung: ${rejectedFiles
          .map((f) => f.name)
          .join(", ")}. Gunakan PDF, DOCX, XLSX, atau JPG.`
      );
    }

    if (validFiles.length === 0) {
      return;
    }

    setIsUploading(true);
    let uploadedCount = 0;

    try {
      const folderPrefix = currentFolder ? `${currentFolder.folder_path}/` : "";

      for (const file of validFiles) {
        const ext = getFileExtension(file.name);
        const baseName = file.name.replace(/\.[^/.]+$/, "");
        const safeBase = sanitizeSegment(baseName) || "dokumen";
        const uniqueFileName = `${Date.now()}_${safeBase}.${ext}`;
        const storagePath = `${activeBucket.name}/${folderPrefix}${uniqueFileName}`;

        const { error: uploadError } = await supabase.storage
          .from(ACADEMIC_STORAGE_BUCKET)
          .upload(storagePath, file, {
            contentType: file.type || "application/octet-stream",
            upsert: false,
          });

        if (uploadError) {
          throw uploadError;
        }

        const { data: publicUrlData } = supabase.storage
          .from(ACADEMIC_STORAGE_BUCKET)
          .getPublicUrl(storagePath);

        const { error: insertError } = await supabase.from("storage_files").insert({
          bucket_id: activeBucket.id,
          folder_id: currentFolder ? currentFolder.id : null,
          folder_path: currentFolder ? currentFolder.folder_path : "",
          file_name: file.name,
          storage_path: storagePath,
          public_url: publicUrlData.publicUrl,
          mime_type: file.type || "application/octet-stream",
          file_extension: ext,
          file_size: file.size,
        });

        if (insertError) {
          throw insertError;
        }

        uploadedCount += 1;
      }

      await fetchAllData(activeBucket.id);
      showToast(
        "success",
        `${uploadedCount} file berhasil diunggah ke ${activeBucket.name}/${
          currentFolder ? `${currentFolder.folder_path}/` : ""
        }`
      );
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : "Gagal mengunggah file.";
      showToast("error", message);
    } finally {
      setIsUploading(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
    }
  };

  const handleDeleteFolder = async (folder: StorageFolderRecord) => {
    await performBatchDelete([folder.id], []);
  };

  const handleDeleteFile = async (file: StorageFileRecord) => {
    await performBatchDelete([], [file.id]);
  };

  const renderFileBadge = (ext: string) => {
    const normalized = ext.toLowerCase();
    if (normalized === "jpg" || normalized === "jpeg") {
      return (
        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-sky-50 border border-sky-100 shrink-0">
          <ImageIcon className="h-5 w-5 text-sky-600" />
        </div>
      );
    }
    if (normalized === "xlsx") {
      return (
        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 border border-emerald-100 shrink-0">
          <FileSpreadsheet className="h-5 w-5 text-emerald-600" />
        </div>
      );
    }
    if (normalized === "docx") {
      return (
        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-50 border border-indigo-100 shrink-0">
          <FileText className="h-5 w-5 text-indigo-600" />
        </div>
      );
    }
    return (
      <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-rose-50 border border-rose-100 shrink-0">
        <FileText className="h-5 w-5 text-rose-600" />
      </div>
    );
  };

  const dropzonePathLabel = activeBucket
    ? `${activeBucket.name}/${currentFolder ? `${currentFolder.folder_path}/` : ""}`
    : "penyimpanan/";

  const totalSelectedCount = selectedFolderIds.length + selectedFileIds.length;
  const totalDashboardMatches =
    dashboardFilteredFolders.length + dashboardFilteredFiles.length;

  const isAllConsoleSelected =
    (visibleFolders.length > 0 || visibleFiles.length > 0) &&
    visibleFolders.every((f) => selectedFolderIds.includes(f.id)) &&
    visibleFiles.every((fl) => selectedFileIds.includes(fl.id));

  const isAllDashboardSelected =
    (dashboardFilteredFolders.length > 0 ||
      dashboardFilteredFiles.length > 0) &&
    dashboardFilteredFolders.every((f) => selectedFolderIds.includes(f.id)) &&
    dashboardFilteredFiles.every((fl) => selectedFileIds.includes(fl.id));

  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-gradient-to-br from-slate-100 via-emerald-50/30 to-slate-100 text-slate-800">
      {/* Toast Notification */}
      {toast && (
        <div
          className={`fixed bottom-5 right-5 z-50 flex items-center gap-2.5 rounded-2xl border px-4 py-3 text-sm font-medium shadow-xl backdrop-blur-md transition-all ${
            toast.type === "success"
              ? "border-emerald-200/80 bg-white/95 text-emerald-950"
              : "border-rose-200/80 bg-white/95 text-rose-950"
          }`}
        >
          {toast.type === "success" ? (
            <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
          ) : (
            <AlertCircle className="h-4 w-4 text-rose-600 shrink-0" />
          )}
          <span>{toast.text}</span>
          <button
            type="button"
            onClick={() => setToast(null)}
            className="ml-1 rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
            aria-label="Tutup notifikasi"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Sidebar Kiri */}
      <aside className="w-full lg:w-76 bg-white/90 backdrop-blur-md border-b lg:border-b-0 lg:border-r border-slate-200/80 flex flex-col justify-between shrink-0 shadow-xs">
        <div className="p-5">
          <div className="flex items-center gap-3 mb-5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-600 to-teal-700 text-white shadow-sm shadow-emerald-700/20">
              <Cloud className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-base font-bold tracking-tight text-slate-900">
                Penyimpanan Cloud
              </h1>
              <p className="text-xs text-slate-500">Dokumen Akademik Publik</p>
            </div>
          </div>

          {/* Navigasi Mode: Console & Dashboard */}
          <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-slate-100/90 p-1 mb-4 border border-slate-200/70">
            <button
              type="button"
              onClick={() => setActiveView("console")}
              className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-2.5 py-2 text-xs font-semibold transition cursor-pointer ${
                activeView === "console"
                  ? "bg-white text-emerald-800 shadow-2xs ring-1 ring-slate-200/70"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <FolderKanban className="h-3.5 w-3.5" />
              <span>Penyimpanan</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveView("dashboard")}
              className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-2.5 py-2 text-xs font-semibold transition cursor-pointer ${
                activeView === "dashboard"
                  ? "bg-white text-emerald-800 shadow-2xs ring-1 ring-slate-200/70"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <LayoutDashboard className="h-3.5 w-3.5" />
              <span>Dashboard</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => setIsCreateBucketOpen(true)}
            className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm shadow-emerald-600/25 hover:from-emerald-700 hover:to-teal-700 active:scale-[0.99] transition cursor-pointer"
          >
            <span>Buat penyimpanan</span>
          </button>

          <div className="mt-6">
            <p className="px-2.5 mb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Daftar Penyimpanan
            </p>
            <div className="space-y-1.5">
              {isLoading && buckets.length === 0 ? (
                <div className="flex items-center gap-2 px-3 py-2.5 text-xs text-slate-500">
                  <Loader2 className="h-4 w-4 animate-spin text-emerald-600" />
                  <span>Memuat penyimpanan...</span>
                </div>
              ) : buckets.length === 0 ? (
                <p className="px-3 py-2 text-xs text-slate-500">
                  Belum ada penyimpanan.
                </p>
              ) : (
                buckets.map((bucket) => {
                  const isActive =
                    activeView === "console" && bucket.id === selectedBucketId;
                  const itemCount = bucketItemCounts.get(bucket.id) ?? 0;

                  return (
                    <button
                      key={bucket.id}
                      type="button"
                      onClick={() => handleSelectBucket(bucket.id)}
                      className={`w-full flex items-center justify-between rounded-xl px-3.5 py-2.5 text-left text-sm transition cursor-pointer ${
                        isActive
                          ? "bg-emerald-50/90 text-emerald-950 font-semibold ring-1 ring-emerald-500/25 shadow-2xs"
                          : "text-slate-600 hover:bg-slate-100/80 hover:text-slate-900"
                      }`}
                    >
                      <span className="truncate pr-2">{bucket.name}</span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-xs tabular-nums ${
                          isActive
                            ? "bg-emerald-600/12 text-emerald-800 font-semibold"
                            : "bg-slate-100 text-slate-500"
                        }`}
                      >
                        {itemCount}
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </div>

        <div className="border-t border-slate-200/80 bg-slate-50/80 px-5 py-3.5">
          <div className="flex items-center gap-2 text-xs font-medium text-slate-600">
            <HardDrive className="h-4 w-4 text-emerald-600 shrink-0" />
            <span className="truncate">
              Total terpakai: {formatBytes(totalUsedBytes)} di {buckets.length}{" "}
              penyimpanan
            </span>
          </div>
        </div>
      </aside>

      {/* Panel Kanan */}
      <main className="flex-1 flex flex-col min-w-0">
        {activeView === "dashboard" ? (
          <>
            <header className="bg-white/85 backdrop-blur-md border-b border-slate-200/80 px-5 sm:px-7 py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold text-slate-900">
                  Dashboard Semua Folder &amp; Dokumen
                </h2>
                <p className="text-xs text-slate-500">
                  Cari atau pilih beberapa folder dan dokumen untuk dihapus sekaligus
                </p>
              </div>

              <button
                type="button"
                onClick={() => setActiveView("console")}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition cursor-pointer self-start sm:self-auto"
              >
                <FolderKanban className="h-4 w-4 text-emerald-600" />
                <span>Kembali ke Penyimpanan</span>
              </button>
            </header>

            <div className="p-5 sm:p-7 space-y-5 flex-1 max-w-7xl w-full mx-auto">
              {/* Kartu Statistik Ringkas */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
                <div className="rounded-2xl border border-slate-200/80 bg-white/95 p-4 shadow-2xs">
                  <p className="text-xs font-medium text-slate-500">
                    Total Penyimpanan
                  </p>
                  <p className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">
                    {buckets.length}
                  </p>
                </div>

                <div className="rounded-2xl border border-slate-200/80 bg-white/95 p-4 shadow-2xs">
                  <p className="text-xs font-medium text-slate-500">
                    Total Folder
                  </p>
                  <p className="text-2xl font-bold text-amber-600 mt-1 tabular-nums">
                    {folders.length}
                  </p>
                </div>

                <div className="rounded-2xl border border-slate-200/80 bg-white/95 p-4 shadow-2xs">
                  <p className="text-xs font-medium text-slate-500">
                    Total Dokumen
                  </p>
                  <p className="text-2xl font-bold text-emerald-700 mt-1 tabular-nums">
                    {files.length}
                  </p>
                </div>

                <div className="rounded-2xl border border-slate-200/80 bg-white/95 p-4 shadow-2xs">
                  <p className="text-xs font-medium text-slate-500">
                    Kapasitas Terpakai
                  </p>
                  <p className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">
                    {formatBytes(totalUsedBytes)}
                  </p>
                </div>
              </div>

              {/* Kotak Pencarian Global Folder & Dokumen + Filter */}
              <div className="rounded-2xl border border-slate-200/80 bg-white/95 p-4 sm:p-5 shadow-2xs space-y-3.5">
                <div className="relative">
                  <Search className="h-4 w-4 text-slate-400 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={dashboardSearchQuery}
                    onChange={(e) => setDashboardSearchQuery(e.target.value)}
                    placeholder="Cari nama folder, dokumen, atau penyimpanan di seluruh sistem..."
                    className="w-full rounded-xl border border-slate-200 bg-slate-50/70 pl-10 pr-9 py-2.5 text-sm text-slate-800 placeholder:text-slate-400 focus:bg-white focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/15 focus:outline-none transition"
                  />
                  {dashboardSearchQuery && (
                    <button
                      type="button"
                      onClick={() => setDashboardSearchQuery("")}
                      aria-label="Bersihkan kata kunci"
                      className="absolute right-3 top-1/2 -translate-y-1/2 rounded p-0.5 text-slate-400 hover:text-slate-700 cursor-pointer"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {(
                      [
                        { key: "all", label: "Semua Item" },
                        { key: "folder", label: "Folder" },
                        { key: "file", label: "Dokumen" },
                      ] as const
                    ).map((kind) => {
                      const active = dashboardKindFilter === kind.key;
                      return (
                        <button
                          key={kind.key}
                          type="button"
                          onClick={() => {
                            setDashboardKindFilter(kind.key);
                            if (kind.key === "folder") {
                              setDashboardExtFilter("all");
                            }
                          }}
                          className={`rounded-lg px-3 py-1 text-xs font-semibold transition cursor-pointer ${
                            active
                              ? "bg-emerald-600 text-white shadow-2xs"
                              : "bg-slate-100 text-slate-600 hover:bg-slate-200/80"
                          }`}
                        >
                          {kind.label}
                        </button>
                      );
                    })}

                    <span className="h-4 w-px bg-slate-200 mx-1 hidden sm:inline-block" />

                    {(
                      [
                        { key: "all", label: "Semua Format" },
                        { key: "pdf", label: "PDF" },
                        { key: "docx", label: "DOCX" },
                        { key: "xlsx", label: "XLSX" },
                        { key: "jpg", label: "JPG" },
                      ] as const
                    ).map((item) => {
                      const active = dashboardExtFilter === item.key;
                      return (
                        <button
                          key={item.key}
                          type="button"
                          onClick={() => {
                            setDashboardExtFilter(item.key);
                            if (
                              item.key !== "all" &&
                              dashboardKindFilter === "folder"
                            ) {
                              setDashboardKindFilter("all");
                            }
                          }}
                          className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition cursor-pointer ${
                            active
                              ? "bg-teal-700 text-white shadow-2xs"
                              : "bg-slate-100 text-slate-600 hover:bg-slate-200/80"
                          }`}
                        >
                          {item.label}
                        </button>
                      );
                    })}
                  </div>

                  <p className="text-xs text-slate-500 tabular-nums">
                    Hasil: <strong>{totalDashboardMatches}</strong> item (
                    {dashboardFilteredFolders.length} folder,{" "}
                    {dashboardFilteredFiles.length} dokumen)
                  </p>
                </div>
              </div>

              {/* Action Bar Hapus Massal di Dashboard */}
              {totalDashboardMatches > 0 && (
                <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-slate-200/80 bg-white/90 px-4 py-2.5 text-xs">
                  <button
                    type="button"
                    onClick={() =>
                      handleToggleSelectAllInView(
                        dashboardFilteredFolders,
                        dashboardFilteredFiles
                      )
                    }
                    className="inline-flex items-center gap-2 font-semibold text-slate-700 hover:text-emerald-700 cursor-pointer"
                  >
                    {isAllDashboardSelected ? (
                      <CheckSquare className="h-4 w-4 text-emerald-600" />
                    ) : (
                      <Square className="h-4 w-4 text-slate-400" />
                    )}
                    <span>
                      {isAllDashboardSelected
                        ? "Batalkan pilih semua"
                        : "Pilih semua di daftar"}
                    </span>
                  </button>

                  {totalSelectedCount > 0 && (
                    <div className="flex items-center gap-2">
                      <span className="font-medium text-rose-700 tabular-nums">
                        {totalSelectedCount} item dipilih
                      </span>
                      <button
                        type="button"
                        onClick={clearSelection}
                        className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 font-medium text-slate-600 hover:bg-slate-50 cursor-pointer"
                      >
                        Batal pilih
                      </button>
                      <button
                        type="button"
                        disabled={isDeletingSelected}
                        onClick={() =>
                          performBatchDelete(selectedFolderIds, selectedFileIds)
                        }
                        className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-3 py-1.5 font-semibold text-white hover:bg-rose-700 disabled:opacity-60 transition cursor-pointer"
                      >
                        {isDeletingSelected ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Trash2 className="h-3.5 w-3.5" />
                        )}
                        <span>Hapus terpilih ({totalSelectedCount})</span>
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* Daftar Hasil Folder & Dokumen Global */}
              {totalDashboardMatches === 0 ? (
                <div className="rounded-2xl border border-slate-200/80 bg-white/90 px-6 py-14 text-center shadow-2xs">
                  <p className="text-sm text-slate-500">
                    Tidak ada folder atau dokumen yang cocok dengan pencarian Anda.
                  </p>
                </div>
              ) : (
                <div className="rounded-2xl border border-slate-200/80 bg-white/95 shadow-2xs divide-y divide-slate-100 overflow-hidden">
                  {dashboardFilteredFolders.map((folder) => {
                    const parentBucketName =
                      bucketNameById.get(folder.bucket_id) || "Penyimpanan";
                    const isChecked = selectedFolderIds.includes(folder.id);

                    return (
                      <div
                        key={folder.id}
                        className={`flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 sm:px-5 py-3.5 transition ${
                          isChecked
                            ? "bg-rose-50/45"
                            : "hover:bg-slate-50/90"
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0 flex-1">
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={() => toggleFolderSelection(folder.id)}
                            aria-label={`Pilih folder ${folder.name}`}
                            className="h-4 w-4 rounded border-slate-300 text-rose-600 focus:ring-rose-500 cursor-pointer shrink-0"
                          />

                          <button
                            type="button"
                            onClick={() => handleJumpToFolderLocation(folder)}
                            className="flex items-center gap-3.5 min-w-0 flex-1 text-left cursor-pointer"
                          >
                            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-50 border border-amber-100 shrink-0">
                              <Folder className="h-5 w-5 text-amber-500 fill-amber-200/70" />
                            </div>
                            <div className="min-w-0">
                              <div className="flex items-center gap-2 min-w-0">
                                <p className="text-sm font-semibold text-slate-800 truncate">
                                  {folder.name}
                                </p>
                                <span className="rounded-md bg-amber-50 border border-amber-200/70 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-amber-700 shrink-0">
                                  FOLDER
                                </span>
                              </div>
                              <p className="text-xs text-slate-400 truncate mt-0.5">
                                Lokasi:{" "}
                                <span className="font-medium text-slate-600">
                                  {parentBucketName}/{folder.folder_path}
                                </span>
                              </p>
                            </div>
                          </button>
                        </div>

                        <div className="flex items-center gap-2 sm:ml-3 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleJumpToFolderLocation(folder)}
                            className="inline-flex items-center gap-1 rounded-xl border border-emerald-200/90 bg-emerald-50/70 px-2.5 py-1.5 text-xs font-medium text-emerald-800 hover:bg-emerald-100/80 transition cursor-pointer"
                          >
                            <ArrowUpRight className="h-3.5 w-3.5" />
                            <span>Buka folder</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => handleDeleteFolder(folder)}
                            title="Hapus folder"
                            className="rounded-xl p-2 text-slate-400 hover:bg-rose-50 hover:text-rose-600 transition cursor-pointer"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </div>
                    );
                  })}

                  {dashboardFilteredFiles.map((file) => {
                    const parentBucketName =
                      bucketNameById.get(file.bucket_id) || "Penyimpanan";
                    const fullPathLabel = file.folder_path
                      ? `${parentBucketName}/${file.folder_path}`
                      : parentBucketName;
                    const isChecked = selectedFileIds.includes(file.id);

                    return (
                      <div
                        key={file.id}
                        className={`flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 sm:px-5 py-3.5 transition ${
                          isChecked
                            ? "bg-rose-50/45"
                            : "hover:bg-slate-50/90"
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0 flex-1">
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={() => toggleFileSelection(file.id)}
                            aria-label={`Pilih file ${file.file_name}`}
                            className="h-4 w-4 rounded border-slate-300 text-rose-600 focus:ring-rose-500 cursor-pointer shrink-0"
                          />

                          <div className="flex items-center gap-3.5 min-w-0 flex-1">
                            {renderFileBadge(file.file_extension)}
                            <div className="min-w-0">
                              <div className="flex items-center gap-2 min-w-0">
                                <p className="text-sm font-semibold text-slate-800 truncate">
                                  {file.file_name}
                                </p>
                                <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-slate-600 shrink-0">
                                  {file.file_extension}
                                </span>
                              </div>
                              <p className="text-xs text-slate-400 truncate mt-0.5">
                                {formatBytes(Number(file.file_size))} • Lokasi:{" "}
                                <span className="font-medium text-slate-600">
                                  {fullPathLabel}
                                </span>
                              </p>
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 sm:ml-3 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleJumpToFileLocation(file)}
                            className="inline-flex items-center gap-1 rounded-xl border border-emerald-200/90 bg-emerald-50/70 px-2.5 py-1.5 text-xs font-medium text-emerald-800 hover:bg-emerald-100/80 transition cursor-pointer"
                          >
                            <ArrowUpRight className="h-3.5 w-3.5" />
                            <span>Buka folder</span>
                          </button>

                          <a
                            href={file.public_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            download={file.file_name}
                            className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 transition"
                          >
                            <ExternalLink className="h-3.5 w-3.5" />
                            <span>Unduh</span>
                          </a>

                          <button
                            type="button"
                            onClick={() => handleDeleteFile(file)}
                            title="Hapus file"
                            className="rounded-xl p-2 text-slate-400 hover:bg-rose-50 hover:text-rose-600 transition cursor-pointer"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </>
        ) : !activeBucket ? (
          <div className="flex-1 flex items-center justify-center p-8 text-center">
            <div className="rounded-2xl border border-slate-200/80 bg-white/90 px-8 py-10 shadow-xs max-w-sm">
              <p className="text-sm font-medium text-slate-600">
                Pilih atau buat penyimpanan terlebih dahulu.
              </p>
            </div>
          </div>
        ) : (
          <>
            <header className="bg-white/85 backdrop-blur-md border-b border-slate-200/80 px-5 sm:px-7 py-4 flex flex-col xl:flex-row xl:items-center xl:justify-between gap-3.5">
              <div className="flex items-center flex-wrap gap-1.5 text-lg font-bold text-slate-900 min-w-0">
                <button
                  type="button"
                  onClick={() => {
                    setCurrentFolderId(null);
                    clearSelection();
                  }}
                  className="rounded-lg px-2 py-1 text-emerald-700 hover:bg-emerald-50 transition cursor-pointer"
                >
                  {activeBucket.name}
                </button>

                {breadcrumbChain.map((folderItem) => (
                  <React.Fragment key={folderItem.id}>
                    <ChevronRight className="h-4 w-4 text-slate-400 shrink-0" />
                    <button
                      type="button"
                      onClick={() => {
                        setCurrentFolderId(folderItem.id);
                        clearSelection();
                      }}
                      className="rounded-lg px-2 py-1 text-slate-700 hover:bg-slate-100 hover:text-emerald-700 transition cursor-pointer"
                    >
                      {folderItem.name}
                    </button>
                  </React.Fragment>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <div className="relative flex-1 sm:flex-initial sm:w-60">
                  <Search className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Cari nama..."
                    className="w-full rounded-xl border border-slate-200 bg-slate-50/70 pl-9 pr-8 py-2 text-sm text-slate-800 placeholder:text-slate-400 focus:bg-white focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/15 focus:outline-none transition"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery("")}
                      aria-label="Hapus pencarian"
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-slate-400 hover:text-slate-700 cursor-pointer"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => setIsCreateFolderOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 hover:border-slate-300 transition cursor-pointer shadow-2xs"
                >
                  <FolderPlus className="h-4 w-4 text-slate-600" />
                  <span>Folder baru</span>
                </button>

                <button
                  type="button"
                  disabled={isUploading}
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 px-4 py-2 text-sm font-semibold text-white shadow-sm shadow-emerald-600/20 hover:from-emerald-700 hover:to-teal-700 disabled:opacity-60 transition cursor-pointer"
                >
                  {isUploading ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Upload className="h-4 w-4" />
                  )}
                  <span>{isUploading ? "Mengunggah..." : "Unggah file"}</span>
                </button>

                <input
                  ref={fileInputRef}
                  type="file"
                  multiple
                  accept=".pdf,.docx,.xlsx,.jpg,.jpeg,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,image/jpeg"
                  onChange={(e) => {
                    if (e.target.files) {
                      processFileUploads(e.target.files);
                    }
                  }}
                  className="hidden"
                />

                <button
                  type="button"
                  onClick={handleDeleteBucket}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200/90 bg-rose-50/80 px-3.5 py-2 text-sm font-medium text-rose-700 hover:bg-rose-100/90 transition cursor-pointer"
                >
                  <Trash2 className="h-4 w-4" />
                  <span>Hapus penyimpanan</span>
                </button>
              </div>
            </header>

            <div className="p-5 sm:p-7 space-y-5 flex-1 max-w-7xl w-full mx-auto">
              {/* Area Drag-and-Drop */}
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={(e) => {
                  e.preventDefault();
                  setIsDragging(false);
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  setIsDragging(false);
                  if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
                    processFileUploads(e.dataTransfer.files);
                  }
                }}
                onClick={() => fileInputRef.current?.click()}
                className={`rounded-2xl border-2 border-dashed px-5 py-7 text-center transition cursor-pointer ${
                  isDragging
                    ? "border-emerald-500 bg-emerald-50/90 shadow-inner"
                    : "border-slate-300/90 bg-white/75 hover:border-emerald-400 hover:bg-emerald-50/35"
                }`}
              >
                <p className="text-sm text-slate-600">
                  Seret file ke sini untuk mengunggah ke{" "}
                  <strong className="font-semibold text-slate-900">
                    {dropzonePathLabel}
                  </strong>
                </p>
              </div>

              {/* Indikator Pencarian Menyeluruh dalam Penyimpanan Aktif */}
              {isConsoleSearching && (
                <div className="flex items-center justify-between gap-3 rounded-xl border border-emerald-200/80 bg-emerald-50/70 px-4 py-2.5 text-xs text-emerald-950">
                  <span>
                    Menampilkan hasil pencarian menyeluruh untuk{" "}
                    <strong>&ldquo;{searchQuery.trim()}&rdquo;</strong> di{" "}
                    <strong>{activeBucket.name}</strong> (semua folder &amp;
                    sub-folder): <strong>{visibleFolders.length}</strong> folder,{" "}
                    <strong>{visibleFiles.length}</strong> file.
                  </span>
                  <button
                    type="button"
                    onClick={() => setSearchQuery("")}
                    className="font-semibold text-emerald-700 hover:underline shrink-0 cursor-pointer"
                  >
                    Reset cari
                  </button>
                </div>
              )}

              {/* Action Bar Hapus Massal di Console Penyimpanan */}
              {(visibleFolders.length > 0 || visibleFiles.length > 0) && (
                <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-slate-200/80 bg-white/90 px-4 py-2.5 text-xs">
                  <button
                    type="button"
                    onClick={() =>
                      handleToggleSelectAllInView(visibleFolders, visibleFiles)
                    }
                    className="inline-flex items-center gap-2 font-semibold text-slate-700 hover:text-emerald-700 cursor-pointer"
                  >
                    {isAllConsoleSelected ? (
                      <CheckSquare className="h-4 w-4 text-emerald-600" />
                    ) : (
                      <Square className="h-4 w-4 text-slate-400" />
                    )}
                    <span>
                      {isAllConsoleSelected
                        ? "Batalkan pilih semua"
                        : "Pilih beberapa / semua item"}
                    </span>
                  </button>

                  {totalSelectedCount > 0 && (
                    <div className="flex items-center gap-2">
                      <span className="font-medium text-rose-700 tabular-nums">
                        {totalSelectedCount} item dipilih
                      </span>
                      <button
                        type="button"
                        onClick={clearSelection}
                        className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 font-medium text-slate-600 hover:bg-slate-50 cursor-pointer"
                      >
                        Batal pilih
                      </button>
                      <button
                        type="button"
                        disabled={isDeletingSelected}
                        onClick={() =>
                          performBatchDelete(selectedFolderIds, selectedFileIds)
                        }
                        className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-3 py-1.5 font-semibold text-white hover:bg-rose-700 disabled:opacity-60 transition cursor-pointer"
                      >
                        {isDeletingSelected ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Trash2 className="h-3.5 w-3.5" />
                        )}
                        <span>Hapus terpilih ({totalSelectedCount})</span>
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* Daftar Folder & File */}
              {visibleFolders.length === 0 && visibleFiles.length === 0 ? (
                <div className="rounded-2xl border border-slate-200/80 bg-white/90 px-6 py-14 text-center shadow-2xs">
                  <p className="text-sm text-slate-500">
                    {isConsoleSearching
                      ? `Tidak ada hasil untuk "${searchQuery.trim()}" di ${activeBucket.name}.`
                      : "Folder ini kosong. Unggah file atau buat folder baru."}
                  </p>
                </div>
              ) : (
                <div className="rounded-2xl border border-slate-200/80 bg-white/95 shadow-2xs divide-y divide-slate-100 overflow-hidden">
                  {visibleFolders.map((folder) => {
                    const isChecked = selectedFolderIds.includes(folder.id);

                    return (
                      <div
                        key={folder.id}
                        className={`flex items-center justify-between px-4 sm:px-5 py-3.5 transition ${
                          isChecked
                            ? "bg-rose-50/45"
                            : "hover:bg-slate-50/90"
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0 flex-1">
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={() => toggleFolderSelection(folder.id)}
                            aria-label={`Pilih folder ${folder.name}`}
                            className="h-4 w-4 rounded border-slate-300 text-rose-600 focus:ring-rose-500 cursor-pointer shrink-0"
                          />

                          <button
                            type="button"
                            onClick={() => {
                              setCurrentFolderId(folder.id);
                              setSearchQuery("");
                              clearSelection();
                            }}
                            className="flex items-center gap-3.5 min-w-0 flex-1 text-left cursor-pointer"
                          >
                            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-50 border border-amber-100 shrink-0">
                              <Folder className="h-5 w-5 text-amber-500 fill-amber-200/70" />
                            </div>
                            <div className="min-w-0">
                              <p className="text-sm font-semibold text-slate-800 truncate">
                                {folder.name}
                              </p>
                              <p className="text-xs text-slate-400 truncate mt-0.5">
                                Folder • {activeBucket.name}/{folder.folder_path}
                              </p>
                            </div>
                          </button>
                        </div>

                        <button
                          type="button"
                          onClick={() => handleDeleteFolder(folder)}
                          title="Hapus folder"
                          className="ml-3 rounded-xl p-2 text-slate-400 hover:bg-rose-50 hover:text-rose-600 transition cursor-pointer"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    );
                  })}

                  {visibleFiles.map((file) => {
                    const isChecked = selectedFileIds.includes(file.id);

                    return (
                      <div
                        key={file.id}
                        className={`flex items-center justify-between px-4 sm:px-5 py-3.5 transition ${
                          isChecked
                            ? "bg-rose-50/45"
                            : "hover:bg-slate-50/90"
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0 flex-1">
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={() => toggleFileSelection(file.id)}
                            aria-label={`Pilih file ${file.file_name}`}
                            className="h-4 w-4 rounded border-slate-300 text-rose-600 focus:ring-rose-500 cursor-pointer shrink-0"
                          />

                          <div className="flex items-center gap-3.5 min-w-0 flex-1">
                            {renderFileBadge(file.file_extension)}
                            <div className="min-w-0">
                              <div className="flex items-center gap-2 min-w-0">
                                <p className="text-sm font-semibold text-slate-800 truncate">
                                  {file.file_name}
                                </p>
                                <span className="hidden sm:inline-block rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-slate-600 shrink-0">
                                  {file.file_extension}
                                </span>
                              </div>
                              <p className="text-xs text-slate-400 truncate mt-0.5">
                                {formatBytes(Number(file.file_size))}
                                {file.folder_path
                                  ? ` • ${activeBucket.name}/${file.folder_path}`
                                  : ` • ${activeBucket.name}`}
                              </p>
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 ml-3 shrink-0">
                          <a
                            href={file.public_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            download={file.file_name}
                            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-emerald-50 hover:border-emerald-200 hover:text-emerald-800 transition"
                          >
                            <ExternalLink className="h-3.5 w-3.5" />
                            <span>Buka / Unduh</span>
                          </a>

                          <button
                            type="button"
                            onClick={() => handleDeleteFile(file)}
                            title="Hapus file"
                            className="rounded-xl p-2 text-slate-400 hover:bg-rose-50 hover:text-rose-600 transition cursor-pointer"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </>
        )}
      </main>

      {/* Modal Buat Penyimpanan */}
      {isCreateBucketOpen && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-900/45 backdrop-blur-xs p-4">
          <div className="w-full max-w-md rounded-2xl border border-slate-200/80 bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-base font-bold text-slate-900">
                Buat Penyimpanan Baru
              </h2>
              <button
                type="button"
                onClick={() => setIsCreateBucketOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleCreateBucket} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Nama Penyimpanan
                </label>
                <input
                  type="text"
                  required
                  value={newBucketName}
                  onChange={(e) => setNewBucketName(e.target.value)}
                  placeholder="contoh: Penelitian"
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/15 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Keterangan
                </label>
                <input
                  type="text"
                  value={newBucketDesc}
                  onChange={(e) => setNewBucketDesc(e.target.value)}
                  placeholder="contoh: Penyimpanan dokumen penelitian"
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/15 focus:outline-none"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsCreateBucketOpen(false)}
                  className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isCreatingBucket}
                  className="rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 px-4 py-2 text-sm font-semibold text-white hover:from-emerald-700 hover:to-teal-700 disabled:opacity-60 cursor-pointer"
                >
                  {isCreatingBucket ? "Menyimpan..." : "Simpan penyimpanan"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Folder Baru */}
      {isCreateFolderOpen && activeBucket && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-900/45 backdrop-blur-xs p-4">
          <div className="w-full max-w-md rounded-2xl border border-slate-200/80 bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-base font-bold text-slate-900">
                Folder Baru di {activeBucket.name}
              </h2>
              <button
                type="button"
                onClick={() => setIsCreateFolderOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleCreateFolder} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Nama Folder
                </label>
                <input
                  type="text"
                  required
                  value={newFolderName}
                  onChange={(e) => setNewFolderName(e.target.value)}
                  placeholder="contoh: Data_Mahasiswa"
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/15 focus:outline-none"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsCreateFolderOpen(false)}
                  className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isCreatingFolder}
                  className="rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 px-4 py-2 text-sm font-semibold text-white hover:from-emerald-700 hover:to-teal-700 disabled:opacity-60 cursor-pointer"
                >
                  {isCreatingFolder ? "Membuat..." : "Buat folder"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
