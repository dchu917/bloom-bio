"use client";

import type React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard,
  ClipboardList,
} from "lucide-react";
import "./globals.css";

const NAV_ITEMS = [
  { href: "/", label: "Overview", icon: LayoutDashboard },
  { href: "/soc-reference", label: "SOC References", icon: ClipboardList },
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
          <aside className="w-60 bg-[#142e4e] text-[#e2d9f3] flex flex-col">
            <div className="px-6 py-5 border-b border-white/10">
              <h1 className="text-lg font-semibold text-white tracking-tight">
                Bloom Bio
              </h1>
              <p className="text-xs tracking-widest uppercase text-[#7AAEED] mt-1">
                Clinical Data
              </p>
            </div>
            <nav className="flex-1 px-3 py-4 space-y-0.5">
              {NAV_ITEMS.map((item) => {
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
                        : "text-[#a8c4e0] hover:text-white hover:bg-white/5"
                    }`}
                  >
                    <Icon size={16} className={isActive ? "text-[#7AAEED]" : "text-[#6b8db5]"} />
                    {item.label}
                  </Link>
                );
              })}
            </nav>
          </aside>

          {/* Main content */}
          <main className="flex-1 overflow-auto bg-[#faf8f6]">
            <div className="max-w-6xl mx-auto px-8 py-8">{children}</div>
          </main>
        </div>
      </body>
    </html>
  );
}
