'use client';

import Link from 'next/link';
import { WifiOff, RefreshCw, LayoutDashboard } from 'lucide-react';

export default function OfflinePage() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-[#eef2f7] p-6 text-[#1b2533]">
      <div className="w-full max-w-md rounded-xl border border-[#dfe5ee] bg-white p-8 shadow-sm text-center space-y-5">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-[#fff1e7] text-[#f56a0a]">
          <WifiOff className="h-7 w-7" />
        </div>
        <div className="space-y-2">
          <p className="text-xs font-bold uppercase tracking-wider text-[#66758a]">Prodexa ERP · Offline</p>
          <h1 className="text-xl font-bold text-[#16243f]">You are currently offline</h1>
          <p className="text-sm text-[#66758a]">
            This screen hasn&apos;t been cached for offline viewing yet. Check your network connection and retry, or return to a cached workspace page.
          </p>
        </div>
        <div className="flex flex-col sm:flex-row gap-2.5 justify-center pt-1">
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#1a86e8] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#0e3f73] transition-colors cursor-pointer"
          >
            <RefreshCw className="h-4 w-4" />
            Retry connection
          </button>
          <Link
            href="/dashboard"
            className="inline-flex items-center justify-center gap-2 rounded-lg border border-[#c5cfdc] bg-white px-4 py-2.5 text-sm font-semibold text-[#16243f] hover:bg-[#eef2f7] transition-colors"
          >
            <LayoutDashboard className="h-4 w-4" />
            Go to Dashboard
          </Link>
        </div>
      </div>
    </div>
  );
}
