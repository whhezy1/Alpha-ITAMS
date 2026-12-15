export type RoleKey = "super_admin" | "head_of_it" | "manager" | "internal_control";

export type Permission =
  | "asset:read"
  | "asset:write"
  | "asset:own"
  | "intake:write"
  | "custody:read"
  | "custody:write"
  | "custody:sign"
  | "repair:write"
  | "repair:request"
  | "license:read"
  | "license:write"
  | "audit:write"
  | "disposal:request"
  | "disposal:approve:it"
  | "report:read"
  | "auditlog:read"
  | "finance:view"
  | "finance:write"
  | "settings:write";

export type RoleDefinition = {
  key: RoleKey;
  label: string;
  short: string;
  description: string;
  scope: "global" | "site" | "self";
  permissions: Permission[];
  seedName: string;
  seedTitle: string;
};

const ALL_PERMISSIONS: Permission[] = [
  "asset:read",
  "asset:write",
  "asset:own",
  "intake:write",
  "custody:read",
  "custody:write",
  "custody:sign",
  "repair:write",
  "repair:request",
  "license:read",
  "license:write",
  "audit:write",
  "disposal:request",
  "disposal:approve:it",
  "report:read",
  "auditlog:read",
  "finance:view",
  "finance:write",
  "settings:write",
];

/**
 * Internal Control set: read-only oversight. These accounts can sign in and
 * view the estate, custody, licences, reports and the Audit Trail, but hold
 * no write permission of any kind — every create/edit/sign/approve action is
 * rejected server-side by requireCan, and the backend editors stay closed.
 */
const READ_ONLY_PERMISSIONS: Permission[] = [
  "asset:read",
  "custody:read",
  "license:read",
  "report:read",
  "auditlog:read",
];

/** Head of IT / IT Manager set: everything except self-scoped ownership and the finance side of dual disposal approval. */
const LEADERSHIP_PERMISSIONS: Permission[] = [
  "asset:read",
  "asset:write",
  "intake:write",
  "custody:read",
  "custody:write",
  "custody:sign",
  "repair:write",
  "repair:request",
  "license:read",
  "license:write",
  "audit:write",
  "disposal:request",
  "disposal:approve:it",
  "report:read",
  "auditlog:read",
  "finance:view",
  "finance:write",
  "settings:write",
];

export const ROLES: RoleDefinition[] = [
  {
    key: "super_admin",
    label: "Super Admin",
    short: "Super Admin",
    description: "Full control across every module and user administration. Deliberately excluded from the disposal workflow (IT Manager raises, Head of IT approves and signs).",
    scope: "global",
    permissions: ALL_PERMISSIONS.filter((p) => !p.startsWith("disposal:")),
    seedName: "Super Admin",
    seedTitle: "Super Admin — full console",
  },
  {
    key: "head_of_it",
    label: "Head of IT",
    short: "Head of IT",
    description: "IT leadership accountable for the full estate — approves disposal requests and signs their completion, plus executive reporting.",
    scope: "global",
    permissions: LEADERSHIP_PERMISSIONS.filter((p) => p !== "disposal:request"),
    seedName: "Head of IT",
    seedTitle: "Head of IT",
  },
  {
    key: "manager",
    label: "IT Manager",
    short: "IT Manager",
    description: "Runs the asset estate day-to-day: registry, procurement, custody, audits, repairs, licences, reporting — raises handovers for custodian signature and disposal requests for Head of IT approval.",
    scope: "global",
    // IT Managers raise and return custody but never sign handovers; signing is
    // reserved for the Head of IT and Super Admin.
    permissions: LEADERSHIP_PERMISSIONS.filter(
      (p) => p !== "disposal:approve:it" && p !== "custody:sign",
    ),
    seedName: "IT Manager",
    seedTitle: "IT Manager — full console",
  },
  {
    key: "internal_control",
    label: "Internal Control",
    short: "Internal Control",
    description:
      "Read-only oversight: can sign in and view assets, custody, licences, reports and the Audit Trail, and can open the backend read-only (users, external users, asset checker), but cannot create or edit assets, users, external users or any other record.",
    scope: "global",
    permissions: READ_ONLY_PERMISSIONS,
    seedName: "Internal Control",
    seedTitle: "Internal Control — read-only oversight",
  },
];

/**
 * Every role in this deployment can sign in — the backend user section only
 * ever assigns these roles, so a created user always reflects on the main
 * sign-in page. Kept as a named list so sign-in policy lives in one place.
 */
export const SIGN_IN_ROLES: RoleKey[] = ["super_admin", "head_of_it", "manager", "internal_control"];

/**
 * Operating leadership roles — the accounts that keep the console running.
 * Internal Control can sign in but is deliberately NOT leadership: it must
 * not satisfy "at least one active leadership account" guards.
 */
export const LEADERSHIP_ROLES: RoleKey[] = ["super_admin", "head_of_it", "manager"];

/** Roles that may be assigned when creating/editing users in the backend. */
export const ASSIGNABLE_ROLES: RoleKey[] = SIGN_IN_ROLES;

/** Hierarchy for user administration: higher can manage lower (or equal) accounts. */
const ROLE_RANK: Record<RoleKey, number> = {
  super_admin: 3,
  head_of_it: 2,
  manager: 1,
  internal_control: 0,
};

export function roleRank(key: string | undefined | null): number {
  return ROLE_RANK[(key ?? "") as RoleKey] ?? 0;
}

export const ROLE_MAP = new Map(ROLES.map((r) => [r.key, r]));

export function getRole(key: string | undefined | null): RoleDefinition {
  // Fail safe to least privilege: an unknown/legacy role key must never
  // inherit a write-capable role by accident.
  return ROLE_MAP.get((key ?? "") as RoleKey) ?? ROLE_MAP.get("internal_control") ?? ROLES[0];
}

export function can(roleKey: string | undefined | null, permission: Permission): boolean {
  return getRole(roleKey).permissions.includes(permission);
}

export function canAny(roleKey: string | undefined | null, permissions: Permission[]): boolean {
  const role = getRole(roleKey);
  return permissions.some((p) => role.permissions.includes(p));
}
