import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  HOMEROOM_NOTE_MAX_LENGTH,
  normalizeHomeroomNote,
  officialReportAttendance,
  type ReportAttendanceField,
} from "./report-attendance";

type Ctx = { supabase: any; userId: string };

const periodSchema = {
  academic_year: z.string().regex(/^\d{4}\/\d{4}$/, "Tahun ajaran tidak valid"),
  semester: z.enum(["1", "2"]),
};

export const getReportAttendanceWorkspace = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) =>
    z
      .object({
        class_name: z.string().trim().max(80).optional(),
        ...periodSchema,
      })
      .parse(input),
  )
  .middleware([requireSupabaseAuth])
  .handler(async ({ data, context }) => {
    const ctx = context as Ctx;
    const { data: classRows, error: classError } = await ctx.supabase
      .from("classes")
      .select("name,grade,homeroom_teacher_id")
      .order("grade", { ascending: true })
      .order("name", { ascending: true });
    if (classError) throw new Error("Daftar kelas belum dapat dimuat.");

    const allowedChecks = await Promise.all(
      (classRows ?? []).map(async (item: { name: string }) => {
        const { data: allowed, error } = await ctx.supabase.rpc("can_manage_report_attendance", {
          _actor: ctx.userId,
          _class_name: item.name,
        });
        if (error) throw new Error("Hak akses kelas belum dapat diperiksa.");
        return Boolean(allowed);
      }),
    );
    const classes = (classRows ?? []).filter((_: unknown, index: number) => allowedChecks[index]);
    const classNames = classes.map((item: { name: string }) => item.name) as string[];
    const selectedClass = data.class_name && classNames.includes(data.class_name)
      ? data.class_name
      : (classNames[0] ?? null);

    if (!selectedClass) {
      return { classes: classNames, selectedClass: null, students: [] };
    }

    const { classNameVariants } = await import("./curriculum-plan.server");
    const classVariants = classNameVariants(selectedClass);
    const [{ data: students, error: studentError }, { data: summaries, error: summaryError }] =
      await Promise.all([
        ctx.supabase
          .from("profiles")
          .select("id,name,display_name,nis_nip,class")
          .in("class", classVariants)
          .eq("account_type", "santri")
          .eq("status", "Aktif")
          .order("name", { ascending: true }),
        // Rekap lama bisa tersimpan dengan nama kelas sebelum diubah ("Kelas 7A" vs "7A").
        ctx.supabase
          .from("report_attendance_summaries")
          .select("student_id,sakit,izin,alpa,homeroom_note,updated_at")
          .in("class_name", classVariants)
          .eq("academic_year", data.academic_year)
          .eq("semester", data.semester),
      ]);
    if (studentError) throw new Error("Daftar murid belum dapat dimuat.");
    if (summaryError) throw new Error("Rekap kehadiran belum dapat dimuat.");

    const summaryByStudent = new Map<string, any>(
      (summaries ?? []).map((row: { student_id: string }) => [row.student_id, row]),
    );
    return {
      classes: classNames,
      selectedClass,
      students: (students ?? []).map((student: any) => {
        const saved = summaryByStudent.get(student.id);
        return {
          ...student,
          attendance: officialReportAttendance(saved),
          homeroomNote: saved?.homeroom_note ?? null,
          updated_at: saved?.updated_at ?? null,
        };
      }),
    };
  });

export const saveReportAttendanceValue = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) =>
    z
      .object({
        student_id: z.string().uuid("Murid tidak valid"),
        class_name: z.string().trim().min(1).max(80),
        field: z.enum(["sakit", "izin", "alpa"]),
        value: z.number().int().min(0).max(366).nullable(),
        ...periodSchema,
      })
      .parse(input),
  )
  .middleware([requireSupabaseAuth])
  .handler(async ({ data, context }) => {
    const ctx = context as Ctx;
    const { data: allowed, error: accessError } = await ctx.supabase.rpc(
      "can_write_report_attendance",
      {
        _actor: ctx.userId,
        _student_id: data.student_id,
        _class_name: data.class_name,
      },
    );
    if (accessError) throw new Error("Hak akses rekap belum dapat diperiksa.");
    if (!allowed) throw new Error("Anda hanya dapat mengisi rekap murid pada kelas yang Anda ampu.");

    const patch = {
      student_id: data.student_id,
      class_name: data.class_name,
      academic_year: data.academic_year,
      semester: data.semester,
      [data.field]: data.value,
      updated_by: ctx.userId,
    };
    const { data: saved, error } = await ctx.supabase
      .from("report_attendance_summaries")
      .upsert(patch, { onConflict: "student_id,academic_year,semester" })
      .select("student_id,sakit,izin,alpa,homeroom_note,updated_at")
      .single();
    if (error) throw new Error("Perubahan belum tersimpan. Silakan coba kembali.");

    return {
      student_id: saved.student_id as string,
      field: data.field as ReportAttendanceField,
      attendance: officialReportAttendance(saved),
      updated_at: saved.updated_at as string,
    };
  });

export const saveReportHomeroomNote = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) =>
    z
      .object({
        student_id: z.string().uuid("Murid tidak valid"),
        class_name: z.string().trim().min(1).max(80),
        note: z.string().max(HOMEROOM_NOTE_MAX_LENGTH, "Catatan maksimal 2.000 karakter"),
        ...periodSchema,
      })
      .parse(input),
  )
  .middleware([requireSupabaseAuth])
  .handler(async ({ data, context }) => {
    const ctx = context as Ctx;
    const { data: allowed, error: accessError } = await ctx.supabase.rpc(
      "can_write_report_attendance",
      {
        _actor: ctx.userId,
        _student_id: data.student_id,
        _class_name: data.class_name,
      },
    );
    if (accessError) throw new Error("Hak akses catatan belum dapat diperiksa.");
    if (!allowed) throw new Error("Anda hanya dapat mengisi catatan murid pada kelas yang Anda ampu.");

    const { data: saved, error } = await ctx.supabase
      .from("report_attendance_summaries")
      .upsert(
        {
          student_id: data.student_id,
          class_name: data.class_name,
          academic_year: data.academic_year,
          semester: data.semester,
          homeroom_note: normalizeHomeroomNote(data.note),
          updated_by: ctx.userId,
        },
        { onConflict: "student_id,academic_year,semester" },
      )
      .select("student_id,homeroom_note,updated_at")
      .single();
    if (error) throw new Error("Catatan belum tersimpan. Silakan coba kembali.");

    return {
      student_id: saved.student_id as string,
      homeroomNote: saved.homeroom_note as string | null,
      updated_at: saved.updated_at as string,
    };
  });
