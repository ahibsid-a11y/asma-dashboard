import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  CheckCheck,
  ChevronLeft,
  ChevronRight,
  Download,
  Eraser,
  FileText,
  Loader2,
  Upload,
  UserCheck,
} from "lucide-react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useAutosaveQueue } from "@/hooks/use-autosave-queue";
import {
  downloadMutabaahExcel,
  mutabaahCellKey,
  parseMutabaahSheets,
  readMutabaahWorkbook,
  type MutabaahImportResult,
} from "@/lib/mutabaah-excel";
import { ASSESSMENT_LABELS, MUTABAAH_ASSESSMENTS, assessmentPatch, mutabaahAssessment, summarizeMutabaah, type MutabaahAssessment } from "@/lib/mutabaah-assessment";
import { getMutabaahMonth, saveMutabaahCells } from "@/lib/mutabaah.functions";
import { planMutabaahRange } from "@/lib/mutabaah-range";

type CellWrite = {
  student_id: string;
  activity_id: string;
  date: string;
  status?: boolean;
  assessment_status?: MutabaahAssessment;
  notes?: string | null;
};
type MonthData = Awaited<ReturnType<typeof getMutabaahMonth>>;

const pad = (n: number) => String(n).padStart(2, "0");
const writeKey = (c: CellWrite) => `${c.student_id}|${c.activity_id}|${c.date}`;

function shiftMonth(month: string, offset: number) {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(y ?? 0, (m ?? 1) - 1 + offset, 1);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
}

const STATUS_TEXT = {
  saved: "Tersimpan otomatis",
  pending: "Menyimpan…",
  saving: "Menyimpan…",
  error: "Belum tersimpan",
} as const;

export function MutabaahStudentMonth() {
  const queryClient = useQueryClient();
  const fetchMonth = useServerFn(getMutabaahMonth);
  const saveCells = useServerFn(saveMutabaahCells);

  const today = useMemo(() => new Date(), []);
  const thisMonth = `${today.getFullYear()}-${pad(today.getMonth() + 1)}`;
  const [month, setMonth] = useState(thisMonth);
  const [dorm, setDorm] = useState("");
  const [studentId, setStudentId] = useState("");
  const [noteMode, setNoteMode] = useState(false);
  const [assessmentMode, setAssessmentMode] = useState(false);
  const [bulkState, setBulkState] = useState<MutabaahAssessment>("not_held");
  const [confirm, setConfirm] = useState<{ title: string; text: string; button?: string; run: () => void } | null>(null);
  const [rangeActivities, setRangeActivities] = useState<string[]>([]);
  const [rangeStart, setRangeStart] = useState("1");
  const [rangeEnd, setRangeEnd] = useState("1");
  const [rangeOverwrite, setRangeOverwrite] = useState(false);
  const [noteTarget, setNoteTarget] = useState<{ activityId: string; title: string; day: number } | null>(null);
  const [noteText, setNoteText] = useState("");
  const [importPreview, setImportPreview] = useState<MutabaahImportResult | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const queryKey = useMemo(() => ["mutabaah-month", month, dorm] as const, [month, dorm]);
  const monthQuery = useQuery({
    queryKey,
    queryFn: () => fetchMonth({ data: { month, ...(dorm ? { dorm } : {}) } }),
  });
  const sheet = monthQuery.data;
  const students = sheet?.students ?? [];
  const activities = sheet?.activities ?? [];
  const cells = sheet?.cells ?? {};
  const daysInMonth = sheet?.daysInMonth ?? 30;
  const currentDorm = sheet?.selectedDorm ?? dorm;
  const student = students.find((s) => s.id === studentId) ?? students[0];
  const studentIndex = student ? students.findIndex((s) => s.id === student.id) : -1;

  // Hari yang belum tiba tidak dapat diisi.
  const lastFillableDay =
    month < thisMonth ? daysInMonth : month === thisMonth ? Math.min(today.getDate(), daysInMonth) : 0;
  const days = useMemo(() => Array.from({ length: daysInMonth }, (_, i) => i + 1), [daysInMonth]);

  // Antrean simpan otomatis: perubahan digabung per sel, dikirim berurutan.
  const pendingRef = useRef(new Map<string, CellWrite>());
  const sent = useMemo(() => new WeakSet<CellWrite>(), []);
  const autosave = useAutosaveQueue<() => CellWrite[]>(async (drain) => {
    const batch = drain();
    try {
      for (let i = 0; i < batch.length; i += 500) {
        await saveCells({ data: { updates: batch.slice(i, i + 500) } });
        batch.slice(i, i + 500).forEach((c) => sent.add(c));
        void queryClient.invalidateQueries({ queryKey: ["report-card-kesantrian"] });
        void queryClient.invalidateQueries({ queryKey: ["mutabaah-summary"] });
        void queryClient.invalidateQueries({ queryKey: ["my-mutabaah"] });
        void queryClient.invalidateQueries({ queryKey: ["mutabaah-sheet"] });
      }
    } catch (error) {
      // Kembalikan yang belum terkirim tanpa menimpa perubahan yang lebih baru.
      for (const c of batch) {
        if (sent.has(c)) continue;
        const key = writeKey(c);
        pendingRef.current.set(key, { ...c, ...pendingRef.current.get(key) });
      }
      throw error;
    }
  });
  const drain = useMemo(
    () => () => {
      const batch = [...pendingRef.current.values()];
      pendingRef.current.clear();
      return batch;
    },
    [],
  );

  const apply = (writes: CellWrite[]) => {
    if (writes.length === 0) return;
    queryClient.setQueryData<MonthData>(queryKey, (prev) => {
      if (!prev) return prev;
      const next = { ...prev.cells };
      for (const w of writes) {
        const key = mutabaahCellKey(w.student_id, w.activity_id, Number(w.date.slice(8, 10)));
        const old = next[key];
        next[key] = {
          s: w.status ?? old?.s ?? false,
          n: w.notes !== undefined ? w.notes : (old?.n ?? null),
          a: w.assessment_status ?? (w.status !== undefined ? (w.status ? "completed" : "missed") : (old?.a ?? null)),
        };
      }
      return { ...prev, cells: next };
    });
    for (const w of writes) {
      const key = writeKey(w);
      pendingRef.current.set(key, { ...pendingRef.current.get(key), ...w });
    }
    autosave.enqueue("cells", drain);
  };

  // Simpan dulu sebelum berganti bulan/asrama agar tidak tertimpa data lama.
  const switchTo = async (run: () => void) => {
    try {
      await autosave.flush();
      run();
    } catch {
      /* pesan kesalahan sudah ditampilkan */
    }
  };

  useEffect(() => {
    if (autosave.status === "error") void queryClient.invalidateQueries({ queryKey: ["mutabaah-month"] });
  }, [autosave.status, queryClient]);

  const isChecked = (activityId: string, day: number) =>
    Boolean(student && mutabaahAssessment({ status: cells[mutabaahCellKey(student.id, activityId, day)]?.s, assessment_status: cells[mutabaahCellKey(student.id, activityId, day)]?.a }) === "completed");

  const bulk = (activityIds: string[], dayList: number[], status: boolean) => {
    if (!student) return;
    const writes: CellWrite[] = [];
    for (const activityId of activityIds) {
      for (const day of dayList) {
        const cell = cells[mutabaahCellKey(student.id, activityId, day)];
        const state = mutabaahAssessment({ status: cell?.s, assessment_status: cell?.a });
        if (day > lastFillableDay || state === "not_held" || state === "excused" || isChecked(activityId, day) === status) continue;
        writes.push({ student_id: student.id, activity_id: activityId, date: `${month}-${pad(day)}`, status });
      }
    }
    if (writes.length === 0) {
      toast.info(status ? "Semua sudah dicentang." : "Tidak ada centang yang perlu dihapus.");
      return;
    }
    apply(writes);
    toast.success(status ? `${writes.length} centang ditambahkan` : `${writes.length} centang dihapus`);
  };

  const askClear = (label: string, activityIds: string[], dayList: number[]) =>
    setConfirm({
      title: "Hapus centang?",
      text: `Centang ${label} untuk ${student?.name ?? "santri ini"} akan dihapus. Keterangan uzur/sakit tetap tersimpan.`,
      run: () => bulk(activityIds, dayList, false),
    });

  const allActivityIds = activities.map((a) => a.id);
  const fillableDays = days.filter((d) => d <= lastFillableDay);

  const stats = useMemo(() => {
    const rows = student ? activities.flatMap((a) => fillableDays.map((d) => {
      const cell = cells[mutabaahCellKey(student.id, a.id, d)];
      return { status: cell?.s, assessment_status: cell?.a };
    })) : [];
    return summarizeMutabaah(rows);
  }, [student, activities, cells, lastFillableDay]);

  const setAssessment = (activityIds: string[], dayList: number[], state: MutabaahAssessment) => {
    if (!student) return;
    apply(activityIds.flatMap((activityId) => dayList.filter((day) => day <= lastFillableDay).map((day) => ({
      student_id: student.id, activity_id: activityId, date: `${month}-${pad(day)}`, ...assessmentPatch(state),
    }))));
  };

  const applyRange = () => {
    if (!student) return;
    try {
      const plan = planMutabaahRange({ studentId: student.id, month,
        activityIds: rangeActivities.filter((id) => allActivityIds.includes(id)),
        start: Number(rangeStart), end: Number(rangeEnd), lastFillableDay,
        state: bulkState, overwrite: rangeOverwrite, cells });
      if (!plan.updates.length) {
        toast.info(`Tidak ada perubahan. ${plan.protectedCount} isian lama dilindungi.`);
        return;
      }
      const run = () => {
        apply(plan.updates);
        toast.success(`${plan.updates.length} status diterapkan. ${plan.protectedCount} isian lama dilindungi.`);
      };
      if (plan.replacedCount) setConfirm({ title: "Ganti status yang sudah diisi?", button: "Ya, ganti status",
        text: `${student.name}: ${plan.replacedCount} status lama akan diganti menjadi ${ASSESSMENT_LABELS[bulkState]} pada tanggal ${rangeStart}–${rangeEnd} ${monthLabel}. Keterangan sakit/izin/uzur tetap tersimpan.`, run });
      else run();
    } catch (error) { toast.error(error instanceof Error ? error.message : "Rentang tidak dapat diterapkan."); }
  };

  const openNote = (activityId: string, title: string, day: number) => {
    if (!student) return;
    setNoteTarget({ activityId, title, day });
    setNoteText(cells[mutabaahCellKey(student.id, activityId, day)]?.n ?? "");
  };

  const changeMonthlyNote = (value: string) => {
    setNoteText(value);
    if (!noteTarget || !student) return;
    apply([{ student_id: student.id, activity_id: noteTarget.activityId, date: `${month}-${pad(noteTarget.day)}`, notes: value.trim() || null }]);
  };

  // Keterangan tersimpan otomatis saat dialog ditutup.
  const closeNote = () => {
    if (noteTarget && student) {
      const previous = cells[mutabaahCellKey(student.id, noteTarget.activityId, noteTarget.day)]?.n ?? "";
      const next = noteText.trim();
      if (next !== previous) {
        apply([
          {
            student_id: student.id,
            activity_id: noteTarget.activityId,
            date: `${month}-${pad(noteTarget.day)}`,
            notes: next || null,
          },
        ]);
      }
    }
    setNoteTarget(null);
  };

  const handleExport = async () => {
    try {
      await autosave.flush();
    } catch {
      return;
    }
    const latest = queryClient.getQueryData<MonthData>(queryKey);
    if (!latest || latest.students.length === 0) return;
    downloadMutabaahExcel(month, latest.selectedDorm ?? "asrama", latest.students, latest.activities, latest.cells);
    toast.success(`Excel ${latest.students.length} santri diunduh`);
  };

  const handleImportFile = async (file: File | undefined) => {
    if (!file) return;
    try {
      const sheets = await readMutabaahWorkbook(file);
      const result = parseMutabaahSheets(sheets, { month, students, activities, cells });
      if (result.perStudent.length === 0 && result.warnings.length === 0) {
        toast.error("Berkas tidak berisi lembar Mutaba'ah. Gunakan berkas hasil Ekspor Excel.");
        return;
      }
      setImportPreview(result);
    } catch {
      toast.error("Berkas Excel tidak dapat dibaca.");
    } finally {
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const monthLabel = new Date(`${month}-01T00:00:00`).toLocaleDateString("id-ID", { month: "long", year: "numeric" });

  return (
    <div className="space-y-4">
      <Card className="border-border shadow-sm">
        <CardContent className="space-y-4 p-4 sm:p-5">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[auto_minmax(0,1fr)_minmax(0,1.4fr)]">
            <div className="space-y-1">
              <Label htmlFor="mutabaah-month" className="text-xs font-semibold text-muted-foreground">Bulan</Label>
              <div className="flex items-center gap-1">
                <Button variant="outline" size="icon" className="size-10 shrink-0" title="Bulan sebelumnya" aria-label="Bulan sebelumnya" onClick={() => void switchTo(() => setMonth(shiftMonth(month, -1)))}>
                  <ChevronLeft className="size-4" />
                </Button>
                <Input
                  id="mutabaah-month"
                  type="month"
                  value={month}
                  onChange={(e) => {
                    const value = e.target.value;
                    if (/^\d{4}-\d{2}$/.test(value)) void switchTo(() => setMonth(value));
                  }}
                  className="h-10 w-40 text-sm font-medium"
                />
                <Button variant="outline" size="icon" className="size-10 shrink-0" title="Bulan berikutnya" aria-label="Bulan berikutnya" onClick={() => void switchTo(() => setMonth(shiftMonth(month, 1)))}>
                  <ChevronRight className="size-4" />
                </Button>
              </div>
            </div>

            <div className="min-w-0 space-y-1">
              <Label htmlFor="mutabaah-month-dorm" className="text-xs font-semibold text-muted-foreground">Kamar / Asrama</Label>
              {sheet?.canChangeDorm ? (
                <Select value={currentDorm || ""} onValueChange={(v) => void switchTo(() => { setDorm(v); setStudentId(""); })}>
                  <SelectTrigger id="mutabaah-month-dorm" className="h-10 w-full font-semibold">
                    <SelectValue placeholder="Pilih Kamar" />
                  </SelectTrigger>
                  <SelectContent>
                    {(sheet?.availableDorms ?? []).map((d) => (
                      <SelectItem key={d} value={d}>{d}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              ) : (
                <div className="flex h-10 items-center">
                  <Badge variant="secondary" className="px-3 py-1.5 text-xs font-bold">{currentDorm || "Kamar Anda"}</Badge>
                </div>
              )}
            </div>

            <div className="min-w-0 space-y-1 sm:col-span-2 lg:col-span-1">
              <Label htmlFor="mutabaah-month-student" className="text-xs font-semibold text-muted-foreground">
                Santri {students.length > 0 && `(${studentIndex + 1} dari ${students.length})`}
              </Label>
              <div className="flex items-center gap-1">
                <Button variant="outline" size="icon" className="size-10 shrink-0" title="Santri sebelumnya" aria-label="Santri sebelumnya" disabled={studentIndex <= 0} onClick={() => setStudentId(students[studentIndex - 1]?.id ?? "")}>
                  <ChevronLeft className="size-4" />
                </Button>
                <Select value={student?.id ?? ""} onValueChange={setStudentId}>
                  <SelectTrigger id="mutabaah-month-student" className="h-10 min-w-0 flex-1 font-semibold">
                    <SelectValue placeholder="Pilih Santri" />
                  </SelectTrigger>
                  <SelectContent>
                    {students.map((s) => (
                      <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Button variant="outline" size="icon" className="size-10 shrink-0" title="Santri berikutnya" aria-label="Santri berikutnya" disabled={studentIndex < 0 || studentIndex >= students.length - 1} onClick={() => setStudentId(students[studentIndex + 1]?.id ?? "")}>
                  <ChevronRight className="size-4" />
                </Button>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 border-t border-border/60 pt-3">
            <Button size="sm" disabled={!student || lastFillableDay === 0} onClick={() => bulk(allActivityIds, fillableDays, true)}>
              <CheckCheck className="size-4" /> Centang Semua
            </Button>
            <Button size="sm" variant="outline" disabled={!student || lastFillableDay === 0} onClick={() => askClear(`seluruh kegiatan bulan ${monthLabel}`, allActivityIds, fillableDays)}>
              <Eraser className="size-4" /> Hapus Semua
            </Button>
            <Button size="sm" variant={noteMode ? "default" : "outline"} aria-pressed={noteMode} disabled={!student} onClick={() => { setNoteMode((v) => !v); setAssessmentMode(false); }}>
              <FileText className="size-4" /> {noteMode ? "Selesai Keterangan" : "Isi Keterangan"}
            </Button>
            <Button size="sm" variant={assessmentMode ? "default" : "outline"} aria-pressed={assessmentMode} disabled={!student} onClick={() => { setAssessmentMode((v) => !v); setNoteMode(false); }}>
              {assessmentMode ? "Selesai Status Kegiatan" : "Atur Status Kegiatan"}
            </Button>
            <div className="ml-auto flex flex-wrap items-center gap-2">
              <Button size="sm" variant="outline" disabled={students.length === 0} onClick={() => void handleExport()}>
                <Download className="size-4" /> Ekspor Excel
              </Button>
              <Button size="sm" variant="outline" disabled={students.length === 0} onClick={() => fileRef.current?.click()}>
                <Upload className="size-4" /> Impor Excel
              </Button>
              <input ref={fileRef} type="file" accept=".xlsx,.xls" className="hidden" aria-label="Berkas Excel Mutaba'ah" onChange={(e) => void handleImportFile(e.target.files?.[0])} />
            </div>
          </div>

          {assessmentMode && (
            <div className="space-y-2 rounded-lg border border-border bg-muted/40 p-3 text-xs">
              <p>Pilih status pada tiap tanggal. Tidak ada kegiatan dan Sakit / Izin / Uzur tidak mengurangi nilai. Isian kosong belum dinilai.</p>
              <div className="flex flex-wrap items-center gap-2">
                <label htmlFor="mutabaah-bulk-state">Status sekaligus</label>
                <select id="mutabaah-bulk-state" value={bulkState} onChange={(e) => setBulkState(e.target.value as MutabaahAssessment)} className="rounded border border-border bg-background p-2">
                  {MUTABAAH_ASSESSMENTS.map((state) => <option key={state} value={state}>{ASSESSMENT_LABELS[state]}</option>)}
                </select>
                <span>Tekan nomor tanggal untuk semua kegiatan hari itu, atau tombol Status di baris kegiatan untuk sebulan.</span>
              </div>
              <div className="space-y-3 border-t border-border pt-3">
                <p className="font-semibold text-foreground">Atur Status Rentang Tanggal</p>
                <p>Hanya untuk {student?.name ?? "santri yang dipilih"}, bulan {monthLabel}. Pilih kegiatan dan tanggal, lalu terapkan sekali.</p>
                <fieldset className="space-y-2">
                  <legend className="font-medium">Kegiatan yang diatur</legend>
                  <div className="flex flex-wrap gap-2">
                    <Button size="sm" variant="outline" onClick={() => setRangeActivities(allActivityIds)}>Pilih semua kegiatan</Button>
                    <Button size="sm" variant="outline" onClick={() => setRangeActivities([])}>Kosongkan pilihan kegiatan</Button>
                  </div>
                  <div className="grid max-h-48 gap-2 overflow-y-auto rounded border border-border bg-background p-2 sm:grid-cols-2">
                    {activities.map((activity) => <label key={activity.id} className="flex min-w-0 items-start gap-2">
                      <input type="checkbox" className="mt-0.5 size-4 shrink-0 accent-primary" checked={rangeActivities.includes(activity.id)} onChange={(e) => setRangeActivities((previous) => e.target.checked ? [...previous, activity.id] : previous.filter((id) => id !== activity.id))} />
                      <span className="min-w-0 break-words">{activity.title}</span>
                    </label>)}
                  </div>
                </fieldset>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1"><Label htmlFor="mutabaah-range-start">Tanggal mulai</Label><Input id="mutabaah-range-start" type="number" min={1} max={lastFillableDay} value={rangeStart} onChange={(e) => setRangeStart(e.target.value)} /></div>
                  <div className="space-y-1"><Label htmlFor="mutabaah-range-end">Tanggal akhir</Label><Input id="mutabaah-range-end" type="number" min={1} max={lastFillableDay} value={rangeEnd} onChange={(e) => setRangeEnd(e.target.value)} /></div>
                </div>
                <label className="flex items-start gap-2"><input type="checkbox" className="mt-0.5 size-4 shrink-0 accent-primary" checked={rangeOverwrite} onChange={(e) => setRangeOverwrite(e.target.checked)} /><span>Ganti juga status yang sudah diisi (memerlukan konfirmasi)</span></label>
                <p>Secara awal hanya isian belum dinilai yang berubah. Keterangan tetap disimpan. Tanggal setelah {lastFillableDay || "hari ini"} tidak dapat diisi.</p>
                <Button size="sm" disabled={!student || !rangeActivities.length || !lastFillableDay} onClick={applyRange}>Terapkan rentang tanggal</Button>
              </div>
            </div>
          )}
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
            <span>
              {noteMode
                ? "Mode keterangan: tekan kotak tanggal untuk menulis uzur/sakit."
                : "Tekan nomor tanggal atau tombol di tiap kegiatan untuk mencentang sekaligus."}
            </span>
            <span className="flex items-center gap-3">
              <span>
                Diikuti: <strong className="text-foreground">{stats.completed} / {stats.expected}</strong> ({stats.percentage === null ? "Belum dinilai" : `${stats.percentage}%`}) · Dikecualikan: {stats.excluded}
              </span>
              <span role="status" className={autosave.status === "error" ? "font-semibold text-destructive" : "font-medium"}>
                {STATUS_TEXT[autosave.status]}
              </span>
            </span>
          </div>
        </CardContent>
      </Card>

      {monthQuery.isLoading ? (
        <div className="flex min-h-[300px] items-center justify-center rounded-2xl border border-border bg-card p-12 text-muted-foreground">
          <Loader2 className="mr-2 size-5 animate-spin" />
          <span>Memuat mutaba'ah bulanan...</span>
        </div>
      ) : monthQuery.error ? (
        <div className="rounded-2xl border border-destructive/40 bg-card p-8 text-center">
          <p className="font-bold text-foreground">Data tidak dapat dimuat</p>
          <p className="mt-1 text-xs text-muted-foreground">{monthQuery.error.message}</p>
          <Button size="sm" className="mt-3" onClick={() => void monthQuery.refetch()}>Coba lagi</Button>
        </div>
      ) : !student ? (
        <div className="rounded-2xl border border-dashed border-border bg-card/60 p-12 text-center">
          <UserCheck className="mx-auto size-10 text-muted-foreground/60" />
          <p className="mt-3 font-bold text-foreground">Tidak ada santri di kamar ini</p>
          <p className="mt-1 text-xs text-muted-foreground">
            Pastikan santri telah diatur asrama/kamarnya pada menu Manajemen Anggota.
          </p>
        </div>
      ) : (
        <Card className="overflow-hidden border-border shadow-sm">
          <div className="border-b border-border px-4 py-3">
            <p className="font-bold text-foreground">{student.name}</p>
            <p className="text-xs text-muted-foreground">
              {[student.class, student.dorm, student.nis_nip].filter(Boolean).join(" · ")} — {monthLabel}
            </p>
          </div>
          <div className="relative overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead className="border-b border-border bg-muted">
                <tr>
                  <th className="sticky left-0 z-20 min-w-[150px] border-r border-border bg-muted p-2 text-left font-bold text-foreground sm:min-w-[220px]">
                    Kegiatan
                  </th>
                  <th className="border-r border-border p-1 text-center font-bold text-foreground">Semua</th>
                  {days.map((day) => {
                    const disabled = day > lastFillableDay;
                    const full = !disabled && activities.length > 0 && activities.every((a) => isChecked(a.id, day));
                    return (
                      <th key={day} className="border-r border-border p-0.5 text-center">
                        <button
                          type="button"
                          disabled={disabled}
                          onClick={() =>
                            assessmentMode ? setAssessment(allActivityIds, [day], bulkState) : full ? askClear(`tanggal ${day}`, allActivityIds, [day]) : bulk(allActivityIds, [day], true)
                          }
                          className={`h-7 w-7 rounded text-[11px] font-bold ${disabled ? "text-muted-foreground/40" : full ? "bg-emerald-500/20 text-emerald-700" : "text-foreground hover:bg-primary/10 hover:text-primary"}`}
                          title={disabled ? "Tanggal belum tiba" : full ? `Hapus semua centang tanggal ${day}` : `Centang semua kegiatan tanggal ${day}`}
                          aria-label={assessmentMode ? `Terapkan status tanggal ${day}` : full ? `Hapus semua centang tanggal ${day}` : `Centang semua kegiatan tanggal ${day}`}
                        >
                          {day}
                        </button>
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {activities.map((act, idx) => (
                  <tr key={act.id}>
                    <td className="sticky left-0 z-10 border-r border-border bg-card p-2">
                      <span className="font-semibold text-foreground">{idx + 1}. {act.title}</span>
                    </td>
                    <td className="border-r border-border p-1">
                      <div className="flex items-center justify-center gap-0.5">
                        {assessmentMode && <button type="button" disabled={lastFillableDay === 0} onClick={() => setAssessment([act.id], fillableDays, bulkState)} className="rounded border border-border p-1" aria-label={`Status ${act.title} sebulan`}>Status</button>}
                        <button type="button" disabled={lastFillableDay === 0} onClick={() => bulk([act.id], fillableDays, true)} className="rounded p-1 text-muted-foreground hover:bg-emerald-500/15 hover:text-emerald-600 disabled:opacity-40" title={`Centang ${act.title} sebulan`} aria-label={`Centang ${act.title} sebulan`}>
                          <CheckCheck className="size-4" />
                        </button>
                        <button type="button" disabled={lastFillableDay === 0} onClick={() => askClear(`"${act.title}" bulan ${monthLabel}`, [act.id], fillableDays)} className="rounded p-1 text-muted-foreground hover:bg-destructive/15 hover:text-destructive disabled:opacity-40" title={`Hapus centang ${act.title} sebulan`} aria-label={`Hapus centang ${act.title} sebulan`}>
                          <Eraser className="size-3.5" />
                        </button>
                      </div>
                    </td>
                    {days.map((day) => {
                      const cell = cells[mutabaahCellKey(student.id, act.id, day)];
                      const state = mutabaahAssessment({ status: cell?.s, assessment_status: cell?.a });
                      const checked = state === "completed";
                      const disabled = day > lastFillableDay;
                      const label = `${act.title} tanggal ${day}`;
                      return (
                        <td key={day} className={`border-r border-border p-0 text-center ${checked ? "bg-emerald-500/10" : cell?.n ? "bg-amber-500/15" : ""}`} title={`${ASSESSMENT_LABELS[state]}${cell?.n ? ` — ${cell.n}` : ""}`}>
                          {assessmentMode ? (
                            <select aria-label={`Status ${label}`} value={state} disabled={disabled} onChange={(e) => setAssessment([act.id], [day], e.target.value as MutabaahAssessment)} className="h-8 w-28 border-0 bg-background text-[10px] disabled:opacity-30">
                              {MUTABAAH_ASSESSMENTS.map((value) => <option key={value} value={value}>{ASSESSMENT_LABELS[value]}</option>)}
                            </select>
                          ) : noteMode ? (
                            <button type="button" disabled={disabled} onClick={() => openNote(act.id, act.title, day)} className="flex h-8 w-full min-w-8 items-center justify-center text-[11px] font-bold text-amber-700 disabled:opacity-30" aria-label={`Keterangan ${label}`}>
                              {cell?.n ? "K" : checked ? "✓" : "·"}
                            </button>
                          ) : (
                            <label className="flex h-8 min-w-8 cursor-pointer items-center justify-center gap-0.5">
                              {state !== "completed" && state !== "unassessed" && <span className="text-[9px]" aria-label={ASSESSMENT_LABELS[state]}>{state === "not_held" ? "T" : state === "excused" ? "U" : "×"}</span>}
                              <input
                                type="checkbox"
                                checked={checked}
                                disabled={disabled}
                                aria-label={label}
                                onChange={(e) =>
                                  apply([{ student_id: student.id, activity_id: act.id, date: `${month}-${pad(day)}`, status: e.target.checked }])
                                }
                                className="size-4 accent-primary disabled:opacity-30"
                              />
                            </label>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* Konfirmasi hapus centang */}
      <Dialog open={confirm !== null} onOpenChange={(o) => !o && setConfirm(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{confirm?.title}</DialogTitle>
            <DialogDescription>{confirm?.text}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirm(null)}>Batal</Button>
            <Button variant="destructive" onClick={() => { confirm?.run(); setConfirm(null); }}>{confirm?.button ?? "Ya, hapus centang"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Keterangan uzur/sakit — tersimpan otomatis saat ditutup */}
      <Dialog open={noteTarget !== null} onOpenChange={(o) => !o && closeNote()}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Keterangan Uzur / Sakit</DialogTitle>
            <DialogDescription>
              {student?.name} — {noteTarget?.title}, tanggal {noteTarget?.day} {monthLabel}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <Label htmlFor="mutabaah-month-note">Keterangan</Label>
            <Input id="mutabaah-month-note" maxLength={200} placeholder="Contoh: Sakit demam, Izin pulang" value={noteText} onChange={(e) => changeMonthlyNote(e.target.value)} autoFocus />
            <div className="flex flex-wrap gap-2">
              {["Sakit", "Izin Kepulangan", "Uzur Syar'i", "Piket Khusus"].map((quick) => (
                <button key={quick} type="button" onClick={() => changeMonthlyNote(quick)} className="rounded-md border border-border bg-muted/60 px-2 py-1 text-[11px] font-medium hover:bg-muted">
                  {quick}
                </button>
              ))}
            </div>
            <p className="text-xs text-muted-foreground">Keterangan tersimpan otomatis saat mengetik. Kosongkan untuk menghapus keterangan.</p>
          </div>
          <DialogFooter>
            <Button onClick={closeNote}>Selesai</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Pratinjau impor */}
      <Dialog open={importPreview !== null} onOpenChange={(o) => !o && setImportPreview(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Pratinjau Impor Mutaba'ah — {monthLabel}</DialogTitle>
            <DialogDescription>
              Isi "v" = diikuti, "-" = tidak diikuti, "T" = tidak ada kegiatan, "U" = sakit/izin/uzur, "?" = belum dinilai. Sel kosong tidak mengubah data.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 text-sm">
            <p className="font-semibold text-foreground">
              {importPreview?.changes.length ?? 0} perubahan dari {importPreview?.perStudent.length ?? 0} santri
            </p>
            {importPreview && importPreview.perStudent.length > 0 && (
              <div className="max-h-56 overflow-y-auto rounded-md border border-border">
                <table className="w-full text-xs">
                  <thead className="bg-muted">
                    <tr>
                      <th className="p-2 text-left">Santri</th>
                      <th className="p-2 text-center">Centang baru</th>
                      <th className="p-2 text-center">Tidak diikuti</th>
                      <th className="p-2 text-center">Dikecualikan / Belum dinilai</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {importPreview.perStudent.map((row) => (
                      <tr key={row.studentId}>
                        <td className="p-2">{row.name}</td>
                        <td className="p-2 text-center">{row.checked}</td>
                        <td className="p-2 text-center">{row.unchecked}</td>
                        <td className="p-2 text-center">{row.excluded ?? 0}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {importPreview && importPreview.warnings.length > 0 && (
              <ul className="list-disc space-y-1 rounded-md border border-amber-500/40 bg-amber-500/10 p-3 pl-7 text-xs text-foreground">
                {importPreview.warnings.slice(0, 8).map((w) => (
                  <li key={w}>{w}</li>
                ))}
                {importPreview.warnings.length > 8 && <li>dan {importPreview.warnings.length - 8} catatan lain.</li>}
              </ul>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setImportPreview(null)}>Batal</Button>
            <Button
              disabled={!importPreview || importPreview.changes.length === 0}
              onClick={() => {
                if (!importPreview) return;
                apply(importPreview.changes);
                toast.success(`${importPreview.changes.length} perubahan dari Excel disimpan`);
                setImportPreview(null);
              }}
            >
              Simpan {importPreview?.changes.length ?? 0} perubahan
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
