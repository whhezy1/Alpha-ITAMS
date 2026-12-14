import type { Permission, RoleKey } from "./rbac";

export type NavItem = {
  href: string;
  label: string;
  icon: string;
  permissions: Permission[];
  group: string;
  hint?: string;
  /** Roles that should never see this item, even if permissions would allow it. */
  hideFor?: RoleKey[];
};

export const NAV_ITEMS: NavItem[] = [
  {
    href: "/dashboard",
    label: "Command Center",
    icon: "dashboard",
    permissions: ["asset:read"],
    group: "Overview",
    hint: "Executive KPIs, alerts, and activity",
  },
  {
    href: "/assets",
    label: "Asset Registry",
    icon: "assets",
    permissions: ["asset:read"],
    group: "Inventory & Lifecycle",
    hint: "Central CMDB, QR labels, lifecycle",
  },
  {
    href: "/intake",
    label: "Procurement Intake",
    icon: "intake",
    permissions: ["intake:write", "finance:view"],
    group: "Inventory & Lifecycle",
    hint: "POs, vendors, stock intake",
  },
  {
    href: "/custody",
    label: "Custody & Handover",
    icon: "custody",
    permissions: ["custody:read"],
    group: "Inventory & Lifecycle",
    hint: "Digital sign-off, transfers, returns",
  },
  {
    href: "/repairs",
    label: "Repairs & Loaners",
    icon: "repairs",
    permissions: ["asset:read"],
    group: "Inventory & Lifecycle",
    hint: "RMA tickets, loaner pool",
  },
  {
    href: "/audits",
    label: "Cycle Counts",
    icon: "audits",
    permissions: ["audit:write", "auditlog:read"],
    group: "Compliance",
    hint: "QR spot-check audits, variance",
  },
  {
    href: "/disposal",
    label: "Disposal & Sanitization",
    icon: "disposal",
    permissions: ["disposal:request", "disposal:approve:it", "auditlog:read"],
    group: "Compliance",
    hint: "Dual approval, destruction certificates",
  },
  {
    href: "/audit-log",
    label: "Audit Trail",
    icon: "auditlog",
    permissions: ["auditlog:read"],
    group: "Compliance",
    hint: "Append-only chain of custody",
  },
  {
    href: "/licenses",
    label: "Software & Renewals",
    icon: "licenses",
    permissions: ["license:read"],
    group: "Commercial",
    hint: "Seats, dormancy, 90/60/30 alerts",
  },
  {
    href: "/reports",
    label: "TCO & Compliance",
    icon: "reports",
    permissions: ["report:read"],
    group: "Commercial",
    hint: "Depreciation, ISO exports",
  },
  {
    href: "/onboarding",
    label: "Onboarding / Offboarding",
    icon: "onboarding",
    permissions: ["custody:write", "license:write", "asset:write", "auditlog:read"],
    group: "People Ops",
    hint: "Hardware tasks, exit clearance",
  },
  {
    href: "/settings",
    label: "Configuration",
    icon: "settings",
    permissions: ["settings:write", "auditlog:read"],
    group: "Administration",
    hint: "Categories, thresholds, integrations",
    // Read-only Internal Control auditors keep to oversight surfaces.
    hideFor: ["internal_control"],
  },
  {
    href: "/guide",
    label: "How to use ITAMS",
    icon: "guide",
    permissions: ["asset:read"],
    group: "Help",
    hint: "Tutorials, role quick starts, shortcuts",
  },
];

export const NAV_GROUPS = ["Overview", "Inventory & Lifecycle", "Compliance", "Commercial", "People Ops", "Administration", "Help"];

export function visibleItems(permissions: string[], roleKey?: string): NavItem[] {
  return NAV_ITEMS.filter(
    (item) =>
      item.permissions.some((p) => permissions.includes(p)) &&
      !(roleKey && item.hideFor?.includes(roleKey as RoleKey)),
  );
}
