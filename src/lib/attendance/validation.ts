import type { AttendanceValue } from "./contracts";
export function attendanceValueIssue(value: AttendanceValue): string | null {
  if (
    ["absent", "leave", "holiday"].includes(value.status) &&
    (value.check_in || value.check_out || value.leaves_next_day)
  )
    return "Remove arrival and leaving times for this status.";
  if (value.leaves_next_day && (!value.check_in || !value.check_out))
    return "Enter both times for an overnight shift.";
  if (
    value.check_in &&
    value.check_out &&
    value.check_out < value.check_in &&
    !value.leaves_next_day
  )
    return "The leaving time is earlier than arrival. Choose “Leaving on the next day” for an overnight shift.";
  return null;
}
