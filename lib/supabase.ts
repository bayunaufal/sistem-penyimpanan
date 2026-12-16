import { createClient } from "@supabase/supabase-js";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

if (!supabaseUrl || !supabaseAnonKey) {
  throw new Error(
    "Missing NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_ANON_KEY in .env.local"
  );
}

export const ACADEMIC_STORAGE_BUCKET =
  process.env.NEXT_PUBLIC_STORAGE_BUCKET || "academic-bucket-storage";

export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  auth: {
    persistSession: false,
    autoRefreshToken: false,
  },
});

export interface StorageBucketRecord {
  id: string;
  name: string;
  description: string;
  created_at: string;
}

export interface StorageFolderRecord {
  id: string;
  bucket_id: string;
  parent_folder_id: string | null;
  name: string;
  folder_path: string;
  created_at: string;
}

export interface StorageFileRecord {
  id: string;
  bucket_id: string;
  folder_id: string | null;
  folder_path: string;
  file_name: string;
  storage_path: string;
  public_url: string;
  mime_type: string;
  file_extension: string;
  file_size: number;
  uploaded_at: string;
}

export const ALLOWED_EXTENSIONS = ["pdf", "docx", "xlsx", "jpg", "jpeg"] as const;

export function getFileExtension(fileName: string): string {
  const parts = fileName.split(".");
  if (parts.length < 2) {
    return "";
  }
  return parts[parts.length - 1].toLowerCase();
}

export function isAllowedDocumentFile(file: File): boolean {
  const extension = getFileExtension(file.name);
  return (ALLOWED_EXTENSIONS as readonly string[]).includes(extension);
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) {
    return "0 B";
  }
  const units = ["B", "KB", "MB", "GB", "TB"];
  const exponent = Math.min(
    Math.floor(Math.log(bytes) / Math.log(1024)),
    units.length - 1
  );
  const value = bytes / Math.pow(1024, exponent);
  const formatted = exponent === 0 ? Math.round(value).toString() : value.toFixed(1);
  return `${formatted} ${units[exponent]}`;
}

export function sanitizeSegment(input: string): string {
  return input
    .trim()
    .replace(/\s+/g, "_")
    .replace(/[^a-zA-Z0-9_-]/g, "");
}