/**
 * Plain-language rendering of audit snapshots.
 *
 * Every audit row stores the raw before/after JSON the server action recorded.
 * That is the right thing to keep — it is the evidence — but it is unreadable:
 * keys are technical (`custodianId`), values are raw enums (`IN_REPAIR`),
 * timestamps are ISO strings, and most rows repeat fields that did not change.
 *
 * `describeAudit` turns one row into a single sentence people can read while
 * leaving the raw payload untouched for the "Raw payload" disclosure.
 *
 * Pure module: imported by server components, client components and the CSV
 * export route alike.
 */
import { money } from "./format";

export type AuditSnapshot = Record<string, unknown>;

export type AuditInput = {
  action: string;
  entityType: string;
  entityId: string;
  beforeJson: string | null;
  afterJson: string | null;
  /** Human labels for ids (users, assets, vendors…) resolved server-side. */
  labels?: Record<string, string>;
};

export type AuditField = {
  key: string;
  label: string;
  before: string;
  after: string;
};

export type AuditDescription = {
  /** One sentence describing what happened, in business language. */
  sentence: string;
  /** True when the event carries no before/after payload at all. */
  empty: boolean;
};

const FIELD_LABELS: Record<string, string> = {
  acquisitionCost: "acquisition cost",
  active: "active",
  assetStatus: "asset status",
  assignedSeats: "assigned seats",
  businessUnitId: "business unit",
  city: "city",
  code: "code",
  condition: "condition",
  contact: "contact",
  country: "country",
  countryId: "country",
  custodianId: "custodian",
  cycleCount: "cycle count",
  department: "department",
  depreciationMonths: "depreciation period",
  devicesReturned: "devices returned",
  done: "done",
  dueDate: "due date",
  email: "email",
  expected: "expected assets",
  externalCustodianId: "external custodian",
  externalUserId: "external holder",
  gender: "gender",
  holderName: "holder",
  imei: "IMEI",
  item: "item",
  jobTitle: "job title",
  licensesReclaimed: "licences reclaimed",
  macAddress: "MAC address",
  manufacturer: "manufacturer",
  missing: "assets missing",
  model: "model",
  name: "name",
  note: "note",
  offlineSync: "offline sync",
  poNumber: "PO number",
  purchaseOrderId: "purchase order",
  reason: "reason",
  resolved: "resolved",
  result: "scan result",
  role: "role",
  scanned: "assets scanned",
  serial: "serial number",
  signedAt: "signed at",
  signedBy: "signed by",
  siteId: "site",
  source: "source",
  status: "status",
  tag: "asset tag",
  title: "title",
  toUserId: "assigned to",
  totalCost: "total cost",
  type: "type",
  userId: "user",
  vendorId: "vendor",
  assetId: "asset",
  categoryId: "category",
};

/** Noun used before the entity name in a sentence. */
const ENTITY_NOUNS: Record<string, string> = {
  Asset: "asset",
  AssetCategory: "asset category",
  AuditScan: "asset scan",
  CustodyRecord: "custody handover for asset",
  CycleCount: "cycle count",
  DisposalRequest: "disposal request for asset",
  ExternalUser: "external user",
  IntegrationConnector: "connector",
  LoanerCheckout: "loaner checkout",
  OffboardingCase: "offboarding case for",
  OnboardingTask: "onboarding task for",
  PurchaseOrder: "purchase order",
  RepairTicket: "repair ticket",
  Site: "site",
  SoftwareLicense: "licence seat",
  User: "user",
  Variance: "variance",
  Vendor: "vendor",
};

const ROLE_LABELS: Record<string, string> = {
  super_admin: "Super Admin",
  head_of_it: "Head of IT",
  manager: "IT Manager",
  internal_control: "Internal Control",
};

const VERBS: Record<string, string> = {
  APPROVAL: "Approved",
  ASSET_UPDATED: "Updated",
  CATEGORY_UPDATED: "Updated",
  CONNECTOR_STATUS_CHANGED: "Updated",
  CREATED: "Created",
  CUSTODY_SIGNED: "Signed",
  CYCLE_COUNT_COMPLETED: "Completed",
  CYCLE_COUNT_CREATED: "Created",
  CYCLE_COUNT_STARTED: "Started",
  DEVICE_RETURNED: "Recorded a device return for",
  DISPOSAL_APPROVED: "Approved",
  DISPOSAL_COMPLETED: "Completed",
  DISPOSAL_FINANCE_APPROVED: "Gave finance approval for",
  DISPOSAL_IT_APPROVED: "Gave IT approval for",
  DISPOSAL_REQUESTED: "Raised",
  HANDOVER_CREATED: "Created",
  IMPORTED: "Imported",
  LICENSE_SEAT_RECLAIMED: "Recorded a licence seat reclamation for",
  LOANER_CHECKED_OUT: "Started",
  LOANER_RETURNED: "Closed",
  OFFBOARDING_CLEARED: "Cleared",
  ONBOARDING_ITEM_UPDATED: "Updated",
  PO_CREATED: "Created",
  REPAIR_OPENED: "Opened a repair ticket for",
  REPAIR_RESOLVED: "Resolved",
  RETURNED: "Returned",
  SCAN_MISPLACED: "Flagged as misplaced",
  SCAN_VERIFIED: "Verified",
  SEAT_ASSIGNED: "Assigned",
  SEAT_RECLAIMED: "Reclaimed",
  STATUS_CHANGED: "Updated",
  STOCK_RECEIVED: "Received",
  SYNC: "Synced",
  TRANSFERRED: "Transferred",
  VARIANCE_FLAGGED: "Flagged",
  VARIANCE_RESOLVED: "Resolved",
  WARRANTY_ALERT: "Raised a warranty alert for",
};

const SUFFIX_VERBS: [RegExp, string][] = [
  [/_CREATED$/, "Created"],
  [/_ADDED$/, "Added"],
  [/_REQUESTED$/, "Requested"],
  [/_UPDATED$/, "Updated"],
  [/_CHANGED$/, "Updated"],
  [/_DELETED$/, "Deleted"],
  [/_ACTIVATED$/, "Activated"],
  [/_DEACTIVATED$/, "Deactivated"],
  [/_SIGNED$/, "Signed"],
  [/_RECLAIMED$/, "Reclaimed"],
  [/_RESOLVED$/, "Resolved"],
  [/_RETURNED$/, "Returned"],
  [/_STARTED$/, "Started"],
  [/_COMPLETED$/, "Completed"],
  [/_ASSIGNED$/, "Assigned"],
  [/_OPENED$/, "Opened"],
  [/_APPROVED$/, "Approved"],
  [/_FLAGGED$/, "Flagged"],
  [/_IMPORTED$/, "Imported"],
  [/_ALERT$/, "Raised an alert for"],
];

const MONEY_KEYS = new Set(["totalCost", "acquisitionCost"]);
const ENUM_KEYS = new Set(["status", "assetStatus", "role", "type", "result", "kind"]);
const ACRONYMS = new Set(["it", "po", "mac", "imei", "csv", "ngn", "usd", "api", "qr", "id", "url", "hr"]);
const ISO_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/;

/** Parses a stored snapshot, tolerating legacy or malformed JSON. */
export function parseSnapshot(json: string | null): AuditSnapshot | null {
  if (!json) return null;
  try {
    const parsed: unknown = JSON.parse(json);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as AuditSnapshot)
      : null;
  } catch {
    return null;
  }
}

/** Turns a raw action key into readable words ("STATUS_CHANGED" → "Status changed"). */
export function auditActionLabel(action: string): string {
  const words = action.toLowerCase().split("_");
  return words.map((w, i) => (i === 0 ? w.charAt(0).toUpperCase() + w.slice(1) : w)).join(" ");
}

function titleWord(word: string): string {
  const lower = word.toLowerCase();
  if (ACRONYMS.has(lower)) return lower.toUpperCase();
  return lower.charAt(0).toUpperCase() + lower.slice(1);
}

function fallbackLabel(key: string): string {
  const words = key
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .split(/[_\s]+/)
    .filter(Boolean)
    .map(titleWord);
  if (words.length === 0) return "value";
  return [words[0].toLowerCase(), ...words.slice(1)].join(" ");
}

export function auditFieldLabel(key: string): string {
  return FIELD_LABELS[key] ?? fallbackLabel(key);
}

function humanizeEnum(value: string): string {
  const role = ROLE_LABELS[value.toLowerCase()];
  if (role) return role;
  // Already-written labels ("In Stock", "Retired/Disposed") pass through.
  if (!/^[A-Z0-9_]+$/.test(value)) return value;
  return value
    .split("_")
    .map((w) => titleWord(w))
    .join(" ");
}

function utcStamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  const formatted = date.toLocaleString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "UTC",
  });
  return `${formatted} UTC`;
}

function formatValue(
  key: string,
  value: unknown,
  labels: Record<string, string>,
  snapshot: AuditSnapshot | null,
): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (typeof value === "number") {
    if (MONEY_KEYS.has(key)) {
      const currency = typeof snapshot?.currency === "string" ? snapshot.currency : "NGN";
      return money(value, currency);
    }
    return new Intl.NumberFormat("en-NG").format(value);
  }
  if (Array.isArray(value)) {
    return value
      .map((entry) => (entry === null || entry === undefined ? "" : String(entry)))
      .filter(Boolean)
      .join(", ");
  }
  if (typeof value === "object") return JSON.stringify(value);

  const text = String(value).trim();
  if (!text) return "";
  if (labels[text]) return labels[text];
  // Unresolved reference: showing the raw id is honest; a wrong name is not.
  if (key.endsWith("Id")) return text;
  if (ISO_RE.test(text)) return utcStamp(text);
  if (ENUM_KEYS.has(key)) return humanizeEnum(text);
  return text;
}

function verbFor(action: string): string {
  if (VERBS[action]) return VERBS[action];
  for (const [pattern, verb] of SUFFIX_VERBS) {
    if (pattern.test(action)) return verb;
  }
  return auditActionLabel(action);
}

function entityNoun(entityType: string): string {
  return ENTITY_NOUNS[entityType] ?? fallbackLabel(entityType);
}

function collectFields(
  before: AuditSnapshot | null,
  after: AuditSnapshot | null,
  labels: Record<string, string>,
): AuditField[] {
  const keys = new Set([...(before ? Object.keys(before) : []), ...(after ? Object.keys(after) : [])]);
  keys.delete("detail");

  const fields: AuditField[] = [];
  for (const key of keys) {
    const previous = before ? formatValue(key, before[key], labels, before) : "";
    const next = after ? formatValue(key, after[key], labels, after) : "";
    // Both sides present: only keep what actually changed.
    if (before && after && previous === next) continue;
    const shown = before ? previous : next;
    if (!shown) continue;
    fields.push({ key, label: auditFieldLabel(key), before: previous, after: next });
  }
  return fields;
}

function joinList(items: string[]): string {
  if (items.length === 0) return "";
  if (items.length === 1) return items[0];
  return `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}

function normalize(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

/** "Completed" and "Complete" compare equal, so we don't repeat the verb. */
function sameWord(a: string, b: string): boolean {
  const stem = (value: string) => value.toLowerCase().replace(/(ed|d)$/, "");
  return stem(a) === stem(b);
}

function capitalize(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

function detailSentence(subject: string, detail: string): string {
  const trimmed = detail.trim().replace(/[.]$/, "");
  return `${capitalize(subject)}: ${trimmed}.`;
}

/**
 * Builds the sentence shown for one audit event.
 *
 * Examples:
 *   "Updated asset AMG-IT-2026-0072 (hp elitebook) — status from Under Repair to Missing/Lost."
 *   "Created vendor skimatech with contact oba and country nigeria."
 *   "Failed sign-in attempt for admin@alphamead.com."
 */
export function describeAudit(input: AuditInput): AuditDescription {
  const before = parseSnapshot(input.beforeJson);
  const after = parseSnapshot(input.afterJson);
  const labels = input.labels ?? {};

  if (!before && !after) {
    return { sentence: "No payload recorded for this event.", empty: true };
  }

  const entityLabel = labels[input.entityId];
  const subject = `${entityNoun(input.entityType)} ${entityLabel ?? input.entityId}`;

  // Sign-in events: the email is the useful fact, not the account record.
  if (input.action === "LOGIN_FAILED" || input.action === "LOGIN_BLOCKED_ROLE") {
    const email =
      (typeof after?.email === "string" ? after.email : null) ??
      (typeof before?.email === "string" ? before.email : null) ??
      entityLabel ??
      input.entityId;
    const sentence =
      input.action === "LOGIN_FAILED"
        ? `Failed sign-in attempt for ${email}.`
        : `Blocked sign-in attempt for ${email} — that account role is not allowed.`;
    return { sentence, empty: false };
  }

  if (input.action === "PASSWORD_RESET") {
    const email = typeof after?.email === "string" ? after.email : null;
    return {
      sentence: email ? `Reset the password for ${subject} (${email}).` : `Reset the password for ${subject}.`,
      empty: false,
    };
  }

  const added = !before && !!after;
  const removed = !!before && !after;

  let fields = collectFields(before, after, labels);

  // The currency is folded into the money value; a separate clause would be noise.
  if (fields.some((field) => MONEY_KEYS.has(field.key))) {
    fields = fields.filter((field) => field.key !== "currency");
  }
  // For new/removed records the entity name already covers tag/name/email.
  if (added || removed) {
    const label = normalize(entityLabel ?? "");
    fields = fields.filter((field) => {
      const value = normalize(field.after || field.before);
      if (!label || !value) return true;
      return !(label.includes(value) || value.includes(label));
    });
    // A handover often records the same person as both `holderName` and a
    // resolved `externalUserId`; show that name once.
    const seen = new Set<string>();
    fields = fields.filter((field) => {
      const value = normalize(field.after || field.before);
      if (!value) return true;
      if (seen.has(value)) return false;
      seen.add(value);
      return true;
    });
  }
  // Don't repeat the verb as a field value ("Cleared … status Cleared").
  const verb = verbFor(input.action);
  if (added) {
    fields = fields.filter((field) => !(field.key === "status" && sameWord(field.after, verb)));
  }
  if (input.action === "VARIANCE_RESOLVED") {
    fields = fields.filter((field) => field.key !== "resolved");
  }
  if (/(ACTIVATED|DEACTIVATED)$/.test(input.action)) {
    fields = fields.filter((field) => field.key !== "active");
  }

  const detail =
    (typeof after?.detail === "string" ? after.detail : null) ??
    (typeof before?.detail === "string" ? before.detail : null);

  if (fields.length === 0 && detail) {
    return { sentence: detailSentence(subject, detail), empty: false };
  }

  if (fields.length === 0) {
    return { sentence: `${verb} ${subject} (no values changed).`, empty: false };
  }

  const limit = added || removed ? 4 : 3;
  const shown = fields.slice(0, limit);
  const remaining = fields.length - shown.length;

  const clauses = shown.map((field) => {
    if (added) return `${field.label} ${field.after}`;
    if (removed) return `${field.label} ${field.before}`;
    if (!field.before) return `${field.label} set to ${field.after}`;
    if (!field.after) return `${field.label} cleared`;
    return `${field.label} from ${field.before} to ${field.after}`;
  });

  const overflow =
    remaining > 0 ? `${remaining} more ${remaining === 1 ? "change" : "changes"}` : null;
  const tail = overflow ? `${joinList(clauses)} and ${overflow}` : joinList(clauses);
  const connector = added ? "with" : removed ? "— previously" : "—";

  return { sentence: `${verb} ${subject} ${connector} ${tail}.`, empty: false };
}
