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
