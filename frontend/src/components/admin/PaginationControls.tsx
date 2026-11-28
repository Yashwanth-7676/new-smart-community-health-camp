"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/Button";

interface PaginationControlsProps {
  page: number;
  totalPages: number;
  totalItems: number;
  onPageChange: (nextPage: number) => void;
}

export function PaginationControls({
  page,
  totalPages,
  totalItems,
  onPageChange,
}: PaginationControlsProps) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-obsidian/65 px-4 py-3 text-xs text-ink-secondary">
      <span>
        Showing page <strong className="text-ink-primary">{page}</strong> of{" "}
        <strong className="text-ink-primary">{totalPages}</strong> ·{" "}
        <span className="font-mono text-neon-cyan">{totalItems}</span> total records
      </span>

      <div className="flex items-center gap-2">
        <Button
          size="sm"
          variant="outline"
          disabled={page <= 1}
          leftIcon={<ChevronLeft className="h-3.5 w-3.5" />}
          onClick={() => onPageChange(page - 1)}
        >
          Previous
        </Button>
        <Button
          size="sm"
          variant="outline"
          disabled={page >= totalPages}
          rightIcon={<ChevronRight className="h-3.5 w-3.5" />}
          onClick={() => onPageChange(page + 1)}
        >
          Next
        </Button>
      </div>
    </div>
  );
}
