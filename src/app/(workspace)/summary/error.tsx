"use client";

export default function SummaryError({ retry }: { retry: () => void }) {
  return (
    <section className="space-y-4 rounded-xl border border-border bg-card p-6">
      <h2 className="font-semibold" role="alert">Ringkasan belum bisa dimuat.</h2>
      <button type="button" onClick={retry}
        className="min-h-11 rounded-md bg-primary px-4 text-primary-foreground">
        Muat ulang
      </button>
    </section>
  );
}
