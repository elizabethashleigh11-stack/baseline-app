"use client";

type Props = {
  analysisCount: number;
  averageToneScore: number | null;
  guardrailBreakdown: Record<string, number>;
};

function csvCell(value: string | number) {
  return `"${String(value).replaceAll('"', '""')}"`;
}

export default function TrendsExportControls({
  analysisCount,
  averageToneScore,
  guardrailBreakdown,
}: Props) {
  function downloadSummary() {
    const rows: (string | number)[][] = [
      ["Voluntary private communication trends summary"],
      ["Flagged drafts analyzed", analysisCount],
      [
        "Average tone score",
        averageToneScore === null ? "Not available" : averageToneScore,
      ],
      [],
      ["Guardrail category", "Count"],
      ...Object.entries(guardrailBreakdown),
      [],
      [
        "Privacy",
        "Voluntary export. Never shared with the court or Professional Portal by default.",
      ],
    ];
    const csv = rows.map((row) => row.map(csvCell).join(",")).join("\r\n");
    const url = URL.createObjectURL(
      new Blob([csv], { type: "text/csv;charset=utf-8" })
    );
    const link = document.createElement("a");
    link.href = url;
    link.download = "my-communication-trends.csv";
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return (
    <div className="mt-6 flex flex-wrap gap-3 print:hidden">
      <button
        type="button"
        onClick={() => window.print()}
        className="rounded-xl bg-navy-blue px-4 py-3 text-sm font-semibold text-crisp-white transition hover:bg-navy-blue/90"
      >
        Print / Save as PDF
      </button>
      <button
        type="button"
        onClick={downloadSummary}
        className="rounded-xl border border-navy-blue px-4 py-3 text-sm font-semibold text-navy-blue transition hover:bg-slate-gray/10"
      >
        Download CSV
      </button>
    </div>
  );
}
