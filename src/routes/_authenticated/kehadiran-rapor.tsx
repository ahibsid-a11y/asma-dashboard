import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import {
  AlertCircle,
  CheckCircle2,
  ClipboardCheck,
  Loader2,
  MessageSquareText,
  RefreshCw,
  Users,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { AppShell } from "@/components/app-shell";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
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
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { useAutosaveQueue } from "@/hooks/use-autosave-queue";
import { useCurrentProfile } from "@/hooks/use-current-profile";
import {
  getReportAttendanceWorkspace,
  saveReportAttendanceValue,
  saveReportHomeroomNote,
} from "@/lib/report-attendance.functions";
import {
  HOMEROOM_NOTE_MAX_LENGTH,
  isReportAttendanceComplete,
  normalizeHomeroomNote,
  parseReportAttendanceInput,
  type ReportAttendanceCounts,
  type ReportAttendanceField,
} from "@/lib/report-attendance";

export const Route = createFileRoute("/_authenticated/kehadiran-rapor")({
  head: () => ({
    meta: [
      { title: "Kehadiran Rapor | SIM-AHIBS" },
      {
        name: "description",
        content: "Input manual rekap kehadiran dan catatan wali kelas untuk setiap murid pada rapor SMPIT Putra Al-Hanif.",
      },
      { property: "og:title", content: "Kehadiran Rapor | SIM-AHIBS" },
      {
        property: "og:description",
        content: "Rekap kehadiran dan catatan individual per semester yang diisi wali kelas dan langsung digunakan pada rapor murid.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: ReportAttendancePage,
});

const FIELDS: { key: ReportAttendanceField; label: string }[] = [
  { key: "sakit", label: "Sakit" },
  { key: "izin", label: "Izin" },
  { key: "alpa", label: "Alfa" },
];

function ReportAttendancePage() {
  const profileQuery = useCurrentProfile();
  const accountType = profileQuery.data?.account_type ?? null;
  const queryClient = useQueryClient();
  const fetchWorkspace = useServerFn(getReportAttendanceWorkspace);
  const saveValue = useServerFn(saveReportAttendanceValue);
  const saveNote = useServerFn(saveReportHomeroomNote);

  const [selectedClass, setSelectedClass] = useState("");
  const [semester, setSemester] = useState("1");
  const [academicYear, setAcademicYear] = useState("2026/2027");
  const [localValues, setLocalValues] = useState<Record<string, ReportAttendanceCounts>>({});
  const [localNotes, setLocalNotes] = useState<Record<string, string>>({});
  const [noteStudentId, setNoteStudentId] = useState<string | null>(null);
  const valuesRef = useRef(localValues);
  const notesRef = useRef(localNotes);

  type SavePayload = {
    data: {
      student_id: string;
      class_name: string;
      academic_year: string;
      semester: "1" | "2";
    } & (
      | { field: ReportAttendanceField; value: number | null }
      | { note: string }
    );
  };
  const autosave = useAutosaveQueue<SavePayload>(async (payload) => {
    if ("field" in payload.data) {
      await saveValue(payload);
    } else {
      await saveNote(payload);
    }
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["report-card-pondok"] }),
      queryClient.invalidateQueries({ queryKey: ["report-card-dinas"] }),
      queryClient.invalidateQueries({ queryKey: ["report-card-kesantrian"] }),
    ]);
  });

  const workspaceQuery = useQuery({
    queryKey: ["report-attendance-workspace", selectedClass, semester, academicYear],
    queryFn: () =>
      fetchWorkspace({
        data: {
          class_name: selectedClass || undefined,
          semester: semester as "1" | "2",
          academic_year: academicYear,
        },
      }),
    enabled: Boolean(profileQuery.data),
  });

  useEffect(() => {
    const data = workspaceQuery.data;
    if (!data || autosave.hasPending()) return;
    if (!selectedClass && data.selectedClass) {
      setSelectedClass(data.selectedClass);
      return;
    }
    const initial = Object.fromEntries(
      data.students.map((student: any) => [student.id, student.attendance]),
    ) as Record<string, ReportAttendanceCounts>;
    valuesRef.current = initial;
    setLocalValues(initial);
    const initialNotes = Object.fromEntries(
      data.students.map((student: any) => [student.id, student.homeroomNote ?? ""]),
    ) as Record<string, string>;
    notesRef.current = initialNotes;
    setLocalNotes(initialNotes);
    // Hanya menyegarkan isian setelah data kelas/periode benar-benar berubah.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workspaceQuery.data, selectedClass]);

  const changeFilter = async (setter: (value: string) => void, value: string) => {
    try {
      await autosave.flush();
      setter(value);
    } catch {
      // Isian dan pilihan periode tetap dipertahankan ketika penyimpanan gagal.
    }
  };

  const updateValue = (studentId: string, field: ReportAttendanceField, raw: string) => {
    const value = parseReportAttendanceInput(raw);
    if (value === undefined || !selectedClass) return;
    const current = valuesRef.current[studentId] ?? { sakit: null, izin: null, alpa: null };
    const next = { ...current, [field]: value };
    valuesRef.current = { ...valuesRef.current, [studentId]: next };
    setLocalValues(valuesRef.current);
    autosave.enqueue(`${studentId}:${field}`, {
      data: {
        student_id: studentId,
        class_name: selectedClass,
        academic_year: academicYear,
        semester: semester as "1" | "2",
        field,
        value,
      },
    });
  };

  const updateNote = (studentId: string, note: string) => {
    if (!selectedClass) return;
    notesRef.current = { ...notesRef.current, [studentId]: note };
    setLocalNotes(notesRef.current);
    autosave.enqueue(`note:${studentId}`, {
      data: {
        student_id: studentId,
        class_name: selectedClass,
        academic_year: academicYear,
        semester: semester as "1" | "2",
        note,
      },
    });
  };

  const students = workspaceQuery.data?.students ?? [];
  const noteStudent = students.find((student: any) => student.id === noteStudentId);
  const noteStudentName = noteStudent?.name || noteStudent?.display_name || "Murid";
  const currentNote = noteStudentId ? (localNotes[noteStudentId] ?? "") : "";
  const classOptions = workspaceQuery.data?.classes ?? [];
  const completeCount = students.filter((student: any) =>
    isReportAttendanceComplete(localValues[student.id] ?? student.attendance),
  ).length;
  const statusContent = {
    saved: { icon: CheckCircle2, label: "Semua perubahan tersimpan" },
    pending: { icon: ClipboardCheck, label: "Menunggu penyimpanan otomatis" },
    saving: { icon: Loader2, label: "Menyimpan perubahan…" },
    error: { icon: AlertCircle, label: "Ada perubahan yang belum tersimpan" },
  }[autosave.status];
  const StatusIcon = statusContent.icon;

  return (
    <AppShell accountType={accountType}>
      <div className="space-y-6">
        <div className="flex flex-col gap-4 border-b border-border pb-5 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="mb-1 text-xs font-bold uppercase text-accent">Presensi</p>
            <h1 className="text-2xl font-extrabold text-foreground">Kehadiran Rapor</h1>
            <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
              Isi jumlah hari Sakit, Izin, Alfa, dan catatan individual setiap murid. Data per semester ini menjadi acuan resmi pada rapor.
            </p>
          </div>
          <div className="flex items-center gap-2 text-sm text-muted-foreground" aria-live="polite">
            <StatusIcon className={autosave.status === "saving" ? "size-4 animate-spin" : "size-4"} />
            <span>{statusContent.label}</span>
          </div>
        </div>

        <Alert>
          <ClipboardCheck />
          <AlertTitle>Penyimpanan otomatis</AlertTitle>
          <AlertDescription>
            Kehadiran dan catatan tersimpan setelah Anda berhenti mengetik atau berpindah halaman. Kolom angka kosong berarti
            belum diisi; isi 0 jika murid memang tidak pernah tidak hadir. Catatan hanya diisi bila diperlukan untuk murid tersebut.
          </AlertDescription>
        </Alert>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Pilih kelas dan periode</CardTitle>
            <CardDescription>Data setiap semester disimpan terpisah dan tidak menimpa semester lainnya.</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="space-y-1.5">
              <Label htmlFor="report-attendance-class">Kelas</Label>
              <Select
                value={selectedClass}
                onValueChange={(value) => void changeFilter(setSelectedClass, value)}
                disabled={classOptions.length === 0}
              >
                <SelectTrigger id="report-attendance-class">
                  <SelectValue placeholder="Pilih kelas" />
                </SelectTrigger>
                <SelectContent>
                  {classOptions.map((name: string) => (
                    <SelectItem key={name} value={name}>{name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="report-attendance-semester">Semester</Label>
              <Select value={semester} onValueChange={(value) => void changeFilter(setSemester, value)}>
                <SelectTrigger id="report-attendance-semester"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="1">Semester 1 (Ganjil)</SelectItem>
                  <SelectItem value="2">Semester 2 (Genap)</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="report-attendance-year">Tahun Ajaran</Label>
              <Select value={academicYear} onValueChange={(value) => void changeFilter(setAcademicYear, value)}>
                <SelectTrigger id="report-attendance-year"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="2026/2027">2026/2027</SelectItem>
                  <SelectItem value="2025/2026">2025/2026</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="flex items-end">
              <Button
                type="button"
                variant="outline"
                className="w-full"
                disabled={workspaceQuery.isFetching}
                onClick={async () => {
                  try {
                    await autosave.flush();
                    await workspaceQuery.refetch();
                  } catch {
                    // Pesan kegagalan ditampilkan oleh status penyimpanan.
                  }
                }}
              >
                <RefreshCw className={workspaceQuery.isFetching ? "animate-spin" : ""} />
                Muat ulang
              </Button>
            </div>
          </CardContent>
        </Card>

        {profileQuery.isLoading || workspaceQuery.isLoading ? (
          <div className="flex items-center justify-center gap-2 rounded-lg border border-border bg-card p-12 text-muted-foreground">
            <Loader2 className="size-5 animate-spin" /> Memuat kelas dan rekap kehadiran…
          </div>
        ) : workspaceQuery.error ? (
          <Alert variant="destructive">
            <AlertCircle />
            <AlertTitle>Rekap belum dapat dimuat</AlertTitle>
            <AlertDescription>{workspaceQuery.error.message}</AlertDescription>
          </Alert>
        ) : classOptions.length === 0 ? (
          <Alert>
            <AlertCircle />
            <AlertTitle>Belum ada kelas yang dapat Anda isi</AlertTitle>
            <AlertDescription>
              Halaman ini tersedia untuk wali kelas pada kelas yang diampunya, Super Admin, Mudir, dan Kepala Sekolah.
              Penugasan wali kelas diatur melalui Manajemen Kelas.
            </AlertDescription>
          </Alert>
        ) : (
          <Card>
            <CardHeader className="gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <CardTitle className="text-base">Rekap {selectedClass}</CardTitle>
                <CardDescription>{students.length} murid aktif · {completeCount} rekap lengkap</CardDescription>
              </div>
              <Badge variant="secondary" className="w-fit gap-1.5">
                <Users /> {students.length - completeCount} belum lengkap
              </Badge>
            </CardHeader>
            <CardContent className="p-0">
              <div className="overflow-x-auto">
                <Table className="min-w-[900px]">
                  <TableHeader>
                    <TableRow>
                      <TableHead className="w-12 pl-6">No.</TableHead>
                      <TableHead>Murid</TableHead>
                      {FIELDS.map((field) => (
                        <TableHead key={field.key} className="w-32 text-center">{field.label}</TableHead>
                      ))}
                      <TableHead className="w-44 text-center">Catatan Wali Kelas</TableHead>
                      <TableHead className="w-36 pr-6 text-center">Status</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {students.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={7} className="p-10 text-center text-muted-foreground">
                          Belum ada murid aktif pada kelas ini.
                        </TableCell>
                      </TableRow>
                    ) : students.map((student: any, index: number) => {
                      const values = localValues[student.id] ?? student.attendance;
                      const complete = isReportAttendanceComplete(values);
                      return (
                        <TableRow key={student.id}>
                          <TableCell className="pl-6 text-muted-foreground">{index + 1}</TableCell>
                          <TableCell>
                            <div className="font-semibold text-foreground">{student.name || student.display_name || "Murid"}</div>
                            <div className="mt-0.5 text-xs text-muted-foreground">NISN/NIS: {student.nis_nip || "—"}</div>
                          </TableCell>
                          {FIELDS.map((field) => (
                            <TableCell key={field.key} className="px-3 py-2">
                              <Input
                                type="number"
                                inputMode="numeric"
                                min={0}
                                max={366}
                                step={1}
                                className="mx-auto w-24 text-center"
                                value={values?.[field.key] ?? ""}
                                aria-label={`${field.label} ${student.name || student.display_name || "murid"}`}
                                onChange={(event) => updateValue(student.id, field.key, event.target.value)}
                              />
                            </TableCell>
                          ))}
                          <TableCell className="px-3 text-center">
                            <Button
                              type="button"
                              size="sm"
                              variant={normalizeHomeroomNote(localNotes[student.id]) ? "secondary" : "outline"}
                              className="w-36"
                              aria-label={`Catatan wali kelas untuk ${student.name || student.display_name || "murid"}`}
                              onClick={() => setNoteStudentId(student.id)}
                            >
                              <MessageSquareText />
                              {normalizeHomeroomNote(localNotes[student.id]) ? "Ubah catatan" : "Isi catatan"}
                            </Button>
                          </TableCell>
                          <TableCell className="pr-6 text-center">
                            <Badge variant={complete ? "secondary" : "outline"}>
                              {complete ? "Lengkap" : "Belum lengkap"}
                            </Badge>
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
            </CardContent>
          </Card>
        )}

        <Dialog
          open={Boolean(noteStudent)}
          onOpenChange={(open) => {
            if (!open) {
              setNoteStudentId(null);
              void autosave.flush().catch(() => {});
            }
          }}
        >
          <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-xl">
            <DialogHeader>
              <DialogTitle>Catatan Wali Kelas</DialogTitle>
              <DialogDescription>
                Catatan khusus untuk {noteStudentName} pada Semester {semester} Tahun Ajaran {academicYear}.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-2">
              <Label htmlFor="homeroom-report-note">Catatan untuk {noteStudentName}</Label>
              <Textarea
                id="homeroom-report-note"
                rows={8}
                maxLength={HOMEROOM_NOTE_MAX_LENGTH}
                value={currentNote}
                placeholder="Tulis capaian, perkembangan, atau motivasi khusus untuk murid ini…"
                onChange={(event) => {
                  if (noteStudentId) updateNote(noteStudentId, event.target.value);
                }}
              />
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-xs text-muted-foreground">
                  {currentNote.length}/{HOMEROOM_NOTE_MAX_LENGTH} karakter · tersimpan otomatis
                </p>
                <Button
                  type="button"
                  onClick={async () => {
                    try {
                      await autosave.flush();
                      setNoteStudentId(null);
                    } catch {
                      // Jendela tetap terbuka agar catatan yang gagal tidak hilang.
                    }
                  }}
                >
                  Selesai
                </Button>
              </div>
            </div>
          </DialogContent>
        </Dialog>
      </div>
    </AppShell>
  );
}
