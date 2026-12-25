"use client";

interface LoadingSpinnerProps {
  text?: string;
  size?: "sm" | "md" | "lg";
}

export default function LoadingSpinner({
  text = "Loading...",
  size = "md",
}: LoadingSpinnerProps) {
  const ringClass =
    size === "sm"
      ? "w-5 h-5 border-2"
      : size === "lg"
      ? "w-10 h-10 border-[3px]"
      : "w-7 h-7 border-2";

  return (
    <div className="flex flex-col items-center justify-center gap-3 py-8">
      <div
        className={`${ringClass} rounded-full border-[#e63946]/25 border-t-[#e63946] animate-spin`}
      />
      {text && (
        <span className="text-xs font-mono uppercase tracking-[0.14em] text-[#a5a8b8]">
          {text}
        </span>
      )}
    </div>
  );
}
