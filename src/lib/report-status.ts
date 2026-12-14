/** Shared presentation vocabulary, independent of preview records and state. */
export type ReportStatus =
  "draft" | "sent" | "received" | "pending" | "verified" | "rejected" | "none";
export const STATUS_LABEL: Record<ReportStatus, string> = {
  draft: "Draft",
  sent: "Sent",
  received: "Received",
  pending: "Pending verification",
  verified: "Verified",
  rejected: "Rejected",
  none: "No report",
};
