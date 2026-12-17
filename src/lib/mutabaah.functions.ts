import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { isMemberAdmin } from "@/lib/roles";
import { MUTABAAH_ASSESSMENTS, mutabaahAssessment } from "./mutabaah-assessment";

type Ctx = { supabase: any; userId: string };

export const DEFAULT_MUTABAAH_ACTIVITIES = [
  { title: "Salat malam", category: "Ibadah", order_index: 1 },
  { title: "Salat sunah qobliyah subuh", category: "Ibadah", order_index: 2 },
  { title: "Salat subuh berjama'ah", category: "Ibadah", order_index: 3 },
  { title: "Halaqoh tahfiz bada subuh", category: "Tahfiz", order_index: 4 },
  { title: "Zikir pagi", category: "Ibadah", order_index: 5 },
  { title: "Melaksanakan piket harian", category: "Kedisiplinan", order_index: 6 },
  { title: "Berangkat ke sekolah sblm 7.20", category: "Kedisiplinan", order_index: 7 },
  { title: "Salat sunah qobliyah zuhur", category: "Ibadah", order_index: 8 },
  { title: "Salat zuhur berjama'ah", category: "Ibadah", order_index: 9 },
  { title: "Salat sunah ba'diyah zuhur", category: "Ibadah", order_index: 10 },
  { title: "Tidur siang (qoilulah)", category: "Sunnah", order_index: 11 },
  { title: "Hadir di masjid sblm azan asar", category: "Ibadah", order_index: 12 },
  { title: "Salat asar berjama'ah", category: "Ibadah", order_index: 13 },
  { title: "Zikir sore", category: "Ibadah", order_index: 14 },
  { title: "Hadir dimasjid sblm azan maghrib", category: "Ibadah", order_index: 15 },
  { title: "Salat maghrib berjama'ah", category: "Ibadah", order_index: 16 },
  { title: "Salat sunah ba'diyah maghrib", category: "Ibadah", order_index: 17 },
  { title: "Halaqoh tahfiz bada maghrib", category: "Tahfiz", order_index: 18 },
  { title: "Salat isya berjama'ah", category: "Ibadah", order_index: 19 },
  { title: "Salat sunah ba'diyah isya", category: "Ibadah", order_index: 20 },
  { title: "Belajar malam", category: "Akademik", order_index: 21 },
  { title: "Setoran mufrodat harian", category: "Bahasa", order_index: 22 },
  { title: "Berbahasa Arab/Inggris", category: "Bahasa", order_index: 23 },
  { title: "Tidak berbicara kotor/kasar", category: "Akhlak", order_index: 24 },
];

export type MutabaahActivity = {
  id: string;
  title: string;
  category: string;
  order_index: number;
  is_active: boolean;
};

/** Ambil profil pengguna saat ini beserta peran dan asrama binaannya */
async function getCurrentUserContext(ctx: Ctx) {
  const { data: me, error } = await ctx.supabase
    .from("profiles")
    .select("id,name,account_type,dorm")
    .eq("id", ctx.userId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!me) throw new Error("Pengguna tidak ditemukan");
  const canManage = isMemberAdmin(me.account_type) || me.account_type === "kabid_kesantrian";
  const isMusyrif = me.account_type === "musyrif_asrama" || me.account_type === "musyrif_halaqoh";

  // Ambil kamar yang ditugaskan kepada musyrif dari tabel dorms dan profiles
  const assignedDorms: string[] = [];
  if (me.dorm) assignedDorms.push(me.dorm);

  try {
    const { data: dormRows } = await ctx.supabase
      .from("dorms")
      .select("name")
      .eq("musyrif_id", ctx.userId);
    for (const d of dormRows ?? []) {
      if (d.name && !assignedDorms.includes(d.name)) {
        assignedDorms.push(d.name);
      }
    }
  } catch {}

  // Sinkronisasi otomatis ke profil musyrif jika profil belum memiliki nama kamar
  if (!me.dorm && assignedDorms.length > 0) {
    me.dorm = assignedDorms[0];
    try {
      await ctx.supabase
        .from("profiles")
        .update({ dorm: assignedDorms[0] })
        .eq("id", ctx.userId);
    } catch {}
  }

  return { me, canManage, isMusyrif, assignedDorms };
}

/** Pastikan daftar kegiatan mutaba'ah terisi di database */
async function ensureActivities(supabaseAdmin: any): Promise<MutabaahActivity[]> {
  try {
    const { data, error } = await (supabaseAdmin as any)
      .from("mutabaah_activities")
      .select("id,title,category,order_index,is_active")
      .order("order_index", { ascending: true });

    if (!error && data && data.length > 0) {
      return data as MutabaahActivity[];
    }

    // Bila tabel kosong, semaikan data default
    const toInsert = DEFAULT_MUTABAAH_ACTIVITIES.map((act) => ({
      title: act.title,
      category: act.category,
      order_index: act.order_index,
      is_active: true,
    }));

    const { data: inserted, error: insertError } = await (supabaseAdmin as any)
      .from("mutabaah_activities")
      .insert(toInsert)
      .select("id,title,category,order_index,is_active");

    if (!insertError && inserted) {
      return inserted as MutabaahActivity[];
    }
  } catch (err) {
    console.warn("ensureActivities fallback to default list:", err);
  }

  // Fallback virtual dengan id deterministik
  return DEFAULT_MUTABAAH_ACTIVITIES.map((a, idx) => ({
    id: `act_${idx + 1}`,
    title: a.title,
    category: a.category,
    order_index: a.order_index,
    is_active: true,
  }));
}

type MutabaahCellWrite = {
  student_id: string;
  activity_id: string;
  date: string;
  status?: boolean;
  assessment_status?: (typeof MUTABAAH_ASSESSMENTS)[number];
  notes?: string | null;
};

/** Musyrif hanya boleh mengisi santri di kamar binaannya */
async function assertStudentsInScope(
  supabaseAdmin: any,
  ids: string[],
  isMusyrif: boolean,
  assignedDorms: string[],
) {
  if (!isMusyrif || assignedDorms.length === 0) return;
  const studentIds = [...new Set(ids)];
  const { data: checkedStudents } = await supabaseAdmin.from("profiles").select("id,dorm").in("id", studentIds);
  const invalid =
    (checkedStudents ?? []).length !== studentIds.length ||
    (checkedStudents ?? []).some((s: any) => !s.dorm || !assignedDorms.includes(s.dorm));
  if (invalid) {
    throw new Error("Anda hanya dapat mengisi mutaba'ah untuk santri di kamar binaan Anda");
  }
}

/**
 * Upsert per kelompok kolom: baris yang hanya membawa centang tidak menyentuh keterangan,
 * dan baris yang hanya membawa keterangan tidak menyentuh centang.
 */
async function upsertMutabaahCells(supabaseAdmin: any, userId: string, cells: MutabaahCellWrite[]) {
  const now = new Date().toISOString();
  const groups = new Map<string, Record<string, unknown>[]>();
  for (const c of cells) {
    const hasStatus = c.status !== undefined;
    const hasNotes = c.notes !== undefined;
    const hasAssessment = c.assessment_status !== undefined || hasStatus;
    if (!hasStatus && !hasNotes && !hasAssessment) continue;
    const row: Record<string, unknown> = {
      student_id: c.student_id,
      activity_id: c.activity_id,
      date: c.date,
      recorded_by: userId,
      updated_at: now,
    };
    if (hasStatus) row["status"] = c.status;
    if (hasAssessment) row["assessment_status"] = c.assessment_status ?? (c.status ? "completed" : "missed");
    if (hasNotes) row["notes"] = c.notes ?? null;
    const key = `${hasStatus ? "s" : ""}${hasNotes ? "n" : ""}${hasAssessment ? "a" : ""}`;
    const list = groups.get(key) ?? [];
    list.push(row);
    groups.set(key, list);
  }
  let count = 0;
  for (const rows of groups.values()) {
    for (let i = 0; i < rows.length; i += 500) {
      const chunk = rows.slice(i, i + 500);
      const { error } = await supabaseAdmin
        .from("mutabaah_records")
        .upsert(chunk, { onConflict: "student_id,activity_id,date" });
      if (error) throw new Error(error.message);
      count += chunk.length;
    }
  }
  return count;
}

/** 1. Ambil daftar kegiatan mutaba'ah */
export const getMutabaahActivities = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const ctx = context as Ctx;
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    return ensureActivities(supabaseAdmin);
  });

/** 2. Tambah, ubah, hapus, atau urutkan kegiatan mutaba'ah (khusus admin / kepala kesantrian) */
export const manageMutabaahActivity = createServerFn({ method: "POST" })
  .validator((data: unknown) =>
    z
      .object({
        action: z.enum(["create", "update", "delete", "toggle", "reorder"]),
        id: z.string().optional(),
        title: z.string().trim().min(2, "Nama kegiatan minimal 2 karakter").optional(),
        category: z.string().trim().optional().default("Ibadah"),
        order_index: z.number().optional(),
        is_active: z.boolean().optional(),
        ordered_ids: z.array(z.string()).optional(),
      })
      .parse(data),
  )
  .middleware([requireSupabaseAuth])
  .handler(async ({ context, data }) => {
    const ctx = context as Ctx;
    const { canManage } = await getCurrentUserContext(ctx);
    if (!canManage) throw new Error("Hanya admin dan kepala kesantrian yang dapat mengelola daftar kegiatan");

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const table = (supabaseAdmin as any).from("mutabaah_activities");

    if (data.action === "reorder" && data.ordered_ids && data.ordered_ids.length > 0) {
      // Perbarui order_index untuk seluruh id yang dikirim
      const updates = data.ordered_ids.map((actId, index) =>
        table.update({ order_index: index + 1 }).eq("id", actId)
      );
      await Promise.all(updates);
      return { ok: true };
    }

    if (data.action === "create") {
      const { data: existing } = await table
        .select("order_index")
        .order("order_index", { ascending: false })
        .limit(1);
      const nextIndex = (existing?.[0]?.order_index ?? 0) + 1;

      const { data: created, error } = await table
        .insert({
          title: data.title,
          category: data.category || "Ibadah",
          order_index: data.order_index ?? nextIndex,
          is_active: true,
        })
        .select()
        .single();
      if (error) throw new Error(error.message);
      return { ok: true, data: created };
    }

    if (data.action === "update") {
      if (!data.id) throw new Error("ID kegiatan wajib disertakan");
      const updateData: Record<string, unknown> = {};
      if (data.title) updateData["title"] = data.title;
      if (data.category) updateData["category"] = data.category;
      if (data.order_index !== undefined) updateData["order_index"] = data.order_index;
      if (data.is_active !== undefined) updateData["is_active"] = data.is_active;

      const { error } = await table.update(updateData).eq("id", data.id);
      if (error) throw new Error(error.message);
      return { ok: true };
    }

    if (data.action === "toggle") {
      if (!data.id) throw new Error("ID kegiatan wajib disertakan");
      const { error } = await table
        .update({ is_active: data.is_active ?? false })
        .eq("id", data.id);
      if (error) throw new Error(error.message);
      return { ok: true };
    }

    if (data.action === "delete") {
      if (!data.id) throw new Error("ID kegiatan wajib disertakan");
      // Soft-delete (set is_active: false) agar riwayat ceklis santri di masa lalu tidak hilang
      const { error } = await table.update({ is_active: false }).eq("id", data.id);
      if (error) throw new Error(error.message);
      return { ok: true };
    }

    return { ok: true };
  });

/** 3. Mengambil lembar kerja mutaba'ah (daftar santri kamar terpilih & status ceklis hari itu) */
export const getMutabaahSheet = createServerFn({ method: "GET" })
  .validator((data: unknown) =>
    z
      .object({
        date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Format tanggal harus YYYY-MM-DD"),
        dorm: z.string().optional(),
      })
      .parse(data),
  )
  .middleware([requireSupabaseAuth])
  .handler(async ({ context, data }) => {
    const ctx = context as Ctx;
    const { me, canManage, isMusyrif, assignedDorms } = await getCurrentUserContext(ctx);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    // Dapatkan seluruh daftar asrama yang tersedia
    const { data: dormRows } = await supabaseAdmin
      .from("dorms")
      .select("name")
      .order("name", { ascending: true });
    const availableDorms = (dormRows ?? []).map((d: any) => d.name);

    // Tentukan asrama/kamar target
    let selectedDorm = data.dorm || null;
    if (isMusyrif) {
      if (assignedDorms.length > 0) {
        if (selectedDorm && assignedDorms.includes(selectedDorm)) {
          // Musyrif memilih kamar binaannya yang valid
        } else {
          selectedDorm = assignedDorms[0] ?? null;
        }
      } else if (me.dorm) {
        selectedDorm = me.dorm;
      }
    } else if (!selectedDorm && availableDorms.length > 0) {
      selectedDorm = availableDorms[0] ?? null;
    }

    // Ambil santri di asrama tersebut
    let studentQuery = supabaseAdmin
      .from("profiles")
      .select("id,name,display_name,nis_nip,dorm,class,avatar")
      .eq("account_type", "santri")
      .eq("status", "Aktif")
      .order("name", { ascending: true });

    if (selectedDorm) {
      studentQuery = studentQuery.eq("dorm", selectedDorm);
    }
    const { data: students, error: studentError } = await studentQuery;
    if (studentError) throw new Error(studentError.message);

    // Ambil kegiatan aktif
    const allActivities = await ensureActivities(supabaseAdmin);
    const activities = allActivities
      .filter((a) => a.is_active)
      .sort((a, b) => a.order_index - b.order_index);

    // Ambil records untuk tanggal dan santri tersebut
    const studentIds = (students ?? []).map((s: any) => s.id);
    const recordsMap: Record<string, { status: boolean; notes: string | null; assessment_status: string | null }> = {};

    if (studentIds.length > 0) {
      for (let offset = 0; ;) {
        const { data: records, error } = await (supabaseAdmin as any)
          .from("mutabaah_records").select("id,student_id,activity_id,status,notes,assessment_status")
          .eq("date", data.date).in("student_id", studentIds)
          .order("id").range(offset, offset + 999);
        if (error) throw new Error(error.message);
        if (!records?.length) break;
        for (const r of records) recordsMap[`${r.student_id}_${r.activity_id}`] = {
          status: Boolean(r.status), notes: r.notes || null, assessment_status: r.assessment_status ?? null,
        };
        offset += records.length;
      }
    }

    // Jika musyrif, daftar kamar yang bisa dipilih adalah kamar yang dia asuh
    const dormOptions = isMusyrif && assignedDorms.length > 0 ? assignedDorms : availableDorms;

    return {
      date: data.date,
      selectedDorm,
      availableDorms: dormOptions,
      canChangeDorm: canManage || (isMusyrif && assignedDorms.length > 1),
      canManageActivities: canManage,
      students: students ?? [],
      activities,
      records: recordsMap,
    };
  });

/** 4. Simpan status ceklis santri (Batch / Single) */
export const saveMutabaahChecklist = createServerFn({ method: "POST" })
  .validator((data: unknown) =>
    z
      .object({
        date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Format tanggal harus YYYY-MM-DD"),
        updates: z.array(
          z.object({
            student_id: z.string().uuid(),
            activity_id: z.string(),
            status: z.boolean().optional(),
            assessment_status: z.enum(MUTABAAH_ASSESSMENTS).optional(),
            notes: z.string().nullable().optional(),
          }),
        ),
      })
      .parse(data),
  )
  .middleware([requireSupabaseAuth])
  .handler(async ({ context, data }) => {
    const ctx = context as Ctx;
    const { canManage, isMusyrif, assignedDorms } = await getCurrentUserContext(ctx);
    if (!canManage && !isMusyrif) {
      throw new Error("Anda tidak memiliki wewenang untuk mengisi mutaba'ah");
    }

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    await assertStudentsInScope(
      supabaseAdmin,
      data.updates.map((u) => u.student_id),
      isMusyrif,
      assignedDorms,
    );

    const count = await upsertMutabaahCells(
      supabaseAdmin,
      ctx.userId,
      data.updates.map((u) => ({
        student_id: u.student_id,
        activity_id: u.activity_id,
        date: data.date,
        ...(u.status !== undefined ? { status: u.status } : {}),
        ...(u.assessment_status !== undefined ? { assessment_status: u.assessment_status } : {}),
        // Keterangan hanya ikut disimpan bila memang dikirim, agar centang tidak menghapus keterangan lama.
        ...(u.notes !== undefined ? { notes: u.notes } : {}),
      })),
    );
    return { ok: true, count };
  });

/** 4b. Lembar bulanan satu asrama: santri, kegiatan aktif, dan seluruh centang/keterangan bulan itu */
export const getMutabaahMonth = createServerFn({ method: "GET" })
  .validator((data: unknown) =>
    z
      .object({
        month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Format bulan harus YYYY-MM"),
        dorm: z.string().optional(),
      })
      .parse(data),
  )
  .middleware([requireSupabaseAuth])
  .handler(async ({ context, data }) => {
    const ctx = context as Ctx;
    const { me, canManage, isMusyrif, assignedDorms } = await getCurrentUserContext(ctx);
    if (!canManage && !isMusyrif) {
      throw new Error("Anda tidak memiliki wewenang untuk mengisi mutaba'ah");
    }
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: dormRows } = await supabaseAdmin
      .from("dorms")
      .select("name")
      .order("name", { ascending: true });
    const availableDorms = (dormRows ?? []).map((d: any) => d.name as string);

    let selectedDorm: string | null = data.dorm || null;
    if (isMusyrif) {
      if (assignedDorms.length > 0) {
        if (!selectedDorm || !assignedDorms.includes(selectedDorm)) selectedDorm = assignedDorms[0] ?? null;
      } else if (me.dorm) {
        selectedDorm = me.dorm;
      }
    } else if (!selectedDorm && availableDorms.length > 0) {
      selectedDorm = availableDorms[0] ?? null;
    }

    let studentQuery = supabaseAdmin
      .from("profiles")
      .select("id,name,display_name,nis_nip,dorm,class")
      .eq("account_type", "santri")
      .eq("status", "Aktif")
      .order("name", { ascending: true })
      .order("id", { ascending: true });
    if (selectedDorm) studentQuery = studentQuery.eq("dorm", selectedDorm);
    const { data: students, error: studentError } = await studentQuery;
    if (studentError) throw new Error(studentError.message);

    const activities = (await ensureActivities(supabaseAdmin))
      .filter((a) => a.is_active)
      .sort((a, b) => a.order_index - b.order_index);

    const [year, monthNum] = data.month.split("-").map(Number) as [number, number];
    const daysInMonth = new Date(year, monthNum, 0).getDate();
    const startDate = `${data.month}-01`;
    const endDate = `${data.month}-${String(daysInMonth).padStart(2, "0")}`;

    // Kunci: studentId|activityId|tanggal(1-31), termasuk status pengecualian dan belum dinilai.
    const cells: Record<string, { s: boolean; n: string | null; a: string | null }> = {};
    const studentIds = (students ?? []).map((s: any) => s.id as string);
    if (studentIds.length > 0) {
      const pageSize = 1000;
      for (let from = 0; ;) {
        const { data: page, error } = await (supabaseAdmin as any)
          .from("mutabaah_records")
          .select("id,student_id,activity_id,date,status,notes,assessment_status")
          .in("student_id", studentIds)
          .gte("date", startDate)
          .lte("date", endDate)
          .order("id", { ascending: true })
          .range(from, from + pageSize - 1);
        if (error) throw new Error(error.message);
        for (const r of page ?? []) {
          const day = Number(String(r.date).slice(8, 10));
          cells[`${r.student_id}|${r.activity_id}|${day}`] = { s: Boolean(r.status), n: r.notes || null, a: r.assessment_status ?? null };
        }
        if (!page || page.length === 0) break;
        from += page.length;
      }
    }

    const dormOptions = isMusyrif && assignedDorms.length > 0 ? assignedDorms : availableDorms;
    return {
      month: data.month,
      daysInMonth,
      selectedDorm,
      availableDorms: dormOptions,
      canChangeDorm: canManage || (isMusyrif && assignedDorms.length > 1),
      students: (students ?? []) as {
        id: string;
        name: string;
        display_name: string | null;
        nis_nip: string | null;
        dorm: string | null;
        class: string | null;
      }[],
      activities,
      cells,
    };
  });

/** 4c. Simpan centang/keterangan lintas tanggal; hanya kolom yang dikirim yang berubah */
export const saveMutabaahCells = createServerFn({ method: "POST" })
  .validator((data: unknown) =>
    z
      .object({
        updates: z
          .array(
            z.object({
              student_id: z.string().uuid(),
              activity_id: z.string().min(1),
              date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Format tanggal harus YYYY-MM-DD"),
              status: z.boolean().optional(),
              assessment_status: z.enum(MUTABAAH_ASSESSMENTS).optional(),
              notes: z.string().trim().max(200).nullable().optional(),
            }),
          )
          .min(1)
          .max(1000),
      })
      .parse(data),
  )
  .middleware([requireSupabaseAuth])
  .handler(async ({ context, data }) => {
    const ctx = context as Ctx;
    const { canManage, isMusyrif, assignedDorms } = await getCurrentUserContext(ctx);
    if (!canManage && !isMusyrif) {
      throw new Error("Anda tidak memiliki wewenang untuk mengisi mutaba'ah");
    }
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    await assertStudentsInScope(
      supabaseAdmin,
      data.updates.map((u) => u.student_id),
      isMusyrif,
      assignedDorms,
    );
    const count = await upsertMutabaahCells(
      supabaseAdmin,
      ctx.userId,
      data.updates.map((u) => ({
        student_id: u.student_id,
        activity_id: u.activity_id,
        date: u.date,
        ...(u.status !== undefined ? { status: u.status } : {}),
        ...(u.assessment_status !== undefined ? { assessment_status: u.assessment_status } : {}),
        ...(u.notes !== undefined ? { notes: u.notes || null } : {}),
      })),
    );
    return { ok: true, count };
  });

/** 5. Mengambil data rekap dan analitik (Harian, Pekanan, Bulanan) */
export const getMutabaahSummary = createServerFn({ method: "GET" })
  .validator((data: unknown) =>
    z
      .object({
        view: z.enum(["hari", "pekan", "bulan"]).default("bulan"),
        anchorDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        dorm: z.string().optional(),
        studentId: z.string().optional(),
      })
      .parse(data),
  )
  .middleware([requireSupabaseAuth])
  .handler(async ({ context, data }) => {
    const ctx = context as Ctx;
    const { me, canManage, isMusyrif } = await getCurrentUserContext(ctx);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: dormRows } = await supabaseAdmin
      .from("dorms")
      .select("name")
      .order("name", { ascending: true });
    const availableDorms = (dormRows ?? []).map((d: any) => d.name);

    let selectedDorm = data.dorm || null;
    if (isMusyrif && me.dorm) {
      selectedDorm = me.dorm;
    }

    // Tentukan rentang tanggal
    const anchor = new Date(`${data.anchorDate}T00:00:00`);
    let startDate: string;
    let endDate: string;
    let daysList: string[] = [];

    const pad = (n: number) => String(n).padStart(2, "0");
    const toDateStr = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

    if (data.view === "hari") {
      startDate = data.anchorDate;
      endDate = data.anchorDate;
      daysList = [startDate];
    } else if (data.view === "pekan") {
      const dayOfWeek = (anchor.getDay() + 6) % 7; // 0 = Senin
      const mon = new Date(anchor);
      mon.setDate(anchor.getDate() - dayOfWeek);
      startDate = toDateStr(mon);

      for (let i = 0; i < 7; i++) {
        const cur = new Date(mon);
        cur.setDate(mon.getDate() + i);
        daysList.push(toDateStr(cur));
      }
      endDate = daysList[6] ?? startDate;
    } else {
      // Bulan
      const first = new Date(anchor.getFullYear(), anchor.getMonth(), 1);
      const last = new Date(anchor.getFullYear(), anchor.getMonth() + 1, 0);
      startDate = toDateStr(first);
      endDate = toDateStr(last);

      for (let d = 1; d <= last.getDate(); d++) {
        daysList.push(toDateStr(new Date(anchor.getFullYear(), anchor.getMonth(), d)));
      }
    }

    // Ambil santri yang sesuai filter
    let sQuery = supabaseAdmin
      .from("profiles")
      .select("id,name,display_name,nis_nip,dorm,class,avatar")
      .eq("account_type", "santri")
      .eq("status", "Aktif")
      .order("name", { ascending: true });

    if (selectedDorm) sQuery = sQuery.eq("dorm", selectedDorm);
    if (data.studentId) sQuery = sQuery.eq("id", data.studentId);

    const { data: students } = await sQuery;
    const studentList = students ?? [];
    const studentIds = studentList.map((s: any) => s.id);

    // Ambil kegiatan
    const allActivities = await ensureActivities(supabaseAdmin);
    const activities = allActivities.filter((a) => a.is_active);

    // Ambil catatan pada rentang tanggal
    let records: any[] = [];
    if (studentIds.length > 0) {
      for (let from = 0; ;) {
        const { data: page, error } = await (supabaseAdmin.from("mutabaah_records" as any) as any)
          .select("id,student_id,activity_id,date,status,assessment_status")
          .in("student_id", studentIds).gte("date", startDate).lte("date", endDate)
          .order("id").range(from, from + 999);
        if (error) throw new Error(error.message);
        if (!page?.length) break;
        records.push(...page);
        from += page.length;
      }
    }
    const { readMutabaahTotals } = await import("./mutabaah-totals.server");
    const totals = await readMutabaahTotals(supabaseAdmin, studentIds, startDate, endDate);
    const countFor = (dimension: string, key?: string) => {
      const row = (totals ?? []).find((r: any) => r.dimension === dimension &&
        (!key || (dimension === "student" ? r.student_id : dimension === "activity" ? r.activity_id : r.day) === key));
      const expected = Number(row?.expected ?? 0), completed = Number(row?.completed ?? 0);
      return { expected, completed, percentage: expected ? Math.round(completed / expected * 100) : null };
    };

    // Hitung statistik
    const overallCompliance = countFor("overall").percentage;

    // Per-santri compliance
    const studentStats = studentList.map((s: any) => {
      const { expected: sExpected, completed: sCompleted, percentage: pct } = countFor("student", s.id);
      return {
        id: s.id,
        name: s.name,
        display_name: s.display_name,
        dorm: s.dorm,
        completed: sCompleted,
        expected: sExpected,
        percentage: pct,
      };
    });
    studentStats.sort((a, b) => (b.percentage ?? -1) - (a.percentage ?? -1));

    // Per-activity compliance
    const activityStats = activities.map((act) => {
      const { expected: aExpected, completed: aCompleted, percentage: pct } = countFor("activity", act.id);
      return {
        id: act.id,
        title: act.title,
        category: act.category,
        order_index: act.order_index,
        completed: aCompleted,
        expected: aExpected,
        percentage: pct,
      };
    });

    // Tren harian untuk Recharts (Line Chart)
    const trendData = daysList.map((d) => {
      const dayDate = new Date(`${d}T00:00:00`);
      const { completed: dayCompleted, percentage: pct } = countFor("day", d);
      return {
        date: d,
        dayNum: dayDate.getDate(),
        label: `${dayDate.getDate()} ${dayDate.toLocaleDateString("id-ID", { month: "short" })}`,
        compliance: pct,
        completed: dayCompleted,
      };
    });

    // Matriks bulanan (untuk format fisik santri terpilih)
    const targetStudentId = data.studentId || (studentList[0]?.id as string | undefined);
    const targetStudent = studentList.find((s: any) => s.id === targetStudentId) ?? null;

    // Matriks: activity_id -> { [dayOfMonth: number]: boolean }
    const matrixGrid: Record<string, Record<number, boolean>> = {};
    for (const act of activities) {
      matrixGrid[act.id] = {};
    }

    if (targetStudentId) {
      const targetRecords = records.filter((r) => r.student_id === targetStudentId && mutabaahAssessment(r) === "completed");
      for (const r of targetRecords) {
        const parts = r.date.split("-");
        const dayNum = Number(parts[2] ?? 1);
        const targetAct = matrixGrid[r.activity_id];
        if (targetAct) {
          targetAct[dayNum] = true;
        }
      }
    }

    return {
      view: data.view,
      anchorDate: data.anchorDate,
      startDate,
      endDate,
      daysList,
      selectedDorm,
      availableDorms,
      overallCompliance,
      totalStudents: studentList.length,
      activities,
      students: studentList,
      studentStats,
      activityStats,
      trendData,
      targetStudent,
      matrixGrid,
      matrixStats: (totals ?? []).filter((r: any) => r.dimension === "student_activity" && r.student_id === targetStudentId).map((r: any) => ({ activity_id: r.activity_id as string, completed: Number(r.completed), expected: Number(r.expected), percentage: Number(r.expected) ? Math.round(Number(r.completed) / Number(r.expected) * 100) : null })),
      canChangeDorm: canManage,
    };
  });

/** 6. Mengambil mutaba'ah pribadi untuk akun santri */
export const getMyMutabaah = createServerFn({ method: "GET" })
  .validator((data: unknown) =>
    z
      .object({
        monthDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      })
      .parse(data),
  )
  .middleware([requireSupabaseAuth])
  .handler(async ({ context, data }) => {
    const ctx = context as Ctx;
    const { me } = await getCurrentUserContext(ctx);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const anchor = new Date(`${data.monthDate}T00:00:00`);
    const first = new Date(anchor.getFullYear(), anchor.getMonth(), 1);
    const last = new Date(anchor.getFullYear(), anchor.getMonth() + 1, 0);

    const pad = (n: number) => String(n).padStart(2, "0");
    const toDateStr = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

    const startDate = toDateStr(first);
    const endDate = toDateStr(last);
    const today = toDateStr(new Date());

    const allActivities = await ensureActivities(supabaseAdmin);
    const activities = allActivities.filter((a) => a.is_active);

    const recList: any[] = [];
    for (let from = 0; ;) {
      const { data: page, error } = await (supabaseAdmin.from("mutabaah_records" as any) as any)
        .select("id,activity_id,date,status,notes,assessment_status")
        .eq("student_id", ctx.userId).gte("date", startDate).lte("date", endDate)
        .order("id").range(from, from + 999);
      if (error) throw new Error(error.message);
      if (!page?.length) break;
      recList.push(...page); from += page.length;
    }
    const { readMutabaahTotals } = await import("./mutabaah-totals.server");
    const totals = await readMutabaahTotals(supabaseAdmin, [ctx.userId], startDate, endDate);
    const todayCount = (totals ?? []).find((r: any) => r.dimension === "day" && r.day === today);
    const monthCount = (totals ?? []).find((r: any) => r.dimension === "overall");
    const todayCompleted = Number(todayCount?.completed ?? 0), todayTotal = Number(todayCount?.expected ?? 0);
    const todayPct = todayTotal ? Math.round(todayCompleted / todayTotal * 100) : null;

    // Matriks bulanan santri: activity_id -> [dayNum] -> boolean
    const matrix: Record<string, Record<number, boolean>> = {};
    for (const act of activities) {
      matrix[act.id] = {};
    }
    for (const r of recList) {
      if (mutabaahAssessment(r) === "completed") {
        const parts = r.date.split("-");
        const dayNum = Number(parts[2] ?? 1);
        const targetAct = matrix[r.activity_id];
        if (targetAct) {
          targetAct[dayNum] = true;
        }
      }
    }

    // Skor bulanan
    const daysInMonth = last.getDate();
    const totalExpected = Number(monthCount?.expected ?? 0);
    const totalCompleted = Number(monthCount?.completed ?? 0);
    const monthPct = totalExpected ? Math.round(totalCompleted / totalExpected * 100) : null;

    return {
      student: me,
      monthDate: data.monthDate,
      daysInMonth,
      today,
      todayCompleted,
      todayTotal,
      todayPct,
      monthPct,
      activityStats: (totals ?? []).filter((r: any) => r.dimension === "activity").map((r: any) => ({ activity_id: r.activity_id as string, completed: Number(r.completed), expected: Number(r.expected), percentage: Number(r.expected) ? Math.round(Number(r.completed) / Number(r.expected) * 100) : null })),
      activities,
      matrix,
    };
  });
