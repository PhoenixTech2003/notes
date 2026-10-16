import { format } from "date-fns";
import type { FieldRect, PdfTemplate, TemplateField } from "./types";

// Coordinates are measured from the printed PDF (points, top-left origin).
const rect = (page: number, x: number, y: number, width: number, height: number): FieldRect =>
  ({ page, x, y, width, height });

/** Handwriting just above a dotted line spanning `x`–`x1`, whose text box starts at `y`. */
const dots = (id: string, label: string, page: number, x: number, x1: number, y: number): TemplateField =>
  ({ kind: "text", id, label, rect: rect(page, x, y - 3, x1 - x, 12), anyCase: true });
/** An empty cell of the particulars table. */
const cell = (id: string, label: string, x: number, x1: number, y: number, y1: number): TemplateField =>
  ({ kind: "text", id, label, rect: rect(1, x + 1, y + 0.5, x1 - x - 1.5, y1 - y - 1), anyCase: true });
/** Signing space above a dotted signature line. */
const signature = (id: string, label: string, page: number, x: number, x1: number, y: number, height: number): TemplateField =>
  ({ kind: "signature", id, label, rect: rect(page, x, y, x1 - x, height) });

// Particulars table grid.
const COLUMNS = [71.3, 227.2, 390.2, 546.1];

/** Ripple Africa — Terms and Conditions of Employment (Specific Task). */
export const rippleAfricaContract: PdfTemplate = {
  kind: "pdf",
  key: "ripple-africa-contract",
  name: "Employment Contract",
  description:
    "Ripple Africa terms and conditions of employment for a specific task. Fill in the three-page contract and download it as a PDF.",
  // e.g. "5-oct-2026 -Ripple-Africa-Contract"
  title: (date) => `${format(date, "d-MMM-yyyy").toLowerCase()} -Ripple-Africa-Contract`,
  pdf: "/templates/ripple-africa-contract/form.pdf",
  pageSize: { width: 595.304, height: 841.89 },
  pages: [
    { src: "/templates/ripple-africa-contract/page-1.png", width: 1654, height: 2339 },
    { src: "/templates/ripple-africa-contract/page-2.png", width: 1654, height: 2339 },
    { src: "/templates/ripple-africa-contract/page-3.png", width: 1654, height: 2339 },
  ],
  fields: [
    dots("employee", "Employee", 1, 71.5, 212.1, 139.1),
    dots("job", "Position (Job)", 1, 360.7, 477.9, 139.1),

    // 1. Particulars of Employee
    cell("name", "Name", COLUMNS[0], COLUMNS[1], 204.8, 216.7),
    cell("village", "Village", COLUMNS[1], COLUMNS[2], 204.8, 216.7),
    cell("traditionalAuthority", "T/A", COLUMNS[2], COLUMNS[3], 204.8, 216.7),
    cell("district", "District", COLUMNS[0], COLUMNS[1], 230.8, 244.4),
    cell("dateOfBirth", "Date of birth", COLUMNS[1], COLUMNS[2], 230.8, 244.4),
    cell("nationalId", "National ID number", COLUMNS[2], COLUMNS[3], 230.8, 244.4),

    dots("startDate", "Start date", 1, 287.9, 361.2, 273.3),
    dots("office", "Managing office", 1, 295.1, 385.9, 336.2),
    dots("project", "Project", 1, 298.7, 430.7, 369.6),
    dots("salary", "Gross monthly salary (K)", 1, 243.5, 312.7, 533.8),

    // Signatures
    signature("employerSignature", "Employer signature", 2, 84, 277.3, 664, 31),
    signature("employeeSignature", "Employee signature", 2, 353.4, 546.6, 664, 31),
    dots("employerName", "Employer: name", 2, 68, 275.9, 716.2),
    dots("employeeName", "Employee: name", 2, 337.4, 545.3, 716.2),
    dots("employerPosition", "Employer: position", 2, 77.4, 277, 750.2),
    dots("employeePosition", "Employee: position", 2, 347.3, 546.7, 750.2),
    dots("employerDate", "Employer: date", 3, 62.6, 276, 60.6),
    dots("employeeDate", "Employee: date", 3, 331.9, 545.4, 60.6),

    // Employee Handbook confirmation
    signature("handbookSignature", "Handbook confirmation: employee signature", 3, 142.3, 264.6, 106, 29),
    dots("handbookDate", "Handbook confirmation: date", 3, 317.8, 531.2, 121.5),
  ],
};
