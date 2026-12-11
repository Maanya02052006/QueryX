"use client";

import { useState, useSyncExternalStore, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Database,
  FileText,
  Home,
  LayoutDashboard,
  Menu,
  Moon,
  Settings,
  Sun,
  TerminalSquare,
  X,
} from "lucide-react";
import { useTheme } from "@/components/ThemeProvider";

export interface NavItem {
  label: string;
  href: string;
  title: string;
  icon: typeof Home;
}

export const APP_NAV_ITEMS: NavItem[] = [
  { label: "Home", href: "/", title: "Home", icon: Home },
  {
    label: "Dashboard",
    href: "/dashboard",
    title: "Dashboard",
    icon: LayoutDashboard,
  },
  {
    label: "Query Workspace",
    href: "/workspace",
    title: "Query Workspace",
    icon: TerminalSquare,
  },
  {
    label: "Manage Data",
    href: "/manage-data",
    title: "Manage Data",
    icon: Database,
  },
  { label: "Reports", href: "/reports", title: "Reports", icon: FileText },
  { label: "Settings", href: "/settings", title: "Settings", icon: Settings },
];

const emptySubscribe = () => () => {};

function useIsHydrated(): boolean {
  return useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );
}

function isRouteActive(pathname: string, href: string): boolean {
  if (href === "/") return pathname === "/";
  return pathname === href || pathname.startsWith(`${href}/`);
}

function getPageTitle(pathname: string): string {
  const matched = APP_NAV_ITEMS.find((item) => isRouteActive(pathname, item.href));
  return matched?.title ?? "QueryX";
}

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname() || "/";
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const { theme, toggleTheme } = useTheme();
  const hydrated = useIsHydrated();

  const pageTitle = getPageTitle(pathname);
  const isWorkspace = isRouteActive(pathname, "/workspace");

  const navContent = (
    <aside className="w-[236px] shrink-0 h-full bg-[#F8F8F7] dark:bg-[#141417] border-r border-[#E5E5E3] dark:border-[#27272E] flex flex-col select-none">
      {/* Sidebar Brand */}
      <div className="h-14 px-4 border-b border-[#E5E5E3] dark:border-[#27272E] flex items-center justify-between">
        <Link
          href="/"
          onClick={() => setMobileNavOpen(false)}
          className="flex items-center gap-2.5 group"
        >
          <div className="w-7 h-7 rounded-lg bg-[#111113] dark:bg-[#F4F4F6] text-white dark:text-[#111113] flex items-center justify-center font-mono text-[11px] font-bold tracking-tight">
            QX
          </div>
          <div className="leading-tight">
            <span className="font-semibold text-[15px] tracking-tight text-[#111113] dark:text-[#F4F4F6]">
              QueryX
            </span>
          </div>
        </Link>

        <button
          type="button"
          onClick={() => setMobileNavOpen(false)}
          className="md:hidden rounded-lg p-1.5 text-[#6B6B73] dark:text-[#9A9AA6] hover:text-[#111113] dark:hover:text-[#F4F4F6] hover:bg-[#EFEFED] dark:hover:bg-[#1F1F24]"
          aria-label="Close navigation menu"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Navigation Links */}
      <nav aria-label="Main navigation" className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
        <div className="px-2.5 pb-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#8E8E95] dark:text-[#71717A]">
          Navigation
        </div>
        {APP_NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = isRouteActive(pathname, item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={() => setMobileNavOpen(false)}
              aria-current={active ? "page" : undefined}
              className={`flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13px] font-medium transition-colors border ${
                active
                  ? "bg-white dark:bg-[#1F1F24] border-[#E5E5E3] dark:border-[#363640] text-[#111113] dark:text-[#F4F4F6] shadow-[0_1px_2px_rgba(0,0,0,0.03)]"
                  : "border-transparent text-[#5A5A62] dark:text-[#A1A1AA] hover:text-[#111113] dark:hover:text-[#F4F4F6] hover:bg-[#EFEFED] dark:hover:bg-[#1A1A1F]"
              }`}
            >
              <Icon
                className={`w-4 h-4 shrink-0 ${
                  active
                    ? "text-[#1D4ED8] dark:text-[#3B82F6]"
                    : "text-[#6B6B73] dark:text-[#9A9AA6]"
                }`}
              />
              <span className="truncate">{item.label}</span>
            </Link>
          );
        })}
      </nav>

      {/* Subtle Footer */}
      <div className="px-4 py-3 border-t border-[#E5E5E3] dark:border-[#27272E]">
        <div className="text-[11px] text-[#6B6B73] dark:text-[#9A9AA6] leading-relaxed">
          Natural Language MySQL Assistant
        </div>
      </div>
    </aside>
  );

  return (
    <div className="h-screen w-full flex bg-white dark:bg-[#0C0C0E] text-[#111113] dark:text-[#F4F4F6] overflow-hidden">
      {/* Desktop Persistent Sidebar */}
      <div className="hidden md:block h-full">{navContent}</div>

      {/* Mobile Navigation Drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 md:hidden flex">
          <div className="h-full">{navContent}</div>
          <div
            className="flex-1 bg-black/30 dark:bg-black/55 backdrop-blur-[1px]"
            onClick={() => setMobileNavOpen(false)}
            aria-hidden="true"
          />
        </div>
      )}

      {/* Main Application Frame */}
      <div className="flex-1 min-w-0 flex flex-col h-full">
        {/* Global Top Header */}
        <header className="h-14 shrink-0 px-4 sm:px-6 border-b border-[#E5E5E3] dark:border-[#27272E] bg-white dark:bg-[#0C0C0E] flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              className="md:hidden p-1.5 rounded-lg border border-[#E5E5E3] dark:border-[#27272E] bg-[#F8F8F7] dark:bg-[#141417] text-[#5A5A62] dark:text-[#A1A1AA] hover:text-[#111113] dark:hover:text-[#F4F4F6] transition-colors"
              aria-label="Open navigation menu"
            >
              <Menu className="w-4 h-4" />
            </button>

            <Link
              href="/"
              className="md:hidden flex items-center gap-2 shrink-0"
            >
              <div className="w-6 h-6 rounded-md bg-[#111113] dark:bg-[#F4F4F6] text-white dark:text-[#111113] flex items-center justify-center font-mono text-[10px] font-bold">
                QX
              </div>
              <span className="font-semibold text-sm tracking-tight text-[#111113] dark:text-[#F4F4F6]">
                QueryX
              </span>
            </Link>

            <span className="md:hidden text-[#D4D4D0] dark:text-[#363640]">
              /
            </span>

            <h1 className="text-[15px] font-semibold tracking-tight text-[#111113] dark:text-[#F4F4F6] truncate">
              {pageTitle}
            </h1>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={toggleTheme}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5E5E3] dark:border-[#27272E] bg-[#F8F8F7] dark:bg-[#141417] hover:bg-[#EFEFED] dark:hover:bg-[#1F1F24] px-2.5 py-1.5 text-xs font-medium text-[#3F3F46] dark:text-[#D4D4D8] transition-colors"
              aria-label={
                hydrated && theme === "dark"
                  ? "Switch to light mode"
                  : "Switch to dark mode"
              }
              title={
                hydrated && theme === "dark"
                  ? "Switch to light mode"
                  : "Switch to dark mode"
              }
            >
              {hydrated ? (
                theme === "dark" ? (
                  <>
                    <Sun className="w-3.5 h-3.5 text-[#F59E0B]" />
                    <span className="hidden sm:inline">Light</span>
                  </>
                ) : (
                  <>
                    <Moon className="w-3.5 h-3.5 text-[#1D4ED8]" />
                    <span className="hidden sm:inline">Dark</span>
                  </>
                )
              ) : (
                <>
                  <Moon className="w-3.5 h-3.5 opacity-60" />
                  <span className="hidden sm:inline">Theme</span>
                </>
              )}
            </button>
          </div>
        </header>

        {/* Page Content */}
        <div
          className={`flex-1 min-h-0 flex flex-col ${
            isWorkspace ? "overflow-hidden" : "overflow-y-auto"
          }`}
        >
          {children}
        </div>
      </div>
    </div>
  );
}
