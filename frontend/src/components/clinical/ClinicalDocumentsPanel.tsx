"use client";

import { useRef, useState, type FormEvent } from "react";
import { Download, FileText, Lock, Upload } from "lucide-react";
import { Badge } from "@/components/data-display/Badge";
import { EmptyState } from "@/components/feedback/States";
import { Button } from "@/components/ui/Button";
import { Input, Select } from "@/components/ui/FormControls";
import { GlassCard } from "@/components/ui/GlassCard";
import type { ClinicalDocumentCategory, ClinicalDocumentItem } from "@/types/clinical";

interface ClinicalDocumentsPanelProps {
  documents: ClinicalDocumentItem[];
  canUpload?: boolean;
  uploading?: boolean;
  onUpload?: (params: {
    file: File;
    title: string;
    category: ClinicalDocumentCategory;
    notes?: string;
  }) => Promise<void>;
  onDownload: (doc: ClinicalDocumentItem) => Promise<void>;
  title?: string;
}

const CATEGORY_OPTIONS = [
  { value: "LAB_RESULT", label: "Laboratory Result" },
  { value: "REFERRAL", label: "Specialist Referral" },
  { value: "IMAGING", label: "Imaging / ECG Report" },
  { value: "DISCHARGE_SUMMARY", label: "Discharge Summary" },
  { value: "CONSULTATION_ATTACHMENT", label: "Consultation Attachment" },
  { value: "OTHER", label: "Other Clinical Document" },
];

export function ClinicalDocumentsPanel({
  documents,
  canUpload = false,
  uploading = false,
  onUpload,
  onDownload,
  title = "Encrypted Medical Documents",
}: ClinicalDocumentsPanelProps) {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [docTitle, setDocTitle] = useState("");
  const [category, setCategory] = useState<ClinicalDocumentCategory>("LAB_RESULT");
  const [notes, setNotes] = useState("");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setUploadError(null);
    if (!onUpload || !selectedFile) {
      setUploadError("Select a PDF, PNG, JPEG, WEBP, or TXT medical file.");
      return;
    }
    if (docTitle.trim().length < 2) {
      setUploadError("Provide a descriptive document title (at least 2 characters).");
      return;
    }

    await onUpload({
      file: selectedFile,
      title: docTitle.trim(),
      category,
      notes: notes.trim() || undefined,
    });

    setDocTitle("");
    setNotes("");
    setSelectedFile(null);
    if (fileRef.current) fileRef.current.value = "";
  };

  return (
    <GlassCard className="space-y-4 p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Lock className="h-5 w-5 text-emerald-300" />
          <h3 className="font-display text-base font-semibold text-ink-primary">
            {title}
          </h3>
        </div>
        <Badge label={`${documents.length} encrypted files`} tone="emerald" />
      </div>

      {canUpload && onUpload && (
        <form
          onSubmit={handleSubmit}
          className="space-y-3 rounded-xl border border-emerald-500/20 bg-navy-900/60 p-4"
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <Input
              label="Document Title"
              placeholder="e.g. Fasting Lipid Panel Report"
              value={docTitle}
              onChange={(e) => setDocTitle(e.target.value)}
              required
            />
            <Select
              label="Category"
              value={category}
              onChange={(e) => setCategory(e.target.value as ClinicalDocumentCategory)}
              options={CATEGORY_OPTIONS}
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-ink-secondary">
                Clinical File (PDF, PNG, JPG, WEBP, TXT — Max 5 MB)
              </label>
              <input
                ref={fileRef}
                type="file"
                accept=".pdf,.png,.jpg,.jpeg,.webp,.txt"
                onChange={(e) => setSelectedFile(e.target.files?.[0] ?? null)}
                className="w-full rounded-xl border border-white/15 bg-surface-900/70 px-3 py-2 text-xs text-ink-primary file:mr-3 file:rounded-lg file:border-0 file:bg-cyan-500/20 file:px-2.5 file:py-1 file:text-xs file:font-semibold file:text-cyan-200"
              />
            </div>
            <Input
              label="Clinical Attachment Note (Optional)"
              placeholder="Relevance or source laboratory..."
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-ink-muted">
              Files are verified by binary signature, AES-256-GCM encrypted, and logged on
              every download.
            </p>
            <Button
              type="submit"
              size="sm"
              loading={uploading}
              leftIcon={<Upload className="h-4 w-4" />}
            >
              Upload Encrypted File
            </Button>
          </div>
          {uploadError && (
            <p className="text-xs font-medium text-rose-400" role="alert">
              {uploadError}
            </p>
          )}
        </form>
      )}

      {documents.length === 0 ? (
        <EmptyState
          icon={<FileText className="h-5 w-5" />}
          title="No Encrypted Medical Documents"
          description="Lab results, imaging reports, and referrals uploaded by authorized physicians appear here."
        />
      ) : (
        <div className="space-y-2.5">
          {documents.map((doc) => (
            <div
              key={doc.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-navy-900/50 p-3.5"
            >
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-xs text-cyan-300">
                    {doc.document_reference}
                  </span>
                  <Badge label={doc.category} tone="blue" />
                  <span className="text-xs text-ink-muted">
                    {(doc.size_bytes / 1024).toFixed(1)} KB · {doc.mime_type}
                  </span>
                </div>
                <p className="font-medium text-ink-primary">{doc.title}</p>
                <p className="text-xs text-ink-secondary">
                  File: {doc.original_filename} · Uploaded by{" "}
                  {doc.uploaded_by_name ?? "Clinician"} on{" "}
                  {new Date(doc.created_at).toLocaleDateString()}
                </p>
                {doc.notes && <p className="text-xs text-ink-muted">{doc.notes}</p>}
              </div>

              <Button
                size="sm"
                variant="secondary"
                leftIcon={<Download className="h-4 w-4" />}
                onClick={() => void onDownload(doc)}
              >
                Download
              </Button>
            </div>
          ))}
        </div>
      )}
    </GlassCard>
  );
}
