'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { ChevronDown, Calendar, Menu, X } from 'lucide-react';
import ProdexaLogo from '@/components/common/ProdexaLogo';

interface LandingNavbarProps {
  onOpenDemo?: () => void;
}

export default function LandingNavbar({ onOpenDemo }: LandingNavbarProps) {
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <nav className="border-b border-slate-800 bg-[#1E293B] backdrop-blur-md sticky top-0 z-50 shadow-sm">
      <div className="flex items-center justify-between px-4 sm:px-8 py-2.5">
        {/* Logo Left - Prodexa ERP Logo */}
        <Link href="/" className="group">
          <ProdexaLogo variant="light" size="md" showText={true} />
        </Link>

        {/* Nav Links Center-Right (Desktop) */}
        <div className="hidden lg:flex items-center gap-8 text-sm font-semibold text-slate-200">
          <Link href="/#modules" className="hover:text-amber-400 transition-colors">
            Modules
          </Link>

          <div className="relative group cursor-pointer">
            <Link href="/#capabilities" className="flex items-center gap-1 hover:text-amber-400 transition-colors py-2">
              Capabilities <ChevronDown className="w-3.5 h-3.5 text-slate-400 group-hover:rotate-180 transition-transform" />
            </Link>
            <div className="absolute top-full left-0 hidden group-hover:block w-60 bg-[#1E293B] border border-slate-700 rounded-xl p-2 shadow-xl space-y-1 z-50">
              <Link href="/#capabilities" className="block px-3 py-2 text-xs text-slate-300 hover:text-amber-400 hover:bg-white/5 rounded-lg font-medium">
                FEFO &amp; Expiry Allocation
              </Link>
              <Link href="/#capabilities" className="block px-3 py-2 text-xs text-slate-300 hover:text-amber-400 hover:bg-white/5 rounded-lg font-medium">
                Multi-Level MRP Engine
              </Link>
              <Link href="/#capabilities" className="block px-3 py-2 text-xs text-slate-300 hover:text-amber-400 hover:bg-white/5 rounded-lg font-medium">
                Quality &amp; Compliance (QA)
              </Link>
              <Link href="/#capabilities" className="block px-3 py-2 text-xs text-slate-300 hover:text-amber-400 hover:bg-white/5 rounded-lg font-medium">
                GST Invoicing &amp; Accounting
              </Link>
            </div>
          </div>

          <div className="relative group cursor-pointer">
            <Link href="/industries" className="flex items-center gap-1 hover:text-amber-400 transition-colors py-2">
              Industries <ChevronDown className="w-3.5 h-3.5 text-slate-400 group-hover:rotate-180 transition-transform" />
            </Link>
            <div className="absolute top-full left-0 hidden group-hover:block w-64 bg-[#1E293B] border border-slate-700 rounded-xl p-2 shadow-xl space-y-1 z-50">
              <Link href="/industries#food-bev" className="block px-3 py-2 text-xs text-slate-300 hover:text-amber-400 hover:bg-white/5 rounded-lg font-medium">
                Food &amp; Beverage Processing
              </Link>
              <Link href="/industries#auto-machining" className="block px-3 py-2 text-xs text-slate-300 hover:text-amber-400 hover:bg-white/5 rounded-lg font-medium">
                Automotive Parts &amp; Machining
              </Link>
              <Link href="/industries#pharma-chem" className="block px-3 py-2 text-xs text-slate-300 hover:text-amber-400 hover:bg-white/5 rounded-lg font-medium">
                Chemicals &amp; Pharmaceuticals
              </Link>
              <Link href="/industries#electronics" className="block px-3 py-2 text-xs text-slate-300 hover:text-amber-400 hover:bg-white/5 rounded-lg font-medium">
                Electronics &amp; Precision Assembly
              </Link>
              <Link href="/industries" className="block px-3 py-2 text-xs text-amber-400 font-semibold hover:bg-white/5 rounded-lg border-t border-slate-700 mt-1 pt-2">
                View All Industries
              </Link>
            </div>
          </div>

          <Link href="/#calculator" className="hover:text-amber-400 transition-colors">
            ROI Estimator
          </Link>

          <Link href="/docs" className="hover:text-amber-400 transition-colors">
            Documentation
          </Link>
        </div>

        {/* Actions + Mobile Menu Button */}
        <div className="flex gap-2 sm:gap-3 items-center">
          <Link
            href="/login"
            className="text-sm font-semibold text-slate-200 hover:text-amber-400 transition-colors px-2 py-1 hidden sm:inline-block"
          >
            Sign In
          </Link>
          {onOpenDemo ? (
            <button
              onClick={onOpenDemo}
              className="px-3.5 sm:px-5 py-2 sm:py-2.5 rounded-lg bg-amber-500 text-slate-950 text-xs font-bold hover:bg-amber-400 transition-all shadow-sm flex items-center gap-1.5 sm:gap-2 cursor-pointer"
            >
              <Calendar className="w-3.5 h-3.5 text-slate-950" />
              <span>Book a Demo</span>
            </button>
          ) : (
            <Link
              href="/register"
              className="px-3.5 sm:px-5 py-2 sm:py-2.5 rounded-lg bg-amber-500 text-slate-950 text-xs font-bold hover:bg-amber-400 transition-all shadow-sm flex items-center gap-1.5 sm:gap-2"
            >
              <Calendar className="w-3.5 h-3.5 text-slate-950" />
              <span>Book a Demo</span>
            </Link>
          )}
          <button
            type="button"
            onClick={() => setMobileOpen(o => !o)}
            aria-label={mobileOpen ? 'Close menu' : 'Open menu'}
            aria-expanded={mobileOpen}
            className="lg:hidden inline-flex items-center justify-center rounded-lg p-2 text-slate-200 hover:bg-white/10 transition-colors cursor-pointer"
          >
            {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {/* Mobile Dropdown Navigation */}
      {mobileOpen && (
        <div className="lg:hidden border-t border-slate-700/80 bg-[#162032] px-4 py-3 space-y-1 text-sm font-medium text-slate-200">
          <Link href="/#modules" onClick={() => setMobileOpen(false)} className="block rounded-lg px-3 py-2.5 hover:bg-white/5 hover:text-amber-400">
            Modules
          </Link>
          <Link href="/#capabilities" onClick={() => setMobileOpen(false)} className="block rounded-lg px-3 py-2.5 hover:bg-white/5 hover:text-amber-400">
            Capabilities
          </Link>
          <Link href="/industries" onClick={() => setMobileOpen(false)} className="block rounded-lg px-3 py-2.5 hover:bg-white/5 hover:text-amber-400">
            Industries
          </Link>
          <Link href="/#calculator" onClick={() => setMobileOpen(false)} className="block rounded-lg px-3 py-2.5 hover:bg-white/5 hover:text-amber-400">
            ROI Estimator
          </Link>
          <Link href="/docs" onClick={() => setMobileOpen(false)} className="block rounded-lg px-3 py-2.5 hover:bg-white/5 hover:text-amber-400">
            Documentation
          </Link>
          <div className="border-t border-slate-700/80 pt-2 mt-2">
            <Link href="/login" onClick={() => setMobileOpen(false)} className="block rounded-lg px-3 py-2.5 text-amber-400 font-semibold hover:bg-white/5">
              Sign In to Prodexa ERP →
            </Link>
          </div>
        </div>
      )}
    </nav>
  );
}
