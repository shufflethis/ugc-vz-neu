'use client';

export default function OfflineRetryButton() {
  return (
    <button
      type="button"
      onClick={() => window.location.reload()}
      className="min-h-[48px] w-full rounded-xl bg-[#06458F] px-5 text-sm font-semibold text-white transition active:scale-[0.99]"
    >
      Erneut versuchen
    </button>
  );
}
