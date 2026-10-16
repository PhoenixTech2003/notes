import { format } from "date-fns";
import type { FieldRect, PdfTemplate, TemplateField } from "./types";

// Coordinates are measured from the printed PDF (points, top-left origin).
// Every character box on this form is 13.7pt square.
const CELL = 13.7;
const rect = (page: number, x: number, y: number, width: number, height: number): FieldRect =>
  ({ page, x, y, width, height });
const cellAt = (page: number, x: number, y: number) => rect(page, x, y, CELL, CELL);

/** A row of character boxes. */
const boxes = (id: string, label: string, page: number, x: number, y: number, cells: number, anyCase = false): TemplateField =>
  ({ kind: "text", id, label, rect: rect(page, x, y, cells * CELL, CELL), cells, anyCase });
/** Handwriting on a printed line whose baseline is at `y`. */
const line = (id: string, label: string, page: number, x: number, x1: number, y: number): TemplateField =>
  ({ kind: "text", id, label, rect: rect(page, x, y - 12, x1 - x, 12) });
const check = (id: string, label: string, page: number, x: number, y: number, width = CELL): TemplateField =>
  ({ kind: "check", id, label, rect: rect(page, x, y, width, CELL) });
const choice = (id: string, label: string, page: number, y: number, options: [string, number][]): TemplateField =>
  ({ kind: "choice", id, label, options: options.map(([value, x]) => ({ value, rect: cellAt(page, x, y) })) });
const signature = (id: string, label: string, x: number, y: number): TemplateField =>
  ({ kind: "signature", id, label, rect: rect(2, x, y, 152.1, 42) });

const officeRow = (id: string, label: string, y: number): TemplateField[] => [
  line(`${id}By`, `${label} by`, 2, 102.7, 274.7, y),
  line(`${id}Signature`, `${label}: signature`, 2, 323, 414.7, y),
  line(`${id}Day`, `${label}: day`, 2, 438.8, 459.3, y),
  line(`${id}Month`, `${label}: month`, 2, 461.8, 482.3, y),
  line(`${id}Year`, `${label}: year`, 2, 485.5, 506, y),
  line(`${id}Hour`, `${label}: hour`, 2, 525.5, 546, y),
  line(`${id}Minute`, `${label}: minute`, 2, 550, 565.1, y),
];

/** Old Mutual Unit Trust Company (Malawi) Limited — Unit Trust Selling Form (2022). */
export const omutSellingForm: PdfTemplate = {
  kind: "pdf",
  key: "omut-selling-form",
  name: "Unit Trust Selling Form",
  description:
    "Old Mutual Unit Trust (Malawi) redemption request. Fill in the original two-page form and download it as a PDF.",
  // e.g. "21-may-2026 -OMUT-Selling-Form"
  title: (date) => `${format(date, "d-MMM-yyyy").toLowerCase()} -OMUT-Selling-Form`,
  pdf: "/templates/omut-selling-form/form.pdf",
  pageSize: { width: 595.276, height: 841.89 },
  pages: [
    { src: "/templates/omut-selling-form/page-1.png", width: 1654, height: 2339 },
    { src: "/templates/omut-selling-form/page-2.png", width: 1654, height: 2339 },
  ],
  fields: [
    // A. Individual investors and partnerships
    boxes("investorNumber", "Investor number", 1, 135.1, 353.7, 31),
    boxes("surname", "Name of applicant (surname)", 1, 176.2, 373.2, 28),
    boxes("firstNames", "First names", 1, 135.1, 392.4, 15),
    boxes("maidenName", "Maiden name", 1, 409.1, 392.4, 11),
    check("malawian", "Nationality: Malawian", 1, 162.5, 411.7, 2 * CELL),
    boxes("nationalityOther", "Nationality: other", 1, 231.1, 411.7, 24),
    boxes("cellPhone", "Cell phone number", 1, 135.1, 431, 12),
    boxes("email", "Email", 1, 326.9, 431, 17, true),
    choice("status", "Status", 1, 455.1, [["Residential individual", 203.6], ["Non-resident", 299.5], ["Foreign national", 409.1]]),

    // B. Corporate investors
    boxes("corporateInvestorNumber", "Corporate investor no.", 1, 137.4, 513.4, 31),
    boxes("entityName", "Name of entity", 1, 137.4, 535.7, 31),
    boxes("contactName", "Contact name", 1, 137.4, 556.2, 31),
    boxes("corporateCellPhone", "Corporate cell phone number", 1, 137.5, 576.4, 11),
    boxes("corporateEmail", "Corporate email", 1, 329.3, 576.4, 17, true),
    boxes("corporateReason", "Corporate reason for withdrawal", 1, 137.4, 596.5, 31),

    // C. Identification documents
    choice("proofOfIdentity", "Proof of identity", 1, 639.4, [["National ID", 176.9], ["Passport", 259], ["Voter ID", 327.5], ["Driving licence", 423.4], ["Other", 478.1]]),
    boxes("idNumber", "ID number", 1, 176.9, 658.3, 28),
    boxes("placeOfIssue", "Place of issue", 1, 190.6, 678, 12),
    boxes("idExpiry", "Validity / expiry date (DDMMYY)", 1, 478.6, 679.1, 6),
    boxes("reasonForWithdrawal", "Reason for withdrawal", 1, 149.5, 698.4, 30),

    // D. Selling instructions
    boxes("fundName", "Fund name", 1, 108.5, 741.8, 25),
    boxes("fundClass", "Fund class", 1, 507.1, 741.8, 4),
    check("sellAllUnits", "Sell all units", 1, 135.8, 762),
    boxes("units", "Units", 1, 163.2, 762, 7),
    boxes("amountMwk", "Amount (MWK)", 1, 320.7, 762, 9),
    boxes("percentage", "% of my investment", 1, 457.6, 762, 2),
    line("amountInWords", "Amount in words", 1, 128.6, 559.3, 790.7),

    // E. Payment instructions
    boxes("accountHolder", "Name of account holder", 2, 153.2, 116.2, 30),
    boxes("bank", "Bank", 2, 112.1, 138.5, 33),
    boxes("branch", "Branch", 2, 112.1, 160.7, 33),
    boxes("accountNumber", "Account number", 2, 125.8, 182.8, 19),
    boxes("branchCode", "Branch code", 2, 467.7, 182.8, 7),
    choice("accountType", "Account type", 2, 205, [["Current", 153.2], ["Savings", 221.7]]),
    boxes("accountTypeOther", "Account type: other (specify)", 2, 317.3, 205, 18),

    // F. Declaration
    signature("signature1", "Authorised signature 1", 148.9, 279.7),
    signature("signature2", "Authorised signature 2", 412.2, 279.7),
    boxes("signature1Date", "Signature 1 date (DDMMYYYY)", 2, 171.2, 326.5, 8),
    boxes("signature2Date", "Signature 2 date (DDMMYYYY)", 2, 434.5, 326.5, 8),
    signature("signature3", "Authorised signature 3", 148.9, 345.4),
    signature("signature4", "Authorised signature 4", 412.2, 345.4),
    boxes("signature3Date", "Signature 3 date (DDMMYYYY)", 2, 171.2, 392.2, 8),
    boxes("signature4Date", "Signature 4 date (DDMMYYYY)", 2, 434.5, 392.2, 8),

    // For office use only
    ...officeRow("received", "Received", 558.1),
    ...officeRow("checked", "Checked", 585.9),
    ...officeRow("approved", "Approved", 614.5),
    line("remarks", "Remarks", 2, 89.1, 565.1, 640),
    line("remarksContinued", "Remarks (continued)", 2, 54.2, 565.1, 664.2),
  ],
};
