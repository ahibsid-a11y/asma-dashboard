const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(value?: string | null): boolean {
  return typeof value === "string" && UUID_RE.test(value.trim());
}

/**
 * Pastikan ada baris curriculum_plans untuk kombinasi mapel/kelas/tahun,
 * lalu kembalikan UUID-nya. Dipakai bersama oleh Perangkat Ajar & Input Nilai
 * agar TP tersimpan pada perangkat ajar yang sama.
 */
export async function resolvePlanUuid(
  supabaseAdmin: any,
  params: {
    subject_id: string;
    class_name: string;
    academic_year: string;
    teacher_id?: string | null;
    plan_id?: string | null;
  },
): Promise<string | null> {
  if (isUuid(params.plan_id)) return params.plan_id!.trim();

  const existing = await findPlanForClass(supabaseAdmin, params);
  if (existing?.id) return existing.id as string;

  const { data: created, error } = await supabaseAdmin
    .from("curriculum_plans")
    .insert({
      subject_id: params.subject_id,
      class_name: params.class_name,
      academic_year: params.academic_year,
      teacher_id: params.teacher_id ?? null,
    })
    .select("id")
    .maybeSingle();

  if (error || !created?.id) return null;
  return created.id as string;
}

export type PlanCandidate = {
  id: string;
  class_name: string;
  created_at?: string | null;
  content: number;
};

/**
 * Bila satu kelas punya beberapa perangkat ajar karena nama kelasnya pernah diubah
 * ("Kelas 7A" -> "7A"), pakai yang sudah berisi; jangan pernah beralih ke yang kosong.
 */
export function pickPlanForClass<T extends PlanCandidate>(candidates: T[], className: string): T | null {
  const wanted = (className || "").trim();
  const sorted = [...candidates].sort((a, b) => {
    if (b.content !== a.content) return b.content - a.content;
    const exact = Number(b.class_name === wanted) - Number(a.class_name === wanted);
    if (exact !== 0) return exact;
    return String(a.created_at ?? "").localeCompare(String(b.created_at ?? ""));
  });
  return sorted[0] ?? null;
}

/** Cari perangkat ajar mapel/kelas/tahun tanpa bergantung pada penulisan nama kelas. */
export async function findPlanForClass(
  db: any,
  params: { subject_id: string; class_name: string; academic_year: string },
): Promise<any | null> {
  const variants = classNameVariants(params.class_name);
  if (variants.length === 0) return null;
  const { data: plans, error } = await db
    .from("curriculum_plans")
    .select("*")
    .eq("subject_id", params.subject_id)
    .in("class_name", variants)
    .eq("academic_year", params.academic_year);
  if (error) throw new Error(error.message);
  const rows = (plans ?? []) as any[];
  if (rows.length <= 1) return rows[0] ?? null;

  const ids = rows.map((row) => row.id);
  const counts = new Map<string, number>();
  for (const table of ["curriculum_elements", "curriculum_time_allocations", "curriculum_promes_entries"]) {
    const { data: used } = await db.from(table).select("plan_id").in("plan_id", ids);
    for (const item of (used ?? []) as { plan_id: string }[]) {
      counts.set(item.plan_id, (counts.get(item.plan_id) ?? 0) + 1);
    }
  }
  return pickPlanForClass(
    rows.map((row) => ({ ...row, content: counts.get(row.id) ?? 0 })),
    params.class_name,
  );
}

/** Nama kelas yang sudah dipakai baris tersimpan, agar penyimpanan memperbarui baris lama, bukan membuat kembaran. */
export async function storedClassName(
  db: any,
  table: string,
  className: string,
  filters: Record<string, string | number>,
): Promise<string> {
  let query = db.from(table).select("class_name").in("class_name", classNameVariants(className));
  for (const [column, value] of Object.entries(filters)) query = query.eq(column, value);
  const { data } = await query.limit(5);
  const names = ((data ?? []) as { class_name: string }[]).map((row) => row.class_name);
  if (names.length === 0 || names.includes(className)) return className;
  return names[0] ?? className;
}

/** Kunci pembanding nama kelas: "Kelas 7A" dan "7a" dianggap sama. */
export function classNameKey(className: string | null | undefined): string {
  return (className || "").trim().replace(/^kelas\s*/i, "").trim().toLowerCase();
}

/** Varian nama kelas agar data lama ("7A") tetap cocok dengan master ("Kelas 7A"). */
export function classNameVariants(className: string): string[] {
  const raw = (className || "").trim();
  if (!raw) return [];
  const bare = raw.replace(/^kelas\s*/i, "").trim();
  const set = new Set([raw, bare, `Kelas ${bare}`]);
  return Array.from(set).filter((v) => v.length > 0);
}
