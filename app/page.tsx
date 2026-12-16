"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ChevronRight,
  Database,
  Download,
  ExternalLink,
  File,
  FileImage,
  FileSpreadsheet,
  FileText,
  Folder,
  FolderPlus,
  HardDrive,
  Loader2,
  Plus,
  Search,
  Sparkles,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import {
  ACADEMIC_STORAGE_BUCKET,
  ALLOWED_EXTENSIONS,
  StorageBucketRecord,
  StorageFileRecord,
  StorageFolderRecord,
  formatBytes,
  getFileExtension,
  isAllowedDocumentFile,
  sanitizeSegment,
  supabase,
} from "@/lib/supabase";

interface BucketWithStats extends StorageBucketRecord {
  file_count: number;
  total_size: number;
}

interface SearchFileItem extends StorageFileRecord {
  storage_buckets?: { name: string } | null;
}

const DEFAULT_BUCKETS = [
  {
    name: "bucket-akademik",
    description: "Penyimpanan data mahasiswa",
    folders: ["Data_Mahasiswa", "Data_Nilai", "Kartu_Rencana_Studi", "Transkrip_Nilai"],
  },
  {
    name: "bucket-dosen",
    description: "Penyimpanan data dosen",
    folders: ["Data_Dosen", "RPS", "Materi_Pengajaran"],
  },
  {
    name: "bucket-materi",
    description: "Penyimpanan materi perkuliahan",
    folders: ["Modul_Kuliah", "Slide_Presentasi", "Tugas_Praktikum"],
  },
  {
    name: "bucket-administrasi",
    description: "Dokumen administrasi",
    folders: ["Surat_Keputusan", "Jadwal_Ujian", "Daftar_Hadir"],
  },
  {
    name: "bucket-arsip",
    description: "Penyimpanan arsip akademik",
    folders: ["Arsip_Skripsi", "Arsip_Kurikulum", "Laporan_Akreditasi"],
  },
];

function getFileIcon(ext: string) {
  const e = ext.toLowerCase();
  if (e === "pdf") return <FileText className="h-5 w-5 text-red-500 shrink-0" />;
  if (e === "doc" || e === "docx") return <FileText className="h-5 w-5 text-blue-600 shrink-0" />;
  if (e === "xls" || e === "xlsx") return <FileSpreadsheet className="h-5 w-5 text-emerald-600 shrink-0" />;
  if (e === "jpg" || e === "jpeg" || e === "png") return <FileImage className="h-5 w-5 text-purple-600 shrink-0" />;
  return <File className="h-5 w-5 text-slate-500 shrink-0" />;
}

export default function HomePage() {
  const [buckets, setBuckets] = useState<BucketWithStats[]>([]);
  const [activeBucket, setActiveBucket] = useState<BucketWithStats | null>(null);
  const [breadcrumbs, setBreadcrumbs] = useState<{ id: string | null; name: string; path: string }[]>([
    { id: null, name: "root", path: "" },
  ]);
  const [folders, setFolders] = useState<StorageFolderRecord[]>([]);
  const [files, setFiles] = useState<SearchFileItem[]>([]);

  const [searchQuery, setSearchQuery] = useState("");
  const [searchAll, setSearchAll] = useState(false);

  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const [isDragging, setIsDragging] = useState(false);

  const [showBucketModal, setShowBucketModal] = useState(false);
  const [newBucketName, setNewBucketName] = useState("");
  const [newBucketDesc, setNewBucketDesc] = useState("");

  const [showFolderModal, setShowFolderModal] = useState(false);
  const [newFolderName, setNewFolderName] = useState("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const currentCrumb = breadcrumbs[breadcrumbs.length - 1];

  const loadBuckets = useCallback(async (preferId?: string) => {
    const { data: bucketRows, error } = await supabase
      .from("storage_buckets")
      .select("*")
      .order("created_at", { ascending: true });

    if (error) {
      setErrorMsg(error.message);
      return;
    }

    const { data: fileRows } = await supabase
      .from("storage_files")
      .select("bucket_id, file_size");

    const stats = new Map<string, { count: number; size: number }>();
    for (const f of fileRows ?? []) {
      const cur = stats.get(f.bucket_id) ?? { count: 0, size: 0 };
      cur.count += 1;
      cur.size += Number(f.file_size || 0);
      stats.set(f.bucket_id, cur);
    }

    const enriched: BucketWithStats[] = (bucketRows ?? []).map((b) => ({
      ...b,
      file_count: stats.get(b.id)?.count ?? 0,
      total_size: stats.get(b.id)?.size ?? 0,
    }));

    setBuckets(enriched);
    setActiveBucket((prev) => {
      if (preferId) return enriched.find((b) => b.id === preferId) ?? enriched[0] ?? null;
      if (prev) return enriched.find((b) => b.id === prev.id) ?? enriched[0] ?? null;
      return enriched[0] ?? null;
    });
  }, []);

  const loadContent = useCallback(async () => {
    const q = searchQuery.trim();
    if (!activeBucket && !q) {
      setFolders([]);
      setFiles([]);
      return;
    }

    setLoading(true);
    try {
      if (q) {
        let query = supabase
          .from("storage_files")
          .select("*, storage_buckets(name)")
          .ilike("file_name", `%${q}%`)
          .order("uploaded_at", { ascending: false });

        if (!searchAll && activeBucket) {
          query = query.eq("bucket_id", activeBucket.id);
        }

        const { data, error } = await query;
        if (error) throw error;
        setFolders([]);
        setFiles((data as SearchFileItem[]) ?? []);
        return;
      }

      if (!activeBucket) return;

      let folderQuery = supabase
        .from("storage_folders")
        .select("*")
        .eq("bucket_id", activeBucket.id)
        .order("name", { ascending: true });

      folderQuery = currentCrumb.id
        ? folderQuery.eq("parent_folder_id", currentCrumb.id)
        : folderQuery.is("parent_folder_id", null);

      let fileQuery = supabase
        .from("storage_files")
        .select("*")
        .eq("bucket_id", activeBucket.id)
        .order("uploaded_at", { ascending: false });

      fileQuery = currentCrumb.id
        ? fileQuery.eq("folder_id", currentCrumb.id)
        : fileQuery.is("folder_id", null);

      const [folderRes, fileRes] = await Promise.all([folderQuery, fileQuery]);
      if (folderRes.error) throw folderRes.error;
      if (fileRes.error) throw fileRes.error;

      setFolders(folderRes.data ?? []);
      setFiles(fileRes.data ?? []);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Gagal memuat data");
    } finally {
      setLoading(false);
    }
  }, [activeBucket, currentCrumb.id, searchQuery, searchAll]);

  useEffect(() => {
    loadBuckets();
  }, [loadBuckets]);

  useEffect(() => {
    const t = setTimeout(loadContent, 200);
    return () => clearTimeout(t);
  }, [loadContent]);

  const seedDefaults = async () => {
    setSeeding(true);
    setErrorMsg(null);
    try {
      for (const item of DEFAULT_BUCKETS) {
        let { data: bucket } = await supabase
          .from("storage_buckets")
          .select("id")
          .eq("name", item.name)
          .maybeSingle();

        if (!bucket) {
          const { data: created, error } = await supabase
            .from("storage_buckets")
            .insert({ name: item.name, description: item.description })
            .select("id")
            .single();
          if (error) throw error;
          bucket = created;
        }

        for (const folderName of item.folders) {
          const { data: existing } = await supabase
            .from("storage_folders")
            .select("id")
            .eq("bucket_id", bucket.id)
            .is("parent_folder_id", null)
            .eq("name", folderName)
            .maybeSingle();

          if (!existing) {
            await supabase.from("storage_folders").insert({
              bucket_id: bucket.id,
              parent_folder_id: null,
              name: folderName,
              folder_path: folderName,
            });
          }
        }
      }
      await loadBuckets();
      await loadContent();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Gagal membuat bucket default");
    } finally {
      setSeeding(false);
    }
  };

  const createBucket = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = newBucketName
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9-_]/g, "-");
    if (!cleanName) return;

    setErrorMsg(null);
    const { data, error } = await supabase
      .from("storage_buckets")
      .insert({ name: cleanName, description: newBucketDesc.trim() })
      .select()
      .single();

    if (error) {
      setErrorMsg(error.message);
      return;
    }

    setNewBucketName("");
    setNewBucketDesc("");
    setShowBucketModal(false);
    setBreadcrumbs([{ id: null, name: "root", path: "" }]);
    await loadBuckets(data.id);
  };

  const deleteBucket = async () => {
    if (!activeBucket || !confirm(`Hapus bucket "${activeBucket.name}" beserta seluruh isinya?`)) return;
    setErrorMsg(null);

    const { data: bucketFiles } = await supabase
      .from("storage_files")
      .select("storage_path")
      .eq("bucket_id", activeBucket.id);

    if (bucketFiles?.length) {
      await supabase.storage
        .from(ACADEMIC_STORAGE_BUCKET)
        .remove(bucketFiles.map((f) => f.storage_path));
    }

    const { error } = await supabase
      .from("storage_buckets")
      .delete()
      .eq("id", activeBucket.id);

    if (error) {
      setErrorMsg(error.message);
      return;
    }

    setActiveBucket(null);
    setBreadcrumbs([{ id: null, name: "root", path: "" }]);
    await loadBuckets();
  };

  const createFolder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeBucket) return;
    const cleanName = sanitizeSegment(newFolderName);
    if (!cleanName) return;

    const folderPath = currentCrumb.path ? `${currentCrumb.path}/${cleanName}` : cleanName;
    const { error } = await supabase.from("storage_folders").insert({
      bucket_id: activeBucket.id,
      parent_folder_id: currentCrumb.id,
      name: cleanName,
      folder_path: folderPath,
    });

    if (error) {
      setErrorMsg(error.message);
      return;
    }

    setNewFolderName("");
    setShowFolderModal(false);
    await loadContent();
  };

  const deleteFolder = async (folderId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!confirm("Hapus folder ini beserta file di dalamnya?")) return;

    const { data: folderFiles } = await supabase
      .from("storage_files")
      .select("storage_path")
      .eq("folder_id", folderId);

    if (folderFiles?.length) {
      await supabase.storage
        .from(ACADEMIC_STORAGE_BUCKET)
        .remove(folderFiles.map((f) => f.storage_path));
    }

    const { error } = await supabase.from("storage_folders").delete().eq("id", folderId);
    if (error) setErrorMsg(error.message);
    await loadBuckets(activeBucket?.id);
    await loadContent();
  };

  const uploadFiles = async (fileList: FileList | File[]) => {
    if (!activeBucket || fileList.length === 0) return;
    setUploading(true);
    setErrorMsg(null);

    try {
      for (const file of Array.from(fileList)) {
        if (!isAllowedDocumentFile(file)) {
          throw new Error(
            `Format "${file.name}" tidak didukung. Gunakan: ${ALLOWED_EXTENSIONS.join(", ").toUpperCase()}`
          );
        }

        const ext = getFileExtension(file.name);
        const safeBase = sanitizeSegment(file.name.replace(/\.[^/.]+$/, "")) || "file";
        const storagePath = `${activeBucket.name}/${currentCrumb.path || "root"}/${Date.now()}-${safeBase}.${ext}`;

        const { error: uploadErr } = await supabase.storage
          .from(ACADEMIC_STORAGE_BUCKET)
          .upload(storagePath, file, {
            contentType: file.type || "application/octet-stream",
            upsert: false,
          });

        if (uploadErr) throw uploadErr;

        const { data: urlData } = supabase.storage
          .from(ACADEMIC_STORAGE_BUCKET)
          .getPublicUrl(storagePath);

        const { error: dbErr } = await supabase.from("storage_files").insert({
          bucket_id: activeBucket.id,
          folder_id: currentCrumb.id,
          folder_path: currentCrumb.path || "root",
          file_name: file.name,
          storage_path: storagePath,
          public_url: urlData.publicUrl,
          mime_type: file.type || "application/octet-stream",
          file_extension: ext,
          file_size: file.size,
        });

        if (dbErr) throw dbErr;
      }

      await loadBuckets(activeBucket.id);
      await loadContent();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Gagal mengunggah file");
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const deleteFile = async (file: StorageFileRecord) => {
    if (!confirm(`Hapus file "${file.file_name}"?`)) return;
    await supabase.storage.from(ACADEMIC_STORAGE_BUCKET).remove([file.storage_path]);
    const { error } = await supabase.from("storage_files").delete().eq("id", file.id);
    if (error) setErrorMsg(error.message);
    await loadBuckets(activeBucket?.id);
    await loadContent();
  };

  const totalBytes = buckets.reduce((acc, b) => acc + Number(b.total_size || 0), 0);
  const pathText = [activeBucket?.name, currentCrumb.path].filter(Boolean).join("/");

  return (
    <div className="min-h-screen bg-slate-50 text-slate-800 flex flex-col md:flex-row">
      {/* Sidebar Kiri */}
      <aside className="w-full md:w-72 bg-white border-r border-slate-200 flex flex-col justify-between p-4 shrink-0">
        <div>
          <div className="flex items-center gap-2 mb-4">
            <HardDrive className="h-5 w-5 text-emerald-600" />
            <h1 className="text-lg font-bold">Bucket Storage</h1>
          </div>

          <button
            onClick={() => setShowBucketModal(true)}
            className="w-full bg-emerald-600 hover:bg-emerald-700 text-white py-2.5 px-4 rounded-lg flex items-center justify-center gap-2 text-sm font-medium"
          >
            <Plus className="h-4 w-4" /> Buat bucket
          </button>

          <ul className="mt-5 space-y-1">
            {buckets.map((b) => (
              <li key={b.id}>
                <button
                  onClick={() => {
                    setActiveBucket(b);
                    setBreadcrumbs([{ id: null, name: "root", path: "" }]);
                    setSearchQuery("");
                  }}
                  className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-sm ${
                    activeBucket?.id === b.id
                      ? "bg-sky-100 text-sky-900 font-semibold"
                      : "hover:bg-slate-100"
                  }`}
                >
                  <span className="flex items-center gap-2 truncate">
                    <Database className="h-4 w-4 shrink-0 text-sky-600" />
                    <span className="truncate">{b.name}</span>
                  </span>
                  <span className="text-xs text-slate-500">{b.file_count}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>

        <div className="pt-4 border-t border-slate-200 text-xs text-slate-500">
          Total terpakai: <strong>{formatBytes(totalBytes)}</strong> di {buckets.length} bucket
        </div>
      </aside>

      {/* Panel Utama */}
      <main className="flex-1 flex flex-col min-w-0">
        <header className="bg-white border-b border-slate-200 px-6 py-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1.5 flex-wrap">
            {activeBucket && (
              <>
                <button
                  onClick={() => setBreadcrumbs([{ id: null, name: "root", path: "" }])}
                  className="font-bold text-sky-600 hover:underline"
                >
                  {activeBucket.name}
                </button>
                {breadcrumbs.slice(1).map((c, idx) => (
                  <React.Fragment key={c.id ?? idx}>
                    <ChevronRight className="h-4 w-4 text-slate-400" />
                    <button
                      onClick={() => setBreadcrumbs((p) => p.slice(0, idx + 2))}
                      className="text-sm font-medium hover:underline"
                    >
                      {c.name}
                    </button>
                  </React.Fragment>
                ))}
              </>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari nama..."
                className="pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg w-48"
              />
            </div>
            {searchQuery && (
              <label className="text-xs flex items-center gap-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={searchAll}
                  onChange={(e) => setSearchAll(e.target.checked)}
                />
                Semua bucket
              </label>
            )}
            <button
              onClick={() => setShowFolderModal(true)}
              disabled={!activeBucket}
              className="px-3 py-2 text-sm border border-slate-300 rounded-lg flex items-center gap-1.5 bg-white hover:bg-slate-50 disabled:opacity-50"
            >
              <FolderPlus className="h-4 w-4 text-amber-500" /> Folder baru
            </button>
            <button
              onClick={() => fileInputRef.current?.click()}
              disabled={!activeBucket || uploading}
              className="px-3 py-2 text-sm bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg flex items-center gap-1.5 disabled:opacity-50"
            >
              <Upload className="h-4 w-4" /> {uploading ? "Mengunggah..." : "Unggah file"}
            </button>
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept=".pdf,.docx,.xlsx,.jpg,.jpeg"
              className="hidden"
              onChange={(e) => e.target.files && uploadFiles(e.target.files)}
            />
            <button
              onClick={deleteBucket}
              disabled={!activeBucket}
              className="px-3 py-2 text-sm bg-red-50 text-red-600 border border-red-200 rounded-lg flex items-center gap-1.5 disabled:opacity-50"
            >
              <Trash2 className="h-4 w-4" /> Hapus bucket
            </button>
          </div>
        </header>

        {errorMsg && (
          <div className="mx-6 mt-4 p-3 bg-red-50 border border-red-200 text-red-700 rounded-lg text-sm flex justify-between">
            <span>{errorMsg}</span>
            <button onClick={() => setErrorMsg(null)}><X className="h-4 w-4" /></button>
          </div>
        )}

        <div className="p-6 flex-1 flex flex-col gap-4">
          {activeBucket && !searchQuery && (
            <div
              onDragOver={(e) => { e.preventDefault(); setIsDragging(true); }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setIsDragging(false);
                if (e.dataTransfer.files.length) uploadFiles(e.dataTransfer.files);
              }}
              onClick={() => fileInputRef.current?.click()}
              className={`border-2 border-dashed rounded-xl py-8 text-center cursor-pointer text-sm ${
                isDragging ? "border-emerald-500 bg-emerald-50" : "border-slate-300 bg-white"
              }`}
            >
              Seret file ke sini untuk mengunggah ke <strong>{pathText}/</strong>
              <p className="text-xs text-slate-400 mt-1">Format: PDF, DOCX, XLSX, JPG, JPEG</p>
            </div>
          )}

          <div className="bg-white border border-slate-200 rounded-xl flex-1 divide-y divide-slate-100">
            {loading ? (
              <div className="p-12 flex justify-center text-slate-400">
                <Loader2 className="h-5 w-5 animate-spin" />
              </div>
            ) : folders.length === 0 && files.length === 0 ? (
              <div className="p-16 text-center text-sm text-slate-400">
                Folder ini kosong. Unggah file atau buat folder baru.
              </div>
            ) : (
              <>
                {folders.map((folder) => (
                  <div
                    key={folder.id}
                    onClick={() => {
                      setBreadcrumbs((p) => [
                        ...p,
                        { id: folder.id, name: folder.name, path: folder.folder_path },
                      ]);
                      setSearchQuery("");
                    }}
                    className="px-4 py-3 flex items-center justify-between hover:bg-slate-50 cursor-pointer"
                  >
                    <div className="flex items-center gap-3">
                      <Folder className="h-5 w-5 text-amber-500" />
                      <span className="text-sm font-medium">{folder.name}</span>
                    </div>
                    <button
                      onClick={(e) => deleteFolder(folder.id, e)}
                      className="text-slate-400 hover:text-red-600 p-1"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                ))}
                {files.map((file) => (
                  <div key={file.id} className="px-4 py-3 flex items-center justify-between hover:bg-slate-50">
                    <div className="flex items-center gap-3 min-w-0">
                      {getFileIcon(file.file_extension)}
                      <div className="min-w-0">
                        <p className="text-sm font-medium truncate">{file.file_name}</p>
                        <p className="text-xs text-slate-400">
                          {formatBytes(file.file_size)}
                          {file.storage_buckets?.name
                            ? ` • ${file.storage_buckets.name}/${file.folder_path}`
                            : ""}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <a href={file.public_url} target="_blank" rel="noreferrer" className="p-1.5 text-sky-600">
                        <ExternalLink className="h-4 w-4" />
                      </a>
                      <a href={file.public_url} download={file.file_name} className="p-1.5 text-emerald-600">
                        <Download className="h-4 w-4" />
                      </a>
                      <button
                        onClick={() => deleteFile(file)}
                        className="p-1.5 text-slate-400 hover:text-red-600"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </>
            )}
          </div>
        </div>
      </main>

      {showBucketModal && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center p-4">
          <form onSubmit={createBucket} className="bg-white rounded-xl p-6 w-full max-w-sm space-y-3">
            <h2 className="font-bold">Buat Bucket Baru</h2>
            <input
              required
              autoFocus
              value={newBucketName}
              onChange={(e) => setNewBucketName(e.target.value)}
              placeholder="contoh: bucket-akademik"
              className="w-full px-3 py-2 border rounded-lg text-sm"
            />
            <input
              value={newBucketDesc}
              onChange={(e) => setNewBucketDesc(e.target.value)}
              placeholder="Deskripsi (opsional)"
              className="w-full px-3 py-2 border rounded-lg text-sm"
            />
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowBucketModal(false)} className="px-3 py-1.5 text-sm">Batal</button>
              <button type="submit" className="px-4 py-1.5 text-sm bg-emerald-600 text-white rounded-lg">Simpan</button>
            </div>
          </form>
        </div>
      )}

      {showFolderModal && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center p-4">
          <form onSubmit={createFolder} className="bg-white rounded-xl p-6 w-full max-w-sm space-y-3">
            <h2 className="font-bold">Buat Folder Baru</h2>
            <input
              required
              autoFocus
              value={newFolderName}
              onChange={(e) => setNewFolderName(e.target.value)}
              placeholder="contoh: Data_Mahasiswa"
              className="w-full px-3 py-2 border rounded-lg text-sm"
            />
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowFolderModal(false)} className="px-3 py-1.5 text-sm">Batal</button>
              <button type="submit" className="px-4 py-1.5 text-sm bg-sky-600 text-white rounded-lg">Buat</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}