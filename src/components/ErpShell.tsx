"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

interface ErpShellProps {
  username: string;
  heading: string;
  subheading: string;
  logoutAction: () => Promise<void>;
  children: React.ReactNode;
}

const NAV_ITEMS = [
  { href: "/dashboard", label: "Dashboard", icon: "bi-speedometer2", prefixes: ["/dashboard"] },
  { href: "/students", label: "Students", icon: "bi-people-fill", prefixes: ["/students"] },
  { href: "/teachers", label: "Teachers", icon: "bi-person-badge-fill", prefixes: ["/teachers"] },
  { href: "/classes", label: "Classes & Sections", icon: "bi-building", prefixes: ["/classes"] },
  { href: "/attendance", label: "Attendance", icon: "bi-calendar2-check-fill", prefixes: ["/attendance"] },
  { href: "/fees", label: "Fees", icon: "bi-cash-coin", prefixes: ["/fees"] },
  { href: "/exams", label: "Examinations", icon: "bi-award-fill", prefixes: ["/exams"] },
];

export default function ErpShell({
  username,
  heading,
  subheading,
  logoutAction,
  children,
}: ErpShellProps) {
  const pathname = usePathname();

  return (
    <div className="erp-shell">
      <aside className="erp-sidebar" aria-label="Main navigation">
        <div className="erp-brand">
          <p className="erp-brand-title">
            <i className="bi bi-mortarboard-fill me-2" aria-hidden="true" />
            School ERP
          </p>
          <span className="erp-brand-sub">Student Management System</span>
        </div>

        <nav className="erp-nav">
          {NAV_ITEMS.map((item) => {
            const isActive = item.prefixes.some((p) => pathname.startsWith(p));
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`erp-nav-link ${isActive ? "active" : ""}`}
              >
                <i className={`bi ${item.icon}`} aria-hidden="true" />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="p-3 border-top border-secondary-subtle">
          <form action={logoutAction}>
            <button type="submit" className="btn btn-outline-light btn-sm w-100">
              <i className="bi bi-box-arrow-right me-1" aria-hidden="true" />
              Logout
            </button>
          </form>
        </div>
      </aside>

      <div className="erp-main">
        <header className="erp-topbar">
          <div>
            <h1 className="h5 mb-0 fw-bold">{heading}</h1>
            <small className="text-muted">{subheading}</small>
          </div>
          <div className="d-flex align-items-center gap-3">
            <span className="badge bg-primary-subtle text-primary-emphasis px-3 py-2">
              <i className="bi bi-person-circle me-1" aria-hidden="true" />
              Admin: {username}
            </span>
          </div>
        </header>

        <main className="erp-content">{children}</main>
      </div>
    </div>
  );
}
