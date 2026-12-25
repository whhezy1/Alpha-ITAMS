/**
 * Single source of truth for the ITAMS backend showcase page (/api-docs)
 * and the machine-readable spec at /api/openapi.json.
 *
 * Most of ITAMS is Next.js Server Actions rather than REST endpoints, so the
 * catalogue documents both: real HTTP route handlers under app/api, and the
 * server actions grouped by module with the permission each one requires.
 * Keep this in sync with app/api/**, app/actions/** and prisma/schema.prisma.
 */

export const PRODUCTION_BASE_URL = "https://api-alphamead-itams.vercel.app";

export type HttpEndpoint = {
  id: string;
  group: string;
  method: "GET" | "POST";
  path: string;
  title: string;
  description: string;
  /** Human-readable access requirement shown on the showcase page. */
  access: string;
  /** Whether a manager session cookie is required (drives the OpenAPI spec). */
  secured: boolean;
  curl: string;
  responses: string[];
};

export type ServerActionEntry = {
  group: string;
  name: string;
  file: string;
  permission: string;
  description: string;
};

export type TableInfo = {
  model: string;
  description: string;
  /** Scalar fields only (relations omitted). "!" marks a sensitive field. */
  fields: string[];
  sensitive?: string;
};

export const HTTP_ENDPOINTS: HttpEndpoint[] = [
  {
    id: "health",
    group: "System",
    method: "GET",
    path: "/api/health",
    title: "Health probe",
    description:
      "Reports service and database status. Anonymous callers get the minimal payload; a signed-in IT Manager session also receives live record counts.",
    access: "Public (counts: IT Manager session)",
    secured: false,
    curl: `curl ${PRODUCTION_BASE_URL}/api/health`,
    responses: ["200 { ok, service, timestamp, database, counts? }", "500 database unreachable"],
  },
  {
    id: "openapi",
    group: "System",
    method: "GET",
    path: "/api/openapi.json",
    title: "OpenAPI specification",
    description:
      "Machine-readable OpenAPI 3.1 description of every HTTP endpoint in this catalogue, generated from the same source as this page. Import it into Swagger UI, Postman, or any OpenAPI tool.",
    access: "Public",
    secured: false,
    curl: `curl ${PRODUCTION_BASE_URL}/api/openapi.json`,
    responses: ["200 application/json (OpenAPI 3.1)"],
  },
  {
    id: "login",
    group: "Authentication",
    method: "POST",
    path: "/api/auth/login",
    title: "Sign in with email + password",
    description:
      "Verifies credentials server-side and sets a signed httpOnly session token (itams_session, 7-day lifetime). Accepts Super Admin, Head of IT, IT Manager and read-only Internal Control accounts — other roles receive 403. Repeated failures are throttled.",
    access: "Public (credentials required)",
    secured: false,
    curl: `curl -i -X POST ${PRODUCTION_BASE_URL}/api/auth/login \\
  -H "Content-Type: application/json" \\
  -d '{"email":"admin@alphamead.com","password":"<your-password>"}'`,
    responses: [
      "200 { ok: true, redirect: \"/dashboard\", role: \"<role>\" } + Set-Cookie (signed token)",
      "400 missing email or password",
      "401 wrong email or password",
      "403 account role cannot sign in",
      "429 too many failed attempts — wait and retry",
    ],
  },
  {
    id: "logout",
    group: "Authentication",
    method: "GET",
    path: "/api/auth/logout",
    title: "End session",
    description:
      "Clears the session cookies and redirects to the sign-in page.",
    access: "Session cookie",
    secured: true,
    curl: `curl -i ${PRODUCTION_BASE_URL}/api/auth/logout -H "Cookie: itams_session=<token>"`,
    responses: ["307 redirect to / with cookies cleared"],
  },
  {
    id: "role-retired",
    group: "Authentication",
    method: "GET",
    path: "/api/auth/role",
    title: "Role switcher (retired)",
    description:
      "Formerly switched the active demo role. Role switching has been retired for the IT Manager-only deployment; any visit now clears the session and redirects to sign-in.",
    access: "— (retired)",
    secured: false,
    curl: `curl -i "${PRODUCTION_BASE_URL}/api/auth/role?role=manager&next=/dashboard"`,
    responses: ["302 redirect to / with cookies cleared"],
  },
  {
    id: "reports-export",
    group: "Reports",
    method: "GET",
    path: "/api/reports/export?type=assets|tco|depreciation",
    title: "Export a report as CSV",
    description:
      "Downloads the asset register, TCO summary, or depreciation schedule as CSV. Cost columns are included only for sessions with the finance:view permission.",
    access: "Session with report:read (finance:view for cost columns)",
    secured: true,
    curl: `curl -OJ "${PRODUCTION_BASE_URL}/api/reports/export?type=tco" \\
  -H "Cookie: itams_session=<token>"`,
    responses: [
      "200 text/csv attachment",
      "401 not authenticated",
      "403 missing report:read permission",
    ],
  },
  {
    id: "admin-assets",
    group: "Backend Admin",
    method: "GET",
    path: "/api/admin/assets?q=&status=&attention=1&page=1&pageSize=40",
    title: "Backend asset checker (paginated)",
    description:
      "Paginated asset list for the backend Assets checker on /api-docs: database-side search/status filtering, optional needs-attention filtering, one page (max 100) per call — the full estate is never shipped to the browser.",
    access: "Super Admin / Head of IT manage; Internal Control read-only; IT Manager blocked",
    secured: true,
    curl: `curl "${PRODUCTION_BASE_URL}/api/admin/assets?page=1&pageSize=40" \\
  -H "Cookie: itams_session=<token>"`,
    responses: [
      "200 { assets, total, attentionCount, page, totalPages, pageSize }",
      "401 not authenticated",
      "403 IT Manager (backend restricted)",
    ],
  },
  {
    id: "audit-export",
    group: "Reports",
    method: "GET",
    path: "/api/audit-log/export?q=&actor=&entity=&action=",
    title: "Export filtered audit trail as CSV",
    description:
      "Downloads the audit events matching the same filters as the Audit Trail page (newest first, capped at 10,000 rows).",
    access: "Session with auditlog:read (Internal Control accounts excluded)",
    secured: true,
    curl: `curl -OJ "${PRODUCTION_BASE_URL}/api/audit-log/export?action=CREATED" \\
  -H "Cookie: itams_session=<token>"`,
    responses: ["200 text/csv attachment", "401 not authenticated", "403 missing auditlog:read or Internal Control account"],
  },
  {
    id: "track",
    group: "Public pages",
    method: "GET",
    path: "/track?tag=AMG-IT-2027-0001",
    title: "Public asset tracker",
    description:
      "Server-rendered public page: look up an asset by tag or serial and see a sanitized status card (tag, name, category, status, site, custodian, warranty dates). No pricing or financial fields are ever included.",
    access: "Public",
    secured: false,
    curl: `curl "${PRODUCTION_BASE_URL}/track?tag=AMG-IT-2027-0001"`,
    responses: ["200 text/html (asset card or not-found notice)"],
  },
];

export const SERVER_ACTIONS: ServerActionEntry[] = [
  // Assets — app/actions/assets.ts (asset:write)
  { group: "Assets", name: "createAsset", file: "app/actions/assets.ts", permission: "asset:write", description: "Register a new asset; generates the next AMG-IT-YYYY-XXXX tag." },
  { group: "Assets", name: "transitionAsset", file: "app/actions/assets.ts", permission: "asset:write", description: "Move an asset through its lifecycle (Ordered → In Stock → Assigned …) with guard checks." },
  { group: "Assets", name: "updateAsset", file: "app/actions/assets.ts", permission: "asset:write", description: "Edit asset details such as serial, condition, site and notes (delegates to updateAssetDetails). " },
  { group: "Assets", name: "importAssets", file: "app/actions/assets.ts", permission: "asset:write", description: "Bulk-create assets from parsed CSV rows; validates category, site and custodian per row and writes an IMPORTED audit entry per asset." },
  // Intake
  { group: "Procurement Intake", name: "createPurchaseOrder", file: "app/actions/intake.ts", permission: "intake:write", description: "Raise a purchase order against a vendor with invoice reference and expected delivery." },
  { group: "Procurement Intake", name: "receiveStock", file: "app/actions/intake.ts", permission: "intake:write", description: "Receive an ordered asset into stock once its purchase order, acquisition cost and warranty date are captured; returns a field-specific error when any are missing." },
  { group: "Procurement Intake", name: "createVendor", file: "app/actions/intake.ts", permission: "intake:write", description: "Create a vendor (name, contact, email, country) for use on purchase orders and repairs; duplicate names and emails are rejected." },
  { group: "Procurement Intake", name: "updateVendor", file: "app/actions/intake.ts", permission: "intake:write", description: "Edit a vendor's details from the Procurement Intake page; changes are audit-logged." },
  { group: "Procurement Intake", name: "deleteVendor", file: "app/actions/intake.ts", permission: "intake:write", description: "Delete a vendor only when it has no purchase orders or repair tickets linked." },
  // Custody
  { group: "Custody & Handover", name: "createHandover", file: "app/actions/custody.ts", permission: "custody:write", description: "Start an assignment, transfer or return between asset and custodian." },
  { group: "Custody & Handover", name: "signHandover", file: "app/actions/custody.ts", permission: "custody:sign", description: "Record the custodian's digital signature against a handover." },
  { group: "Custody & Handover", name: "returnAsset", file: "app/actions/custody.ts", permission: "custody:write", description: "Return an assigned asset back into stock." },
  // Repairs
  { group: "Repairs & Loaners", name: "openRepair", file: "app/actions/repairs.ts", permission: "repair:write", description: "Open a repair ticket against an asset with fault and vendor." },
  { group: "Repairs & Loaners", name: "resolveRepair", file: "app/actions/repairs.ts", permission: "repair:write", description: "Resolve a ticket and return the asset to service." },
  { group: "Repairs & Loaners", name: "checkoutLoaner", file: "app/actions/repairs.ts", permission: "repair:write", description: "Issue a loaner device while a repair is in progress." },
  { group: "Repairs & Loaners", name: "returnLoaner", file: "app/actions/repairs.ts", permission: "repair:write", description: "Close the loaner loop when the device comes back." },
  // Licences
  { group: "Software Licences", name: "assignSeat", file: "app/actions/licenses.ts", permission: "license:write", description: "Assign a software licence seat to a user, respecting pool capacity." },
  { group: "Software Licences", name: "reclaimSeat", file: "app/actions/licenses.ts", permission: "license:write", description: "Reclaim a seat back into the pool (e.g. during offboarding)." },
  // Audits
  { group: "Audits & Cycle Counts", name: "createCycleCount", file: "app/actions/audits.ts", permission: "audit:write", description: "Plan a physical verification count for a site." },
  { group: "Audits & Cycle Counts", name: "startCycleCount", file: "app/actions/audits.ts", permission: "audit:write", description: "Open a planned count for scanning." },
  { group: "Audits & Cycle Counts", name: "recordScan", file: "app/actions/audits.ts", permission: "audit:write", description: "Record a scanned tag result; supports the offline scan queue." },
  { group: "Audits & Cycle Counts", name: "completeCycleCount", file: "app/actions/audits.ts", permission: "audit:write", description: "Close a count and compute variances." },
  { group: "Audits & Cycle Counts", name: "resolveVariance", file: "app/actions/audits.ts", permission: "audit:write", description: "Mark a missing/misplaced variance as resolved." },
  // Disposal (Finance-free: Manager raises, Head of IT approves and signs)
  { group: "Disposal", name: "requestDisposal", file: "app/actions/disposal.ts", permission: "disposal:request", description: "Raise a retirement request for an asset. IT Manager role only." },
  { group: "Disposal", name: "approveDisposal", file: "app/actions/disposal.ts", permission: "disposal:approve:it", description: "Head of IT approval of a disposal request (PENDING → APPROVED)." },
  { group: "Disposal", name: "completeDisposal", file: "app/actions/disposal.ts", permission: "disposal:approve:it", description: "Head of IT signs the disposal complete with a digital signature; the asset moves to Retired/Disposed." },
  // Onboarding
  { group: "Onboarding & Offboarding", name: "toggleOnboardingItem", file: "app/actions/onboarding.ts", permission: "asset:write", description: "Tick a new-joiner checklist item (hardware, M365 seat, enrolment…). " },
  { group: "Onboarding & Offboarding", name: "recordDeviceReturn", file: "app/actions/onboarding.ts", permission: "custody:write", description: "Record a device returned by a leaver against their exit case." },
  { group: "Onboarding & Offboarding", name: "reclaimLicenseSeat", file: "app/actions/onboarding.ts", permission: "license:write", description: "Reclaim a leaver's licence seat from their exit case." },
  { group: "Onboarding & Offboarding", name: "clearOffboarding", file: "app/actions/onboarding.ts", permission: "asset:write", description: "Grant exit clearance once all gates pass." },
  // Settings
  { group: "Settings", name: "updateCategory", file: "app/actions/settings.ts", permission: "settings:write", description: "Update an asset category and its depreciation life." },
  { group: "Settings", name: "toggleConnector", file: "app/actions/settings.ts", permission: "settings:write", description: "Enable/disable an integration connector (Entra, Intune, ITSM, ERP, M365)." },
  // Backend admin (users) — used by the Users section on /api-docs
  { group: "Backend Admin · Users", name: "createUser", file: "app/actions/admin.ts", permission: "settings:write", description: "Create a user account with one of the four sign-in roles (Super Admin, Head of IT, IT Manager, Internal Control — all can sign in on the main page immediately; Internal Control is read-only oversight) and an initial password (stored hashed). Hierarchy: you can only create roles at or below your own rank." },
  { group: "Backend Admin · Users", name: "updateUser", file: "app/actions/admin.ts", permission: "settings:write", description: "Edit a user's name, title, email or role from the backend page. Hierarchy-gated (Super Admin > Head of IT > IT Manager > Internal Control); cannot demote yourself or the last active leadership account." },
  { group: "Backend Admin · Users", name: "setUserPassword", file: "app/actions/admin.ts", permission: "settings:write", description: "Set a new password for a user (min. 8 characters, confirmation required). The value is hashed and never logged; audit entry records only that a reset happened." },
  { group: "Backend Admin · Users", name: "setUserActive", file: "app/actions/admin.ts", permission: "settings:write", description: "Activate or deactivate a user account. Deactivation blocks sign-in immediately but preserves custody/audit history (no hard delete)." },
  // External users (asset holders without accounts)
  { group: "Backend Admin · External Users", name: "createExternalUser", file: "app/actions/external-users.ts", permission: "settings:write", description: "Create an external asset holder (first/last name, email, department, gender, optional job title/phone). Super Admin / Head of IT only; these people never sign in." },
  { group: "Backend Admin · External Users", name: "updateExternalUser", file: "app/actions/external-users.ts", permission: "settings:write", description: "Edit an external user's name, email, department, gender, job title, or phone." },
  { group: "Backend Admin · External Users", name: "setExternalUserActive", file: "app/actions/external-users.ts", permission: "settings:write", description: "Activate/deactivate an external user. Inactive holders disappear from assignment pickers." },
  { group: "Backend Admin · External Users", name: "deleteExternalUser", file: "app/actions/external-users.ts", permission: "settings:write", description: "Hard-delete an external user once they hold no assets and have no pending handover (custody history keeps a name snapshot)." },
  { group: "Backend Admin · Assets", name: "updateAssetDetails", file: "app/actions/assets.ts", permission: "asset:write", description: "Edit asset details (serial, MAC, IMEI, dates, cost, custodian…) from the backend Assets checker — same core logic as the main web profile editor, with duplicate-serial and MAC/date validation." },
];

export const TABLES: TableInfo[] = [
  { model: "Country", description: "Operating countries (NG, KE, GH…)", fields: ["id", "code", "name"] },
  { model: "BusinessUnit", description: "Business units within each country", fields: ["id", "code", "name"] },
  { model: "Site", description: "Physical sites / branches", fields: ["id", "code", "name", "type", "city", "countryId", "businessUnitId", "createdAt"] },
  { model: "User", description: "Staff accounts and seeded demo identities", fields: ["id", "name", "email", "role", "passwordHash !", "title", "avatarHue", "active", "countryId", "businessUnitId", "siteId", "createdAt"], sensitive: "passwordHash is write-only — it is verified at sign-in and never returned by any endpoint or page." },
  { model: "AssetCategory", description: "Asset categories with depreciation lives", fields: ["id", "name", "kind", "depreciationMonths"] },
  { model: "Vendor", description: "Suppliers for purchase orders and repairs", fields: ["id", "name", "contact", "email", "country"] },
  { model: "PurchaseOrder", description: "Procurement orders from vendor to receipt", fields: ["id", "poNumber", "vendorId", "invoiceRef", "currency", "totalCost", "purchaseDate", "notes", "createdAt"] },
  { model: "Asset", description: "The central registry — hardware and software entitlements", fields: ["id", "tag", "name", "assetType", "categoryId", "manufacturer", "model", "serial", "macAddress", "imei", "status", "condition", "countryId", "businessUnitId", "siteId", "custodianId", "purchaseOrderId", "vendorId", "acquisitionCost", "currency", "purchaseDate", "warrantyExpiry", "notes", "licenseKey", "seats", "assignedSeats", "renewalDate", "unitCost", "createdAt", "updatedAt"] },
  { model: "CustodyRecord", description: "Handovers with digital signatures", fields: ["id", "assetId", "fromUserId", "toUserId", "type", "status", "signedById", "signatureData", "notes", "createdAt", "signedAt"] },
  { model: "RepairTicket", description: "Fault tickets against assets", fields: ["id", "ticketNo", "assetId", "issue", "status", "vendorId", "rmaNumber", "openedById", "cost", "currency", "loanerAssetId", "createdAt", "resolvedAt"] },
  { model: "LoanerCheckout", description: "Temporary loaner devices out on loan", fields: ["id", "assetId", "custodianId", "dueDate", "returnedAt", "status", "createdAt"] },
  { model: "LicenseAssignment", description: "Software seats assigned to users", fields: ["id", "assetId", "userId", "assignedAt", "lastActiveAt", "status"] },
  { model: "CycleCount", description: "Physical verification counts per site", fields: ["id", "name", "siteId", "status", "auditorId", "expected", "scanned", "startedAt", "completedAt", "createdAt"] },
  { model: "AuditScan", description: "Individual scans recorded during a count", fields: ["id", "cycleCountId", "assetId", "scannedTag", "result", "scannedById", "offlineSync", "scannedAt"] },
  { model: "Variance", description: "Missing / misplaced / unexpected findings", fields: ["id", "cycleCountId", "assetId", "type", "note", "resolved", "createdAt"] },
  { model: "DisposalRequest", description: "Dual-approved retirement requests", fields: ["id", "assetId", "reason", "status", "requestedById", "itApprovedById", "financeApprovedById", "certificateName", "certificateRef", "createdAt", "completedAt"] },
  { model: "AuditLog", description: "Append-only trail of every change (actor, IP, before/after)", fields: ["id", "entityType", "entityId", "action", "actorId", "actorName", "ip", "beforeJson", "afterJson", "assetId", "createdAt"] },
  { model: "OnboardingTask", description: "New-joiner checklists", fields: ["id", "employeeName", "employeeEmail", "jobTitle", "siteId", "startDate", "status", "itemsJson", "createdAt"] },
  { model: "OffboardingCase", description: "Leaver exit cases with clearance gates", fields: ["id", "employeeName", "employeeEmail", "jobTitle", "lastDay", "status", "devicesOutstanding", "devicesReturned", "licensesToReclaim", "licensesReclaimed", "createdAt", "clearedAt"] },
  { model: "IntegrationConnector", description: "Entra / Intune / ITSM / ERP / M365 connectors", fields: ["id", "key", "name", "type", "status", "lastSyncAt", "detail"] },
];

/** Builds the OpenAPI 3.1 document served at /api/openapi.json. */
export function buildOpenApiSpec(baseUrl: string) {
  const paths: Record<string, unknown> = {};

  for (const endpoint of HTTP_ENDPOINTS) {
    const withoutQuery = endpoint.path.split("?")[0];
    const parameters =
      endpoint.id === "reports-export"
        ? [
            {
              name: "type",
              in: "query",
              required: false,
              schema: { type: "string", enum: ["assets", "tco", "depreciation"], default: "assets" },
              description: "Which report to export as CSV.",
            },
          ]
        : endpoint.id === "track"
          ? [
              {
                name: "tag",
                in: "query",
                required: true,
                schema: { type: "string", example: "AMG-IT-2027-0001" },
                description: "Asset tag or serial number to look up.",
              },
            ]
          : undefined;

    paths[withoutQuery] = {
      ...(paths[withoutQuery] as Record<string, unknown> | undefined),
      [endpoint.method.toLowerCase()]: {
        operationId: endpoint.id,
        summary: endpoint.title,
        description: endpoint.description,
        ...(parameters ? { parameters } : {}),
        ...(endpoint.secured ? { security: [{ cookieAuth: [] }] } : {}),
        ...(endpoint.method === "POST"
          ? {
              requestBody: {
                required: true,
                content: {
                  "application/json": {
                    schema: {
                      type: "object",
                      required: ["email", "password"],
                      properties: {
                        email: { type: "string", format: "email", example: "admin@alphamead.com" },
                        password: { type: "string", format: "password", example: "your-password" },
                      },
                    },
                  },
                },
              },
            }
          : {}),
        responses: Object.fromEntries(
          endpoint.responses.map((response, index) => [
            response.slice(0, 3) === "302" ? "302" : response.slice(0, 3) === "401" ? "401" : response.slice(0, 3) === "403" ? "403" : response.slice(0, 3) === "400" ? "400" : response.slice(0, 3) === "200" ? "200" : String(500 + index),
            { description: response },
          ]),
        ),
      },
    };
  }

  return {
    openapi: "3.1.0",
    info: {
      title: "Alpha Mead ITAMS API",
      version: "1.0.0",
      description:
        "HTTP surface of the Alpha Mead IT Asset Management System. Most ITAMS mutations are Next.js Server Actions (documented on /api-docs); these route handlers cover authentication, health, the OpenAPI spec itself, report export, and the public asset tracker.",
    },
    servers: [
      { url: baseUrl, description: "Production" },
      { url: "http://localhost:3000", description: "Local development" },
    ],
    components: {
      securitySchemes: {
        cookieAuth: {
          type: "apiKey",
          in: "cookie",
          name: "itams_session",
          description:
            "Signed httpOnly session token set by POST /api/auth/login (7-day lifetime). Accepts Super Admin, Head of IT, IT Manager and read-only Internal Control accounts.",
        },
      },
    },
    paths,
  };
}
