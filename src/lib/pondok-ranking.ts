import { z } from "zod";

export const pondokRankingSchema = z.object({
  rank: z.number().int().min(1).max(10).nullable(),
  total: z.number().nullable(),
  status: z.enum(["ready", "incomplete", "no_subjects"]),
});

export type PondokRanking = z.infer<typeof pondokRankingSchema>;

/** Keep the same top-ten presentation in preview, print and Word. */
export function formatPondokRank(ranking: PondokRanking): string {
  return ranking.status === "ready" && ranking.rank !== null && ranking.rank >= 1 && ranking.rank <= 10
    ? String(ranking.rank)
    : "—";
}

export function pondokRankingNote(ranking: PondokRanking): string {
  if (ranking.status === "no_subjects") return "Mata pelajaran kelas belum tersedia untuk periode ini.";
  if (ranking.status === "incomplete") return "Peringkat belum tersedia: nilai akhir seluruh mata pelajaran kelas belum lengkap.";
  return "Peringkat berdasarkan total nilai akhir dalam kelas yang sama; hanya peringkat 1–10 ditampilkan. Total sama mendapat peringkat sama.";
}