/**
 * Penyusunan baris Rapor Kesantrian dari kegiatan Mutaba'ah (tampilan saja).
 * Nilai memakai huruf A–D tanpa angka persentase.
 */

export interface KesantrianActivity {
  id: string;
  title: string;
  category: string;
}

export interface KesantrianGrade {
  grade: string;
  label: string;
}

export interface KesantrianGroup {
  aspect: string;
  items: { name: string; grade: KesantrianGrade | null }[];
}

/** A Sangat Baik (90+), B Baik (75–89), C Cukup (60–74), D Perlu Bimbingan (di bawah 60). */
export function kesantrianGrade(percentage: number): KesantrianGrade {
  if (percentage >= 90) return { grade: "A", label: "Sangat Baik" };
  if (percentage >= 75) return { grade: "B", label: "Baik" };
  if (percentage >= 60) return { grade: "C", label: "Cukup" };
  return { grade: "D", label: "Perlu Bimbingan" };
}

const IBADAH_ORDER = ["Solat Wajib", "Solat Sunnah", "Puasa Sunnah", "Zikir Pagi dan Petang", "Ibadah Lainnya"];

/** Kelompok ringkas untuk kegiatan berkategori Ibadah. */
export function ibadahGroupOf(title: string): string {
  const t = title.toLowerCase();
  // Kedatangan ke masjid bukan pelaksanaan salat, meskipun judul menyebut waktunya.
  if (/hadir|kehadiran|datang|kedatangan|sebelum|sblm/.test(t)) return "Ibadah Lainnya";
  if (/zikir|dzikir/.test(t)) return "Zikir Pagi dan Petang";
  if (/puasa|shaum|saum/.test(t)) return "Puasa Sunnah";
  if (/sunah|sunnah|salat malam|solat malam|shalat malam|sholat malam|qiyam|tahajud|witir|dhuha|duha|qobliyah|ba'diyah|rawatib/.test(t)) {
    return "Solat Sunnah";
  }
  if (/\b(salat|solat|shalat|sholat)\b/.test(t) && /\b(subuh|shubuh|zuhur|dzuhur|dhuhur|duhur|asar|ashar|asr|maghrib|magrib|isya|isya')\b/.test(t)) return "Solat Wajib";
  return "Ibadah Lainnya";
}

/**
 * @param completed jumlah hari terlaksana per id kegiatan
 * @param assessed jumlah kesempatan yang sudah dinilai per id kegiatan (diikuti/tidak diikuti saja)
 */
export function buildKesantrianReport(
  activities: KesantrianActivity[],
  completed: Record<string, number>,
  assessed: Record<string, number>,
): { groups: KesantrianGroup[]; overall: KesantrianGrade | null } {
  const gradeFor = (acts: KesantrianActivity[]): KesantrianGrade | null => {
    const expected = acts.reduce((sum, a) => sum + (assessed[a.id] ?? 0), 0);
    if (expected <= 0) return null;
    const done = acts.reduce((sum, a) => sum + (completed[a.id] ?? 0), 0);
    return kesantrianGrade(Math.round((done / expected) * 100));
  };

  const byCategory = new Map<string, KesantrianActivity[]>();
  for (const a of activities) {
    const list = byCategory.get(a.category) ?? [];
    list.push(a);
    byCategory.set(a.category, list);
  }

  const groups: KesantrianGroup[] = [];
  for (const [category, acts] of byCategory) {
    if (category.trim().toLowerCase() === "ibadah") {
      const sub = new Map<string, KesantrianActivity[]>();
      for (const a of acts) {
        const key = ibadahGroupOf(a.title);
        const list = sub.get(key) ?? [];
        list.push(a);
        sub.set(key, list);
      }
      groups.push({
        aspect: category,
        items: IBADAH_ORDER.filter((name) => sub.has(name)).map((name) => ({
          name,
          grade: gradeFor(sub.get(name) ?? []),
        })),
      });
    } else {
      groups.push({
        aspect: category,
        items: [{ name: acts.map((a) => a.title).join(", "), grade: gradeFor(acts) }],
      });
    }
  }

  return { groups, overall: gradeFor(activities) };
}
