"use client";

import Link, { useLinkStatus } from "next/link";
import { usePathname } from "next/navigation";
import { useState, useSyncExternalStore, type ReactNode } from "react";

const subscribeToBrowser = () => () => {};
// The "LOCAL TESTING" badge only shows when the app is opened on this PC.
const onLocalHost = () => ["localhost", "127.0.0.1"].includes(window.location.hostname);
function WorkspaceContent({ children }: { children: ReactNode }) {
  // Existing reports initialize from browser-local snapshots. Render them after
  // hydration so saved values cannot disagree with the server's empty state.
  const ready = useSyncExternalStore(subscribeToBrowser, () => true, () => false);
  return ready ? children : <div className="page-introduction p-8" role="status">Loading workspace…</div>;
}

const pages = [
  { href: "/overview", label: "Overview", path: "M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z" },
  { href: "/jobs", label: "Jobs", path: "M8 6h13 M8 12h13 M8 18h13 M3 6h1 M3 12h1 M3 18h1" },
  { href: "/workload", label: "Workload", path: "M4 20V10h4v10 M10 20V4h4v16 M16 20v-7h4v7" },
  { href: "/financials", label: "Financials", path: "M12 2v20 M17 6H9a4 4 0 000 8h6a4 4 0 010 8H5" },
  { href: "/capacity", label: "Auditor capacity", path: "M16 21v-2a4 4 0 00-4-4H6a4 4 0 00-4 4v2 M9 3a4 4 0 110 8 4 4 0 010-8 M17 4a4 4 0 010 7 M22 21v-2a4 4 0 00-3-4" },
  { href: "/support", label: "Support work", path: "M3 14v-3a9 9 0 0118 0v3 M3 12h4v8H3z M17 12h4v8h-4z M17 20l-5 2" },
  { href: "/demand", label: "Demand vs supply", path: "M3 17l6-6 4 4 8-8 M21 7v-4 M21 3h-4" },
];
function NavigationProgress() {
  const { pending } = useLinkStatus();
  return pending ? <span className="navigation-progress" role="status" aria-label="Opening page" /> : null;
}

export default function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const isLocal = useSyncExternalStore(subscribeToBrowser, onLocalHost, () => false);
  if (pathname === "/login") return children;
  return (
    <div className="application-shell">
      <a href="#page-content" className="skip-navigation">Skip to content</a>
      <div className="mobile-navigation">
        <span>AFSS Workspace</span>
        <button type="button" aria-expanded={open} aria-controls="workspace-navigation" onClick={() => setOpen(!open)}>{open ? "Close menu" : "Menu"}</button>
      </div>
      <aside id="workspace-navigation" className={`application-sidebar ${open ? "is-open" : ""}`}>
        <div className="sidebar-embers" aria-hidden="true">{Array.from({ length: 10 }, (_, index) => <span key={index} />)}</div>
        <div className="sidebar-heading"><span className="sidebar-brand-mark" aria-hidden="true"><svg className="sidebar-flame" viewBox="0 0 24 28" fill="none"><path d="M13 1c2 6-3 8-1 12 2-1 3-3 3-5 5 4 7 8 5 13-2 5-9 7-14 3C0 19 4 12 7 9c-1 5 1 6 2 6C7 9 13 7 13 1Z" fill="#fff1ce"/><path d="M12 15c1 3 5 4 3 8-1 3-6 3-7 0-1-3 3-5 4-8Z" fill="#d54b22"/></svg></span><div><strong>Operations</strong><span>Business intelligence</span></div></div>
        <p className="sidebar-label">WORKSPACE</p>
        <nav aria-label="Main navigation">
          {pages.map(page => <Link key={page.href} href={page.href} onClick={() => setOpen(false)} aria-current={pathname === page.href ? "page" : undefined}><svg aria-hidden="true" className="nav-symbol" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d={page.path} /></svg>{page.label}<NavigationProgress /></Link>)}
        </nav>
        <div className="sidebar-footer">{isLocal && <span className="local-badge">LOCAL TESTING</span>}<p>Simpro operations &amp; performance</p></div>
      </aside>
      <main id="page-content" className="application-content" tabIndex={-1}><WorkspaceContent>{children}</WorkspaceContent></main>
    </div>
  );
}
