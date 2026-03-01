"use client";

import type React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard,
  ClipboardList,
  TrendingUp,
  BookOpen,
  Trophy,
  FlaskConical,
  Wrench,
} from "lucide-react";
import "./globals.css";

type NavItem =
  | { type: "link"; href: string; label: string; icon: typeof LayoutDashboard }
  | { type: "group"; label: string };

const NAV_ITEMS: NavItem[] = [
  { type: "link", href: "/", label: "Overview", icon: LayoutDashboard },
  { type: "link", href: "/trading-arena", label: "Trading Arena", icon: TrendingUp },
  { type: "link", href: "/strategies", label: "Strategies", icon: BookOpen },
  { type: "link", href: "/leaderboard", label: "Leaderboard", icon: Trophy },
  { type: "group", label: "Data" },
  { type: "link", href: "/clinical-trials", label: "Clinical Trials", icon: FlaskConical },
  { type: "link", href: "/soc-reference", label: "SOC References", icon: ClipboardList },
  { type: "link", href: "/tools", label: "Agent Tools", icon: Wrench },
];

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const pathname = usePathname();

  return (
    <html lang="en">
      <head>
        <title>Bloom Bio</title>
        <meta name="description" content="Clinical data dashboard" />
      </head>
      <body className="antialiased">
        <div className="flex h-screen">
          {/* Dark sidebar */}
          <aside className="w-60 bg-[#111] text-[#e5e5e5] flex flex-col">
            <div className="px-6 py-5 border-b border-white/10">
              <h1 className="text-lg font-semibold text-white tracking-tight">
                Bloom Bio
              </h1>
            </div>
            <nav className="flex-1 px-3 py-4 space-y-0.5">
              {NAV_ITEMS.map((item) => {
                if (item.type === "group") {
                  return (
                    <div
                      key={item.label}
                      className="pt-5 pb-1 px-3 text-[10px] font-semibold uppercase tracking-widest text-white/30"
                    >
                      {item.label}
                    </div>
                  );
                }
                const Icon = item.icon;
                const isActive =
                  item.href === "/"
                    ? pathname === "/"
                    : pathname.startsWith(item.href);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={`flex items-center gap-3 px-3 py-2 rounded-lg text-sm transition-colors ${
                      isActive
                        ? "bg-white/10 text-white font-medium"
                        : "text-white/50 hover:text-white hover:bg-white/5"
                    }`}
                  >
                    <Icon size={16} className={isActive ? "text-[#22c55e]" : "text-white/40"} />
                    {item.label}
                  </Link>
                );
              })}
            </nav>
          </aside>

          {/* Main content */}
          <main className="flex-1 overflow-auto bg-white">
            <div className="max-w-6xl mx-auto px-8 py-8">{children}</div>
          </main>
        </div>
      </body>
    </html>
  );
}
