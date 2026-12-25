"use client";

import { useRef, useState } from "react";
import {
  Paperclip,
  Upload,
  FileText,
  Trash2,
  ExternalLink,
  Loader2,
  Check,
  AlertCircle,
  Sparkles,
} from "lucide-react";

export interface TopicAttachmentItem {
  id: string;
  fileName: string;
  mimeType: string;
  size: number;
  url: string;
  hasExtractedText: boolean;
  createdAt: string;
}

interface TopicAttachmentsPanelProps {
  topicId: string;
  attachments: TopicAttachmentItem[];
  selectedIds: string[];
  onToggleSelect: (id: string) => void;
  onAdded: (attachment: TopicAttachmentItem) => void;
  onRemoved: (id: string) => void;
}

function formatSize(bytes: number) {
  if (bytes === 0) return "0 B";
  const k = 1024;
  const sizes = ["B", "KB", "MB"];
  const i = Math.min(
    sizes.length - 1,
    Math.floor(Math.log(bytes) / Math.log(k))
  );
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(1))} ${sizes[i]}`;
}

export default function TopicAttachmentsPanel({
  topicId,
  attachments,
  selectedIds,
  onToggleSelect,
  onAdded,
  onRemoved,
}: TopicAttachmentsPanelProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    setUploading(true);
    setError(null);

    try {
      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        const formData = new FormData();
        formData.append("file", file);
        formData.append("topicId", topicId);
        formData.append("inLibrary", "true");

        const res = await fetch("/api/upload", {
          method: "POST",
          body: formData,
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(data.error || `Failed to save ${file.name}`);
        }

        onAdded({
          id: data.id,
          fileName: data.filename,
          mimeType: data.mimeType,
          size: data.size,
          url: data.url,
          hasExtractedText: Boolean(data.hasExtractedText),
          createdAt: data.createdAt || new Date().toISOString(),
        });
      }
    } catch (err: any) {
      setError(err?.message || "Failed to save file.");
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const handleDelete = async (id: string) => {
    setDeletingId(id);
    setError(null);
    try {
      const res = await fetch(`/api/uploads/${id}`, { method: "DELETE" });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || "Failed to delete file.");
      }
      onRemoved(id);
    } catch (err: any) {
      setError(err?.message || "Failed to delete file.");
    } finally {
      setDeletingId(null);
    }
  };

  const getFileBadge = (item: TopicAttachmentItem) => {
    if (item.mimeType.startsWith("image/")) {
      return (
        <img
          src={item.url}
          alt={item.fileName}
          className="h-10 w-10 rounded-lg object-cover border border-border shrink-0"
        />
      );
    }
    const lower = item.fileName.toLowerCase();
    const colorClass = lower.endsWith(".pdf")
      ? "text-red-500 bg-red-500/10 border-red-500/20"
      : lower.endsWith(".docx") || lower.endsWith(".doc")
      ? "text-blue-500 bg-blue-500/10 border-blue-500/20"
      : "text-indigo-500 bg-indigo-500/10 border-indigo-500/20";

    return (
      <div
        className={`flex h-10 w-10 items-center justify-center rounded-lg border shrink-0 ${colorClass}`}
      >
        <FileText className="h-4 w-4" />
      </div>
    );
  };

  return (
    <div className="rounded-2xl border border-border bg-card/60 p-5 sm:p-6 space-y-4 backdrop-blur-xl">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-border/40 pb-3.5">
        <div className="space-y-0.5">
          <h3 className="text-sm font-bold text-foreground flex items-center gap-2">
            <Paperclip className="h-4 w-4 text-indigo-500" />
            Saved Resources
            {attachments.length > 0 && (
              <span className="rounded-full bg-indigo-500/10 px-2 py-0.5 text-[10px] font-bold text-indigo-600 dark:text-indigo-400">
                {attachments.length}
              </span>
            )}
          </h3>
          <p className="text-[11px] text-muted-foreground leading-relaxed">
            Store images, PDFs, or Word (.docx) files here without scanning. Toggle &ldquo;Source&rdquo; on any file to reference it in Study Tools and Notebook Chat.
          </p>
        </div>

        <button
          type="button"
          disabled={uploading}
          onClick={() => fileInputRef.current?.click()}
          className="inline-flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-indigo-500/30 bg-indigo-500/10 hover:bg-indigo-500/20 px-4 py-2 text-xs font-bold text-indigo-600 dark:text-indigo-400 transition shrink-0 disabled:opacity-50"
        >
          {uploading ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <Upload className="h-3.5 w-3.5" />
          )}
          <span>{uploading ? "Saving..." : "Save File"}</span>
        </button>

        <input
          type="file"
          ref={fileInputRef}
          onChange={handleUpload}
          accept=".pdf,.doc,.docx,.txt,.md,.png,.jpg,.jpeg,.webp,.gif,.xls,.xlsx,.ppt,.pptx"
          multiple
          className="hidden"
        />
      </div>

      {error && (
        <div className="flex items-center gap-2 rounded-xl border border-red-500/20 bg-red-500/5 p-3 text-xs text-red-500">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {attachments.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border/70 bg-muted/20 p-5 text-center text-xs text-muted-foreground">
          No saved files yet. Save reference PDFs, lecture slides, `.docx` handouts, or images to keep them handy without adding them to your notes.
        </div>
      ) : (
        <div className="grid gap-2.5 sm:grid-cols-2">
          {attachments.map((item) => {
            const isSelected = selectedIds.includes(item.id);
            return (
              <div
                key={item.id}
                className={`flex items-center justify-between gap-3 rounded-xl border p-3 transition ${
                  isSelected
                    ? "border-indigo-500/40 bg-indigo-500/[0.06]"
                    : "border-border/70 bg-background/40 hover:border-border"
                }`}
              >
                <div className="flex items-center gap-3 min-w-0 flex-1">
                  {getFileBadge(item)}
                  <div className="min-w-0 flex-1">
                    <p
                      className="text-xs font-semibold text-foreground truncate"
                      title={item.fileName}
                    >
                      {item.fileName}
                    </p>
                    <p className="text-[10px] text-muted-foreground mt-0.5">
                      {formatSize(item.size)}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => onToggleSelect(item.id)}
                    className={`inline-flex cursor-pointer items-center gap-1 rounded-lg border px-2 py-1 text-[10px] font-bold transition ${
                      isSelected
                        ? "border-indigo-500 bg-indigo-600 text-white"
                        : "border-border bg-card text-muted-foreground hover:text-foreground hover:border-indigo-500/40"
                    }`}
                    title={
                      isSelected
                        ? "Included in Notebook sources"
                        : "Include in Notebook sources"
                    }
                  >
                    {isSelected ? (
                      <Check className="h-3 w-3" />
                    ) : (
                      <Sparkles className="h-3 w-3" />
                    )}
                    <span>Source</span>
                  </button>

                  <a
                    href={item.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground transition"
                    title="Open file"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>

                  <button
                    type="button"
                    disabled={deletingId === item.id}
                    onClick={() => handleDelete(item.id)}
                    className="cursor-pointer rounded-lg p-1.5 text-muted-foreground hover:bg-red-500/10 hover:text-red-500 transition disabled:opacity-50"
                    title="Delete file"
                  >
                    {deletingId === item.id ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Trash2 className="h-3.5 w-3.5" />
                    )}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
