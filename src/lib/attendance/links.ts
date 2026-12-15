export const attendanceLink = (view: string, institution?: string | undefined, date?: string) =>
  "/?" +
  new URLSearchParams({
    view,
    ...(institution ? { institution } : {}),
    ...(date ? { day: date } : {}),
  });
export const formatAttendanceDate = (date: string) =>
  new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Karachi",
  }).format(new Date(date + "T00:00:00+05:00"));
export function reviewRangeStart(date: string, start: string) {
  const d = new Date(date + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() - 93);
  return [d.toISOString().slice(0, 10), start].sort().at(-1)!;
}
