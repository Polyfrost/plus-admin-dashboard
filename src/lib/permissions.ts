/** Mirrors the backend's `permissions::perm`. Bit positions never change. */
export const PERMISSIONS = [
    { key: "ADMINISTRATOR", label: "Administrator", description: "Every permission, and bypasses the role hierarchy." },
    { key: "MANAGE_ROLES", label: "Manage roles", description: "Create, edit and assign roles below your highest one." },
    { key: "VIEW_ANALYTICS", label: "View analytics", description: "Usage analytics. Revenue needs View revenue too." },
    { key: "MANAGE_COSMETICS", label: "Manage cosmetics", description: "Cosmetics, assets, bundles, collections and tags." },
    { key: "MANAGE_STORE", label: "Manage store", description: "Product listings and settings." },
    { key: "MANAGE_PLAYERS", label: "Manage players", description: "Players: owned cosmetics, invites, linked accounts, subscriptions and social." },
    { key: "MANAGE_LINKS", label: "Manage links", description: "Tracked share links." },
    { key: "VIEW_PLAYERS", label: "View players", description: "Look players up and read their transactions." },
    { key: "MANAGE_API_TOKENS", label: "Manage API tokens", description: "Keys for external services." },
    { key: "USE_SPECIAL_CHAT", label: "Use Special Chat", description: "Answer Special Chat from the dashboard." },
    { key: "VIEW_REVENUE", label: "View revenue", description: "Monetization analytics, and revenue, refunds and sales counts wherever they appear." },
    { key: "VIEW_ORDERS", label: "View orders", description: "The order list, with buyers and amounts." },
    { key: "MANAGE_DISCOUNTS", label: "Manage discounts", description: "Sales and coupons." },
    { key: "MANAGE_REFERRALS", label: "Manage referrals", description: "Creator codes." },
    { key: "MANAGE_EVENTS", label: "Manage events", description: "Daily reward events, gift codes and who claimed them." },
    { key: "ACT_AS_DELEGATE", label: "Act as delegate", description: "Read and answer the chats of players who delegated them to you." },
    { key: "EQUIP_ANY_COSMETIC", label: "Equip any cosmetic", description: "Wear every cosmetic without owning it, unreleased ones included. Not implied by Administrator." },
    { key: "VIEW_SUPPORT", label: "View support", description: "Read support tickets, macros, rules and stats." },
    { key: "MANAGE_SUPPORT", label: "Manage support", description: "Answer and work support tickets. Includes everything View support can read." },
    { key: "MANAGE_SUPPORT_RULES", label: "Manage support rules", description: "Turn rules to automatic replies and edit support projects." },
    { key: "ASSIGN_SUPPORT", label: "Assign support", description: "Assign tickets to others, and release or take over someone else's ticket." },
    { key: "SUPPORT_DEV", label: "Support developer", description: "Maintainers: tickets escalated to their projects or linked to their issues, and test builds." },
    { key: "SUPPORT_AGENT", label: "Support agent", description: "The support agent's own account. Don't give this to people." },
    { key: "MODERATE_CHAT", label: "Moderate chat", description: "Delete messages in any chat and see a message's earlier versions." },
    { key: "VIEW_REPORTS", label: "View reports", bit: 24, description: "Player reports, and appeal tickets in support." },
    { key: "VIEW_ISSUES", label: "View issues", bit: 25, description: "Read GitHub issues across every repo you can see, and save views." },
    { key: "MANAGE_ISSUES", label: "Manage issues", bit: 26, description: "Change severity, pin issues, set priority, edit any saved view and the scoring." },
] as const;

export type PermissionKey = (typeof PERMISSIONS)[number]["key"];

export const Perm = Object.fromEntries(
    PERMISSIONS.map((permission, index) => [
        permission.key,
        1n << BigInt("bit" in permission ? permission.bit : index),
    ]),
) as Record<PermissionKey, bigint>;

/** Whether `granted` covers every flag in `required`. */
export function has(granted: bigint, required: bigint): boolean {
    return (granted & Perm.ADMINISTRATOR) !== 0n || (granted & required) === required;
}

/** Flags an API token can never hold; mirrors the backend's `KEY_FORBIDDEN`. */
export const KEY_FORBIDDEN = Perm.ADMINISTRATOR | Perm.MANAGE_ROLES | Perm.MANAGE_API_TOKENS;

/** Labels for every named flag set in `flags`. */
export function permissionLabels(flags: bigint): string[] {
    return PERMISSIONS.filter((permission) => (flags & Perm[permission.key]) !== 0n).map(
        (permission) => permission.label,
    );
}

/** Whether `granted` has any flag in `mask`: a page with several tabs opens for any of them. */
export function hasAny(granted: bigint, mask: bigint): boolean {
    return (granted & (Perm.ADMINISTRATOR | mask)) !== 0n;
}

export function toHex(color: number): string {
    return `#${color.toString(16).padStart(6, "0")}`;
}

/** Sidebar sections, in order; a page opens for any of its flags. */
export const NAV = [
    {
        label: "Catalog",
        pages: [
            { to: "/cosmetics", label: "Cosmetics", icon: "shirt", perm: Perm.MANAGE_COSMETICS },
            { to: "/sets", label: "Sets", icon: "sets", perm: Perm.MANAGE_COSMETICS },
        ],
    },
    {
        label: "Commerce",
        pages: [
            {
                to: "/store",
                label: "Store",
                icon: "store",
                perm:
                    Perm.MANAGE_STORE |
                    Perm.MANAGE_COSMETICS |
                    Perm.VIEW_ORDERS |
                    Perm.MANAGE_DISCOUNTS |
                    Perm.MANAGE_REFERRALS,
            },
        ],
    },
    {
        label: "Community",
        pages: [
            {
                to: "/players",
                label: "Players",
                icon: "users",
                perm: Perm.MANAGE_COSMETICS | Perm.MANAGE_PLAYERS | Perm.VIEW_PLAYERS,
            },
            { to: "/events", label: "Events", icon: "calendar", perm: Perm.MANAGE_EVENTS },
            { to: "/gift-codes", label: "Gift codes", icon: "gift", perm: Perm.MANAGE_EVENTS },
            { to: "/chat", label: "Special Chat", icon: "chat", perm: Perm.USE_SPECIAL_CHAT | Perm.ACT_AS_DELEGATE },
            { to: "/account-linking", label: "Account linking", icon: "userCheck", perm: Perm.MANAGE_COSMETICS },
            { to: "/links", label: "Share links", icon: "link", perm: Perm.MANAGE_LINKS },
            { to: "/reports", label: "Reports", icon: "flag", perm: Perm.VIEW_REPORTS },
        ],
    },
    {
        label: "Support",
        pages: [
            {
                to: "/support/tickets",
                label: "Tickets",
                icon: "lifebuoy",
                perm: Perm.VIEW_SUPPORT | Perm.MANAGE_SUPPORT | Perm.SUPPORT_DEV,
            },
            {
                to: "/support/feed",
                label: "Feed",
                icon: "inbox",
                perm: Perm.VIEW_SUPPORT | Perm.MANAGE_SUPPORT | Perm.SUPPORT_DEV | Perm.MANAGE_ISSUES,
            },
            {
                to: "/support/incidents",
                label: "Incidents",
                icon: "siren",
                perm: Perm.VIEW_SUPPORT | Perm.MANAGE_SUPPORT,
            },
            {
                to: "/support/crashes",
                label: "Crashes",
                icon: "fingerprint",
                perm: Perm.VIEW_SUPPORT | Perm.MANAGE_SUPPORT | Perm.SUPPORT_DEV,
            },
            {
                to: "/support/test-builds",
                label: "Test builds",
                icon: "flask",
                perm: Perm.VIEW_SUPPORT | Perm.MANAGE_SUPPORT | Perm.SUPPORT_DEV,
            },
            { to: "/support/macros", label: "Macros", icon: "zap", perm: Perm.VIEW_SUPPORT | Perm.MANAGE_SUPPORT },
            {
                to: "/support/rules",
                label: "Rules",
                icon: "workflow",
                perm: Perm.VIEW_SUPPORT | Perm.MANAGE_SUPPORT | Perm.MANAGE_SUPPORT_RULES,
            },
            { to: "/support/stats", label: "Stats", icon: "bars", perm: Perm.VIEW_SUPPORT | Perm.MANAGE_SUPPORT },
            {
                to: "/support/settings",
                label: "Support settings",
                icon: "cog",
                perm: Perm.VIEW_SUPPORT | Perm.MANAGE_SUPPORT | Perm.MANAGE_SUPPORT_RULES,
            },
        ],
    },
    {
        label: "Issues",
        pages: [
            {
                to: "/issues",
                label: "Issues",
                icon: "issue",
                perm: Perm.VIEW_ISSUES | Perm.SUPPORT_DEV | Perm.VIEW_SUPPORT | Perm.MANAGE_SUPPORT,
            },
            { to: "/issues/scoring", label: "Scoring", icon: "gauge", perm: Perm.MANAGE_ISSUES },
        ],
    },
    {
        label: "Insights",
        pages: [{ to: "/analytics", label: "Analytics", icon: "chart", perm: Perm.VIEW_ANALYTICS }],
    },
    {
        label: "Administration",
        pages: [
            { to: "/access", label: "Access", icon: "shield", perm: Perm.MANAGE_ROLES | Perm.MANAGE_API_TOKENS },
            { to: "/staff-access", label: "Staff access log", icon: "audit", perm: Perm.ADMINISTRATOR },
            { to: "/settings", label: "Server settings", icon: "sliders", perm: Perm.ADMINISTRATOR },
            { to: "/audit", label: "Audit log", icon: "history", perm: Perm.ADMINISTRATOR },
        ],
    },
] as const;

export type NavPage = (typeof NAV)[number]["pages"][number];
export const PAGES: NavPage[] = NAV.flatMap((section): NavPage[] => [...section.pages]);
