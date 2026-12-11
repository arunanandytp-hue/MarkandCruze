'use client';

export default function PrintTicketsButton() {
  return (
    <button
      type="button"
      className="card no-print inline-flex min-h-10 items-center gap-2 px-4 py-2 text-sm font-semibold hover:border-[#9a6c19]"
      onClick={() => window.print()}
    >
      <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" className="size-4">
        <path d="M6 9V3h12v6" />
        <rect x="6" y="14" width="12" height="7" rx="1" />
        <path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2" />
      </svg>
      Print / Save PDF
    </button>
  );
}
