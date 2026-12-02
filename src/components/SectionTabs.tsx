import { Link, useRouterState } from "@tanstack/react-router";
import { useRoles } from "@/hooks/useAuth";
import { useSuperAdmin } from "@/hooks/useSuperAdmin";
import { groupOf, visiblePages } from "@/lib/nav-groups";
import { cn } from "@/lib/utils";

/** Onglets reliant les pages d'un même groupe du menu (ex. Personnel · Enseignants · Affectations). */
export function SectionTabs() {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const { roles } = useRoles();
  const { isSuperAdmin } = useSuperAdmin();
  const group = groupOf(pathname);
  if (!group) return null;
  const pages = visiblePages(group, roles, isSuperAdmin);
  if (pages.length < 2) return null;
  return (
    <nav aria-label={group.label} className="no-print mb-5 flex flex-wrap gap-1 border-b">
      {pages.map((p) => {
        const active = pathname === p.to || pathname.startsWith(p.to + "/");
        return (
          <Link key={p.to} to={p.to}
            className={cn("-mb-px border-b-2 px-3 py-2 text-sm transition-colors", active ? "border-primary font-medium text-foreground" : "border-transparent text-muted-foreground hover:text-foreground")}>
            {p.label}
          </Link>
        );
      })}
    </nav>
  );
}
