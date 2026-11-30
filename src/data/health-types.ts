/** Shapes of the North Waziristan health rows taken from the DHO source files. */

export type SubDivision = "Miranshah" | "Mirali" | "Razmak";
export const SUB_DIVISIONS: SubDivision[] = ["Miranshah", "Mirali", "Razmak"];

/** Tehsil names as the DHO and DEO files spell them, after normalisation. */
export type NwTehsil =
  | "Miranshah"
  | "Ghulam Khan"
  | "Datta Khel"
  | "Shawal"
  | "Mirali"
  | "Spinwam"
  | "Shewa"
  | "Razmak"
  | "Dossali"
  | "Garyum";

/** Which tehsils each sub-division covers, per the DHO's sub-division sheets. */
export const SUB_DIVISION_OF_TEHSIL: Record<NwTehsil, SubDivision> = {
  Miranshah: "Miranshah",
  "Ghulam Khan": "Miranshah",
  "Datta Khel": "Miranshah",
  Shawal: "Miranshah",
  Mirali: "Mirali",
  Spinwam: "Mirali",
  Shewa: "Mirali",
  Razmak: "Razmak",
  Dossali: "Razmak",
  Garyum: "Razmak",
};

export const TEHSILS_OF_SUB_DIVISION: Record<SubDivision, NwTehsil[]> = {
  Miranshah: ["Miranshah", "Ghulam Khan", "Datta Khel", "Shawal"],
  Mirali: ["Mirali", "Spinwam", "Shewa"],
  Razmak: ["Razmak", "Dossali", "Garyum"],
};

/**
 * Health facility category as the DHO register writes it.
 * DHQ district headquarters hospital · THQ tehsil headquarters hospital ·
 * Type D Type D hospital · CH civil hospital · RHC rural health centre ·
 * BHU basic health unit · CHC civil health centre · MCH mother and child
 * health centre · CD civil dispensary · L/S labour suit.
 */
export type HealthCategory =
  "DHQ" | "THQ" | "Type D" | "CH" | "RHC" | "BHU" | "CHC" | "MCH" | "CD" | "L/S";

export const HEALTH_CATEGORY_LABEL: Record<HealthCategory, string> = {
  DHQ: "District headquarters hospital",
  THQ: "Tehsil headquarters hospital",
  "Type D": "Type D hospital",
  CH: "Civil hospital",
  RHC: "Rural health centre",
  BHU: "Basic health unit",
  CHC: "Civil health centre",
  MCH: "Mother and child health centre",
  CD: "Civil dispensary",
  "L/S": "Labour suit",
};

/** Mother and child health centres and labour suits are run by the female section. */
export const FEMALE_SECTION_CATEGORIES: HealthCategory[] = ["MCH", "L/S"];

/** One facility of the DHO North Waziristan register. */
export interface HealthSourceRecord {
  /** Position in the combined register, assigned by the build script. */
  serial: number;
  /** Six-digit facility code, or null where the register says "Not Given". */
  code: string | null;
  name: string;
  /** null for three facilities registered under a person's name with no category. */
  type: HealthCategory | null;
  /** The "Category / Type" cell exactly as written, where the sheet has one. */
  typeText: string | null;
  subDivision: SubDivision;
  tehsil: NwTehsil;
  unionCouncil: string | null;
  status: "Functional" | "Non-functional";
  /** Why it is closed: by security, or for another reason the register states. */
  closureCause: "Security" | "Other" | null;
  /** Reason cell from the sub-division sheet (staff, salaries, damage, dispute). */
  reason: string | null;
  remarks: string | null;

  /** Sanctioned and filled posts, from "1. Functional". null where not given. */
  doctorsSanctioned: number | null;
  doctorsFilled: number | null;
  paramedicsSanctioned: number | null;
  paramedicsFilled: number | null;
  supportSanctioned: number | null;
  supportFilled: number | null;

  /** Service availability, from "1. Functional". null where not given. */
  opd: boolean | null;
  emergency: boolean | null;
  labourRoom: boolean | null;
  laboratory: boolean | null;
  epi: boolean | null;
  functionalRemarks: string | null;

  /** Closure details, from "2. NonFunc-Security". */
  closedSince: string | null;
  securityIssue: string | null;
  staffStatus: string | null;
  buildingStatus: string | null;
}

/** One named staff member from a sub-division HR file. */
export interface HealthStaffRecord {
  serial: number;
  subDivision: SubDivision;
  /** Register code of the facility, or null where the register gives it no code. */
  facilityCode: string | null;
  /** serial of the matching HealthSourceRecord, or null when the name matched no row. */
  facilitySerial: number | null;
  /** Register name where matched, otherwise the HR file's own name. */
  facilityName: string;
  /** The facility name exactly as the HR file writes it. */
  sourceFacilityName: string;
  tehsil: NwTehsil | null;
  name: string;
  designation: string | null;
  contact: string | null;
  reportsTo: string | null;
  jurisdiction: string | null;
  jobDescription: string | null;
}

export const HEALTH_SOURCE_FILE_LABEL =
  "DHO North Waziristan health facility register (21 Oct 2026) and sub-division HR returns";
