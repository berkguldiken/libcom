"use client";

import { useState, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { Search, X, ArrowRight } from "lucide-react";

interface CommandSearchProps {
  open: boolean;
  onClose: () => void;
}

function CommandSearchDialog({ onClose }: { onClose: () => void }) {
  const [query, setQuery] = useState("");
  const inputRef = useRef<HTMLInputElement | null>(null);
  const router = useRouter();

  useEffect(() => {
    const timer = setTimeout(() => inputRef.current?.focus(), 20);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [onClose]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = query.trim();
    if (!trimmed) return;
    onClose();
    router.push(`/search?q=${encodeURIComponent(trimmed)}`);
  };

  return (
    <div
      className="fixed inset-0 z-[90] flex items-start justify-center pt-[14vh] px-4 bg-[#06070c]/82 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="sumi-popover w-full max-w-xl rounded-2xl overflow-hidden stage-enter"
        onClick={(e) => e.stopPropagation()}
      >
        <form
          onSubmit={handleSubmit}
          className="flex items-center gap-3 px-4 py-3.5 border-b border-white/[0.06]"
        >
          <Search className="w-5 h-5 text-[#e63946] shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search manga, manhwa, manhua across all sources..."
            className="flex-1 bg-transparent text-[15px] text-[#f7f4ec] placeholder:text-[#676c82] focus:outline-none"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery("")}
              className="p-1 text-[#676c82] hover:text-[#f7f4ec]"
              aria-label="Clear search"
            >
              <X className="w-4 h-4" />
            </button>
          )}
          <button
            type="submit"
            disabled={!query.trim()}
            className="pressable inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#e63946] text-white disabled:opacity-35"
          >
            Search
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </form>

        <div className="px-4 py-3 flex items-center justify-between text-xs text-[#676c82]">
          <span>Press Enter to stream live results from all active sources</span>
          <kbd className="font-mono text-[10.5px] px-1.5 py-0.5 rounded bg-white/[0.06] text-[#a5a8b8]">
            ESC
          </kbd>
        </div>
      </div>
    </div>
  );
}

export default function CommandSearch({ open, onClose }: CommandSearchProps) {
  if (!open) return null;
  return <CommandSearchDialog onClose={onClose} />;
}
