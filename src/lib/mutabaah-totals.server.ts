/** Agregasi SQL dengan paging sampai habis, termasuk jika batas respons kurang dari 1.000. */
export async function readMutabaahTotals(client: any, studentIds: string[], fromDate: string, toDate: string): Promise<{ dimension: string; student_id: string | null; activity_id: string | null; day: string | null; completed: number; expected: number }[]> {
  const rows = [];
  for (let offset = 0; ;) {
    const { data, error } = await client.rpc("get_mutabaah_assessed_totals", {
      _student_ids: studentIds, _date_from: fromDate, _date_to: toDate,
    }).order("dimension").order("student_id").order("activity_id").order("day").range(offset, offset + 999);
    if (error) throw new Error("Akumulasi Mutaba'ah tidak dapat dimuat. Silakan coba lagi.");
    if (!data?.length) break;
    rows.push(...data);
    offset += data.length;
  }
  return rows;
}
