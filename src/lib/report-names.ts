// Penulisan nama pada rapor: huruf besar hanya di awal kata. Hanya mengubah tampilan,
// nama yang tersimpan tidak pernah ditulis ulang.

const HONORIFICS: Record<string, string> = {
  ust: "Ust",
  ustadz: "Ustadz",
  ustadzah: "Ustadzah",
  h: "H",
  hj: "Hj",
  kh: "KH",
  dr: "Dr",
  drs: "Drs",
  dra: "Dra",
  ir: "Ir",
  prof: "Prof",
};

const LOWERCASE_WORDS = new Set(["bin", "binti"]);

const DEGREES: Record<string, string> = {
  SPD: "S.Pd.",
  SPDI: "S.Pd.I.",
  MPD: "M.Pd.",
  MPDI: "M.Pd.I.",
  LC: "Lc.",
  SAG: "S.Ag.",
  MAG: "M.Ag.",
  SE: "S.E.",
  SH: "S.H.",
  SHI: "S.H.I.",
  SKOM: "S.Kom.",
  SSI: "S.Si.",
  SSOS: "S.Sos.",
  SHUM: "S.Hum.",
  ST: "S.T.",
  MA: "M.A.",
  MM: "M.M.",
  MSI: "M.Si.",
  AMD: "A.Md.",
};

const hasLower = (value: string) => value !== value.toUpperCase();
const hasUpper = (value: string) => value !== value.toLowerCase();

function capitalize(part: string): string {
  return part.charAt(0).toUpperCase() + part.slice(1).toLowerCase();
}

function formatWord(word: string): string {
  const hadDot = word.endsWith(".");
  const bare = hadDot ? word.slice(0, -1) : word;
  const honorific = HONORIFICS[bare.toLowerCase()];
  if (honorific && (hadDot || bare.length > 1)) return honorific + (hadDot ? "." : "");
  // Ejaan campuran yang sengaja diketik (mis. gelar "S.Pd") dibiarkan apa adanya.
  if (hasLower(word) && hasUpper(word)) return word;
  if (LOWERCASE_WORDS.has(word.toLowerCase())) return word.toLowerCase();
  return word.split("-").map(capitalize).join("-");
}

function formatDegree(segment: string): string {
  if (hasLower(segment)) return segment;
  return DEGREES[segment.replace(/[.\s]/g, "")] ?? segment;
}

export function formatReportPersonName(name: string | null | undefined): string {
  const trimmed = (name ?? "").trim();
  if (!trimmed) return "";
  const [main = "", ...degrees] = trimmed.split(",").map((part) => part.trim());
  const formattedName = main.split(/\s+/).filter(Boolean).map(formatWord).join(" ");
  return [formattedName, ...degrees.filter(Boolean).map(formatDegree)].join(", ");
}

export function reportFooterText(input: {
  name: string | null | undefined;
  className: string | null | undefined;
  academicYear: string | null | undefined;
}): string {
  const className = (input.className ?? "").replace(/^kelas\s*/i, "").trim();
  return [
    formatReportPersonName(input.name),
    className ? `Kelas ${className}` : "",
    input.academicYear ? `Tahun Ajaran ${input.academicYear}` : "",
  ]
    .filter(Boolean)
    .join(" – ");
}

/** Teks aman untuk nilai `content` CSS. */
export function cssStringLiteral(text: string): string {
  return `"${text.replace(/[\\"]/g, "\\$&").replace(/[\r\n]+/g, " ")}"`;
}
