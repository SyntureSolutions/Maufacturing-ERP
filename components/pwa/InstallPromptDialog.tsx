'use client';

import { useEffect, useState } from 'react';
import Image from 'next/image';
import { Download, Share, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '@/components/pwa/PWAProvider';

const DISMISS_STORAGE_KEY = 'prodexa.pwa.installDismissedAt';
const DISMISS_COOLDOWN_MS = 2 * 24 * 60 * 60 * 1000; // 2 days
const SHOW_DELAY_MS = 3500; // 3.5 seconds after page load

function wasRecentlyDismissed(): boolean {
  try {
    const raw = localStorage.getItem(DISMISS_STORAGE_KEY);
    if (!raw) return false;
    const timestamp = Number(raw);
    return Number.isFinite(timestamp) && Date.now() - timestamp < DISMISS_COOLDOWN_MS;
  } catch {
    return false;
  }
}

function recordDismissal() {
  try {
    localStorage.setItem(DISMISS_STORAGE_KEY, String(Date.now()));
  } catch {
    // Ignore storage errors (e.g. private browsing restrictions)
  }
}

export default function InstallPromptDialog() {
  const { isClient, isStandalone, isIOS, canPromptInstall, triggerInstallPrompt } = usePWAInstall();
  const [open, setOpen] = useState(false);
  const [installing, setInstalling] = useState(false);

  useEffect(() => {
    if (!isClient || isStandalone || wasRecentlyDismissed()) {
      return;
    }

    const timer = window.setTimeout(() => {
      if (!wasRecentlyDismissed()) {
        setOpen(true);
      }
    }, SHOW_DELAY_MS);

    return () => window.clearTimeout(timer);
  }, [isClient, isStandalone]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        recordDismissal();
        setOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open]);

  if (!open || isStandalone) {
    return null;
  }

  const dismiss = () => {
    recordDismissal();
    setOpen(false);
  };

  const handleInstall = async () => {
    setInstalling(true);
    try {
      const outcome = await triggerInstallPrompt();
      if (outcome === 'accepted' || outcome === 'dismissed') {
        recordDismissal();
        setOpen(false);
      }
    } finally {
      setInstalling(false);
    }
  };

  return (
    <div
      className="no-print fixed inset-0 z-[100] flex items-end sm:items-center justify-center bg-[#16243f]/45 backdrop-blur-[2px] p-4 animate-fadeIn"
      onMouseDown={e => {
        if (e.target === e.currentTarget) dismiss();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="pwa-install-title"
        className="w-full max-w-md rounded-2xl border border-[#dfe5ee] bg-white p-5 shadow-2xl text-[#1b2533]"
      >
        <div className="flex items-start gap-3.5">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-[#16243f] p-1.5 shadow-sm">
            <Image
              src="/icons/icon-192x192.png"
              alt="Prodexa icon"
              width={40}
              height={40}
              className="rounded-lg"
            />
          </div>

          <div className="min-w-0 flex-1">
            <p className="text-[11px] font-bold uppercase tracking-wider text-[#f56a0a]">
              Install App
            </p>
            <h2 id="pwa-install-title" className="text-base font-bold text-[#16243f] mt-0.5">
              Install Prodexa ERP on your device
            </h2>
            <p className="text-xs text-[#66758a] mt-1 leading-relaxed">
              Launch faster from your home screen or desktop, get full-screen workspace views, offline caching, and real-time push alerts.
            </p>
          </div>

          <button
            type="button"
            onClick={dismiss}
            aria-label="Close install dialog"
            className="rounded-lg p-1.5 text-[#66758a] hover:bg-[#eef2f7] hover:text-[#16243f] transition-colors cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {isIOS ? (
          <div className="mt-4 rounded-xl border border-[#dfe5ee] bg-[#f8fafc] p-3 text-xs text-[#1b2533] space-y-1.5">
            <div className="flex items-center gap-1.5 font-semibold text-[#16243f]">
              <Smartphone className="h-4 w-4 text-[#1a86e8]" />
              <span>How to install on iPhone / iPad</span>
            </div>
            <p className="text-[#66758a] leading-relaxed">
              Tap the <Share className="inline h-3.5 w-3.5 text-[#1a86e8] mx-0.5" /> <strong>Share</strong> button in Safari&apos;s toolbar, then select <strong>Add to Home Screen</strong>.
            </p>
          </div>
        ) : !canPromptInstall ? (
          <div className="mt-4 rounded-xl border border-[#dfe5ee] bg-[#f8fafc] p-3 text-xs text-[#66758a] leading-relaxed">
            Open your browser&apos;s menu or address bar install icon and choose <strong className="text-[#16243f]">Install Prodexa</strong> / <strong className="text-[#16243f]">Add to Home Screen</strong>.
          </div>
        ) : null}

        <div className="mt-4 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={dismiss}
            className="rounded-lg border border-[#c5cfdc] bg-white px-3.5 py-2 text-xs font-semibold text-[#1b2533] hover:bg-[#eef2f7] transition-colors cursor-pointer"
          >
            Not now
          </button>

          {canPromptInstall ? (
            <button
              type="button"
              disabled={installing}
              onClick={handleInstall}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#1a86e8] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0e3f73] disabled:opacity-60 transition-colors cursor-pointer"
            >
              <Download className="h-4 w-4" />
              <span>{installing ? 'Installing...' : 'Install Prodexa'}</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={dismiss}
              className="rounded-lg bg-[#16243f] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1f3354] transition-colors cursor-pointer"
            >
              Got it
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
