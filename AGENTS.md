<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->

- Extracurricular save validation lives in the client-safe `ekskul.schema.ts`; edits update only explicitly supplied fields by existing ID, so repairs cannot reset unrelated saved values or linked records.
- Monthly extracurricular participation uses additive month keys on the existing enrollment and month-scoped bills; null month lists preserve legacy semester-wide attendance, and shared client-safe month helpers keep attendance and recaps consistent.
- Student academic reads use the authenticated client, class/year subject assignments, and explicit year/semester filters; shared assignment selection stays client-safe and never rewrites saved subject IDs or grades.
- Grade-sheet summary reads must use shared class-name variants for both legacy prefixed and current bare class names, so opening or autosaving a sheet cannot turn existing STS/SAS values into blanks.
- Academic report reads follow the same class/year assignments and semester-scoped TP grades as student scores; Dinas composition stays client-safe and preserves explicit PAI/local-content grades before considering component averages.
- Self-profile saves use a client-safe partial patch and transmit only changed fields; omitted fields must never become null, preventing unrelated unit assignments from being cleared.
- Teacher assessment autosaves use a coalescing serial queue with captured student/period payloads and await completion before navigation; additive forms reuse a stable record ID so typing cannot create duplicate records.
- Report signers use a student-scoped database RPC returning only names and NIY; homeroom follows class master assignments and leadership follows existing positions, so student reports do not require access to private staff profiles.
- Academic report competency text is derived client-safely from assessed TP descriptions, including combined Dinas subjects; never rewrite saved summaries or invent missing TP content for presentation changes.
- Report print margin boxes use non-empty blanks to suppress Chromium's automatic date/title/URL while a bottom-center page counter retains pagination; verify with browser headers enabled as well as disabled.
- Official report attendance comes from manual per-student semester summaries authorized by homeroom class assignments or leadership roles; field-level autosaves preserve other values, null means unfilled, and digital attendance remains separate comparison data.
- Homeroom report notes use the same student/period summary and authorization as manual attendance; note-only upserts preserve attendance and grades, and Dinas/Pondok render the saved individual note or an explicit empty state instead of shared sample text.
- KKM editing uses the existing authenticated subject update with only ID and KKM; invalidate academic and report caches without rewriting grades or class assignments.
- Pondok ranking uses a student-authorized aggregate RPC over assigned active class subjects and the chosen year/semester; return only the target total/top-ten competition rank, postpone incomplete class rankings, and never expose peer grades or rewrite scores.
- Every read, write and access rule keyed by a stored class name must match both prefixed and bare forms through the shared class-name helpers (`classNameVariants`, `classNameKey`, `storedClassName`, `findPlanForClass`, SQL `normalize_class_name`); renaming a class must never hide saved rows, block saves, or create an empty duplicate beside existing data.
- Mutaba'ah cell writes upsert only the supplied columns (tick and note are grouped separately) and bulk clears set the tick to false instead of deleting rows, so ticking, clearing or Excel import can never erase a saved uzur/sakit note; monthly reads page through all rows.
- Mutabaah uses additive explicit assessment states; only completed/missed enter the denominator, not-held/excused/unassessed are excluded, and legacy unticked rows without a status count as missed (owner decision) while cells with no row stay unassessed, in both the client helper and SQL totals; the range tool may fill legacy blanks without confirmation. Shared SQL totals preserve RLS and are fully paged; Kesantrian letters are composed client-safely from assessed counts, with no grade when no opportunities are assessed.
