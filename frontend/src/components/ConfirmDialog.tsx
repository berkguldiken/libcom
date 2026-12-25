"use client";

import { useEffect } from "react";
import { X } from "lucide-react";

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  onConfirm: () => void;
  onCancel: () => void;
}

export default function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel = "Delete",
  cancelLabel = "Cancel",
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCancel();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onCancel]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-[#06070c]/80 backdrop-blur-sm"
      onClick={onCancel}
    >
      <div
        className="sumi-popover w-full max-w-md rounded-2xl p-6 text-[#f7f4ec] stage-enter"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 mb-3">
          <h3 className="font-display text-lg font-bold tracking-tight">
            {title}
          </h3>
          <button
            type="button"
            onClick={onCancel}
            className="pressable p-1.5 rounded-lg text-[#a5a8b8] hover:text-white hover:bg-white/5"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <p className="text-sm text-[#a5a8b8] leading-relaxed mb-6">
          {description}
        </p>

        <div className="flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={onCancel}
            className="pressable px-4 py-2 rounded-xl text-sm font-medium text-[#cfd3e0] bg-white/5 hover:bg-white/10"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className="pressable px-4 py-2 rounded-xl text-sm font-semibold text-white bg-[#e63946] hover:bg-[#ff5c6a] shadow-[0_8px_22px_rgba(230,57,70,0.35)]"
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
