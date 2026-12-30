import { Link } from "@tanstack/react-router";

export interface Crumb {
    label: string;
    to?: string;
    search?: object;
}

export function Breadcrumbs({ crumbs }: { crumbs: Crumb[] }) {
    return (
        <nav
            aria-label="Breadcrumb"
            className="flex min-w-0 items-center text-sm whitespace-nowrap text-muted-foreground max-md:hidden"
        >
            {crumbs.map((crumb, index) =>
                index === crumbs.length - 1 ? (
                    <span key={index} className="truncate text-foreground" title={crumb.label} aria-current="page">
                        {crumb.label}
                    </span>
                ) : (
                    <span key={index} className="contents">
                        {crumb.to ? (
                            <Link to={crumb.to} search={(crumb.search ?? {}) as never} className="rounded-sm hover:text-foreground hover:underline">
                                {crumb.label}
                            </Link>
                        ) : (
                            <span>{crumb.label}</span>
                        )}
                        <span className="mx-2" aria-hidden>
                            /
                        </span>
                    </span>
                ),
            )}
        </nav>
    );
}
