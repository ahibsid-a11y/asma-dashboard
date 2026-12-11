import { z } from "zod";

/** Only the catalog threshold changes; assignments and saved grades stay untouched. */
export function subjectKkmUpdate(id: string, value: string) {
  const kkm = z.coerce.number().int().min(50).max(100).parse(value);
  return { action: "update" as const, id: z.string().min(1).parse(id), kkm };
}