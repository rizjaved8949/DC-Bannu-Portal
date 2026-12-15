/** Labels for government register fields. Unrecognized supplied fields remain visible. */
export const sourceFieldLabels: Record<string, string> = {
  source: "Source register section",
  serial: "Source row",
  emis: "EMIS code",
  code: "Facility code",
  name: "Registered name",
  level: "School level",
  gender: "Gender in source",
  tehsil: "Tehsil",
  tehsilStated: "Tehsil explicitly stated in source",
  village: "Village",
  status: "Register status",
  statusText: "Status wording in source",
  reason: "Reason / explanation",
  students: "Students enrolled",
  teachers: "Teachers on register",
  principal: "Principal / head",
  lat: "Latitude",
  lng: "Longitude",
  deoRemark: "Education office remarks",
  type: "Standard facility category",
  typeText: "Category wording in source",
  subDivision: "Sub-division",
  unionCouncil: "Union council",
  closureCause: "Closure category",
  remarks: "Remarks",
  doctorsSanctioned: "Doctor posts sanctioned",
  doctorsFilled: "Doctor posts filled",
  paramedicsSanctioned: "Paramedic posts sanctioned",
  paramedicsFilled: "Paramedic posts filled",
  supportSanctioned: "Support posts sanctioned",
  supportFilled: "Support posts filled",
  opd: "Outpatient service",
  emergency: "Emergency service",
  labourRoom: "Labour room",
  laboratory: "Laboratory",
  epi: "Immunization",
  functionalRemarks: "Service remarks",
  closedSince: "Closed since",
  securityIssue: "Security issue",
  staffStatus: "Staff status",
  buildingStatus: "Building status",
  facilityCode: "Facility code in HR source",
  facilitySerial: "Matched facility source row",
  facilityName: "Registered institution",
  sourceFacilityName: "Institution wording in HR source",
  designation: "Designation",
  contact: "Contact",
  reportsTo: "Reports to",
  jurisdiction: "Jurisdiction",
  jobDescription: "Job description",
};
export function sourceFieldLabel(key: string) {
  return (
    sourceFieldLabels[key] ??
    key
      .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
      .replaceAll("_", " ")
      .replace(/^./, (letter) => letter.toUpperCase())
  );
}
export function sourceFieldValue(key: string, value: unknown): string {
  if (value === null || value === undefined || value === "") return "Not supplied";
  if (key === "gender" || key === "source") {
    if (value === "Boys" || value === "male") return "Male";
    if (value === "Girls" || value === "female") return "Female";
  }
  if (typeof value === "boolean")
    return key === "tehsilStated"
      ? value
        ? "Yes"
        : "No — location wording retained below"
      : value
        ? "Available"
        : "Not available";
  if (typeof value === "number")
    return key === "lat" || key === "lng"
      ? String(value)
      : value.toLocaleString("en-GB", { maximumFractionDigits: 20 });
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
}
