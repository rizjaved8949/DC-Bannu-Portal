export function registerFixture(data: Record<string, unknown> = {}) {
  const schools = Number(data["schools"] ?? 0),
    hospitals = Number(data["hospitals"] ?? 0);
  return {
    rows: [],
    total: schools + hospitals,
    page: 1,
    page_size: 10,
    facets: { sub_division: ["Mirali"], tehsil: [], category: [] },
    snapshot: {
      total: schools + hospitals,
      schools,
      hospitals,
      functional: data["operational"] ?? 0,
      nonfunctional: 0,
      closed: 0,
      students: data["students"] ?? null,
      teachers: data["teachers"] ?? null,
      student_records: data["student_records"] ?? 0,
      teacher_records: 0,
      coordinates: 0,
      staff_profiles: data["staff_profiles"] ?? data["named_staff"] ?? 0,
      staff_source_rows: data["staff_source_rows"] ?? data["named_staff"] ?? 0,
      repeated_staff_rows: 0,
      groups: ((data["areas"] as { name: string; total: number }[]) ?? []).map((area) => ({
        dimension: "sub_division",
        name: area.name,
        total: area.total,
      })),
      posts: [],
      services: [],
    },
  };
}
