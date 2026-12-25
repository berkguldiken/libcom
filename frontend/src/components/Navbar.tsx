"use client";

import { useState, useEffect, useRef } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSession, signIn, signOut } from "next-auth/react";
import {
  Search,
  Compass,
  BookMarked,
  Sparkles,
  Clock,
  LogOut,
  LogIn,
  User,
  Download,
} from "lucide-react";
import SettingsMenu from "@/components/SettingsMenu";
import CommandSearch from "@/components/CommandSearch";

interface NavbarProps {
  showLogo?: boolean;
}

const NAV_LINKS = [
  { href: "/", label: "Discover", mobileLabel: "Discover", icon: Compass },
  { href: "/library", label: "Library", mobileLabel: "Library", icon: BookMarked },
  { href: "/recommended", label: "Recommended", mobileLabel: "Picks", icon: Sparkles },
  { href: "/history", label: "History", mobileLabel: "History", icon: Clock },
];

export default function Navbar({ showLogo = true }: NavbarProps) {
  const pathname = usePathname();
  const { data: session, status } = useSession();

  const [scrolled, setScrolled] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const userMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const onScroll = () => {
      const next = window.scrollY > 36;
      setScrolled((prev) => (prev === next ? prev : next));
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearchOpen(true);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  useEffect(() => {
    const handleAuthError = () => {
      window.location.reload();
    };
    window.addEventListener("auth:error", handleAuthError);
    return () => window.removeEventListener("auth:error", handleAuthError);
  }, []);

  useEffect(() => {
    if (!userMenuOpen) return;
    const onOutside = (e: MouseEvent) => {
      if (userMenuRef.current && !userMenuRef.current.contains(e.target as Node)) {
        setUserMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", onOutside);
    return () => document.removeEventListener("mousedown", onOutside);
  }, [userMenuOpen]);

  const isLinkActive = (href: string) => {
    if (href === "/") return pathname === "/";
    return pathname?.startsWith(href);
  };

  const userInitial = (
    session?.user?.name?.[0] ||
    session?.user?.email?.[0] ||
    "L"
  ).toUpperCase();

  return (
    <>
      <header
        className={`fixed top-0 inset-x-0 z-50 h-16 transition-colors duration-200 ${
          scrolled
            ? "bg-[#0b0d14]/94 shadow-[0_12px_32px_rgba(0,0,0,0.52)]"
            : "bg-gradient-to-b from-[#0b0d14]/82 to-transparent"
        }`}
      >
        <div className="max-w-[1460px] mx-auto h-full px-4 sm:px-7 flex items-center justify-between gap-4">
          {/* Left: Brand */}
          <Link
            href="/"
            className={`flex items-center gap-2.5 shrink-0 transition-opacity duration-200 ${
              showLogo ? "opacity-100" : "opacity-0 pointer-events-none"
            }`}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/logo_192.png"
              alt="Libcom"
              className="w-8 h-8 object-contain"
            />
            <span className="font-display font-extrabold text-[17px] tracking-[0.06em] text-[#f7f4ec]">
              LIBCOM
            </span>
          </Link>

          {/* Center: Desktop Sumi-e Brush Nav */}
          <nav className="hidden md:flex items-center gap-6">
            {NAV_LINKS.map((item) => {
              const active = isLinkActive(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  data-ink="nav"
                  data-active={active ? "true" : "false"}
                  className={`pressable px-3 py-1.5 text-[14px] font-bold tracking-tight transition-colors ${
                    active ? "text-white" : "text-[#9ea2b4] hover:text-[#f7f4ec]"
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>

          {/* Right: Command Search + Settings + Auth */}
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              className="pressable h-9 px-3 sm:px-3.5 rounded-full bg-white/[0.06] hover:bg-white/[0.11] text-[#a5a8b8] hover:text-[#f7f4ec] flex items-center gap-2 text-xs font-medium transition-colors"
              aria-label="Search manga"
            >
              <Search className="w-3.5 h-3.5 text-[#e63946]" />
              <span className="hidden sm:inline">Search</span>
              <kbd className="hidden lg:inline font-mono text-[10px] px-1.5 py-0.5 rounded bg-white/[0.08] text-[#cfd3e0]">
                ⌘K
              </kbd>
            </button>

            <SettingsMenu />

            {status === "loading" ? (
              <div className="h-9 w-9 rounded-full bg-white/[0.06] animate-pulse" />
            ) : session ? (
              <div ref={userMenuRef} className="relative">
                <button
                  type="button"
                  onClick={() => setUserMenuOpen((v) => !v)}
                  className="pressable h-9 w-9 rounded-full overflow-hidden bg-gradient-to-br from-[#e63946] to-[#9b222c] text-white font-display font-bold text-xs flex items-center justify-center shadow-[0_4px_14px_rgba(230,57,70,0.35)]"
                  title={session.user?.name || "Account"}
                  aria-label="Account menu"
                >
                  {session.user?.image ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={session.user.image}
                      alt={session.user.name || "User"}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    userInitial
                  )}
                </button>

                {userMenuOpen && (
                  <div className="sumi-popover absolute right-0 mt-3 w-60 rounded-2xl p-2 z-50 stage-enter">
                    <div className="px-3 py-2.5 border-b border-white/[0.06]">
                      <div className="text-sm font-semibold text-[#f7f4ec] truncate">
                        {session.user?.name || "Reader"}
                      </div>
                      {session.user?.email && (
                        <div className="text-xs text-[#676c82] truncate">
                          {session.user.email}
                        </div>
                      )}
                    </div>
                    <div className="py-1.5 space-y-0.5">
                      <Link
                        href="/profile"
                        onClick={() => setUserMenuOpen(false)}
                        className="pressable w-full px-3 py-2 rounded-xl text-xs font-semibold text-[#e3e6f2] hover:bg-white/[0.07] hover:text-white flex items-center gap-2.5"
                      >
                        <User className="w-3.5 h-3.5 text-[#e63946]" />
                        Profile &amp; Overview
                      </Link>
                      <Link
                        href="/profile?tab=verdicts"
                        onClick={() => setUserMenuOpen(false)}
                        className="pressable w-full px-3 py-2 rounded-xl text-xs font-semibold text-[#e3e6f2] hover:bg-white/[0.07] hover:text-white flex items-center gap-2.5"
                      >
                        <Sparkles className="w-3.5 h-3.5 text-[#c084fc]" />
                        My Verdicts
                      </Link>
                      <Link
                        href="/profile?tab=backup"
                        onClick={() => setUserMenuOpen(false)}
                        className="pressable w-full px-3 py-2 rounded-xl text-xs font-semibold text-[#e3e6f2] hover:bg-white/[0.07] hover:text-white flex items-center gap-2.5"
                      >
                        <Download className="w-3.5 h-3.5 text-[#3ab8c8]" />
                        Import / Export
                      </Link>
                    </div>
                    <div className="pt-1.5 border-t border-white/[0.06]">
                      <button
                        type="button"
                        onClick={() => {
                          setUserMenuOpen(false);
                          signOut();
                        }}
                        className="pressable w-full px-3 py-2 rounded-xl text-left text-xs font-semibold text-[#f87171] hover:bg-white/[0.06] flex items-center gap-2.5"
                      >
                        <LogOut className="w-3.5 h-3.5" />
                        Sign Out
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <button
                type="button"
                onClick={() => signIn("google")}
                className="pressable h-9 px-3.5 rounded-full bg-white/[0.08] hover:bg-white/[0.15] text-xs font-semibold text-[#f7f4ec] flex items-center gap-1.5"
              >
                <LogIn className="w-3.5 h-3.5 text-[#e63946]" />
                <span>Sign In</span>
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Mobile Bottom Sumi-e Ink Dock */}
      <nav
        aria-label="Mobile Navigation"
        className="md:hidden fixed bottom-3 inset-x-3 z-50 sumi-glass rounded-full px-3 py-1.5 flex items-center justify-around"
      >
        {NAV_LINKS.map((item) => {
          const active = isLinkActive(item.href);
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              data-ink="dock"
              data-active={active ? "true" : "false"}
              className={`pressable px-3 py-1.5 text-[11px] font-bold flex items-center gap-1.5 ${
                active ? "text-white" : "text-[#9ea2b4]"
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{item.mobileLabel}</span>
            </Link>
          );
        })}
      </nav>

      <CommandSearch open={searchOpen} onClose={() => setSearchOpen(false)} />
    </>
  );
}
