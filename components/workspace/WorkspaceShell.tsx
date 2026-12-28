'use client';

import { Suspense, useCallback, useEffect, useMemo, useRef, useState, type ComponentType, type ReactNode } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import {
  ChevronDown, ChevronsLeft, ChevronLeft, ChevronRight, ChevronsRight, Mail, Search, FilePlus2, Pencil, Save, Undo2, Ban, Copy,
  FileText, Printer, Calculator as CalcIcon, LogOut, UserRoundCog, Star, Plus, PanelLeftClose, PanelLeftOpen, ListFilter, List,
  Menu, X, Home, Boxes, Factory, ShoppingBag,
} from 'lucide-react';
import { menuFor, leafFor, DEFAULT_FAVOURITES, type MenuNode } from '@/components/workspace/menu';
import { canOpen, screenOf } from '@/components/layout/navigation';
import { ToolbarProvider, useToolbarState, type ToolAction } from '@/components/workspace/toolbar';
import { Calculator, MsgBoxProvider } from '@/components/workspace/controls';
import PWAControls from '@/components/pwa/PWAControls';

// The Prodexa workspace: a navy app bar (logo, module menu, company and financial year, tools, user), a command bar
// for the open document, a Favourites rail on the left, and the screen itself.

export interface ShellUser { name?: string; email?: string; role?: string }

/** Indian financial year (April to March) containing the date, e.g. "FY 2026-27" */
export function financialYear(d = new Date()) {
  const y = d.getMonth() >= 3 ? d.getFullYear() : d.getFullYear() - 1;
  return `FY ${y}-${String(y + 1).slice(2)}`;
}

export default function WorkspaceShell(props: { user: ShellUser | null; company: string; children: ReactNode }) {
  return (
    <ToolbarProvider>
      <MsgBoxProvider>
        <Suspense fallback={null}><Shell {...props} /></Suspense>
      </MsgBoxProvider>
    </ToolbarProvider>
  );
}

function Shell({ user, company, children }: { user: ShellUser | null; company: string; children: ReactNode }) {
  const pathname = usePathname();
  const params = useSearchParams();
  const search = params.toString();
  const role = user?.role || 'VIEWER';
  const menu = useMemo(() => menuFor(role), [role]);
  const current = leafFor(menu, pathname, search);
  const [calc, setCalc] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const favs = useFavourites(role, user?.email || 'user');

  useEffect(() => {
    try {
      const currentUrl = `${pathname}${search ? `?${search}` : ''}`;
      const lastUrl = sessionStorage.getItem('prodexa.nav.curr');
      if (lastUrl && lastUrl !== currentUrl) {
        sessionStorage.setItem('prodexa.nav.prev', lastUrl);
      }
      sessionStorage.setItem('prodexa.nav.curr', currentUrl);
    } catch {
      // Ignore storage errors
    }
  }, [pathname, search]);

  const signOut = useCallback(async () => {
    try { await fetch('/api/auth/logout', { method: 'POST' }); } catch { }
    window.location.href = '/login';
  }, []);

  // Screens rebuilt on the workspace components use its look; screens not yet rebuilt keep their own inside it.
  const newScreen = pathname === '/dashboard' || pathname.startsWith('/dashboard/transactions/') || pathname.startsWith('/dashboard/masters/') || pathname === '/dashboard/inventory/items' || pathname.startsWith('/dashboard/reports/sales') || pathname.startsWith('/dashboard/reports/purchase') || pathname.startsWith('/dashboard/reports/delivery-challans');
  // a screen the role may not open (typed or bookmarked URL) is refused here as well as hidden from the menu
  const screen = screenOf(pathname);
  const allowed = !screen || canOpen(role, screen);

  return (
    <div className="px-app">
      <AppBar
        menu={menu}
        currentModule={current?.module}
        currentHref={current?.href}
        company={company}
        user={user}
        onCalc={() => setCalc(true)}
        onOpenDrawer={() => setDrawerOpen(true)}
        onSignOut={signOut}
      />
      <CommandBar />
      <div className="px-body">
        <Favourites favs={favs} />
        <main className={`px-workspace ${newScreen ? '' : 'px-workspace--legacy erp-shell erp-main'}`}>
          {role === 'VIEWER' && !newScreen && (
            <div className="message-strip message-strip--info mb-4"><strong>Read-only view.</strong> You can see every department; changes, approvals and personal data are restricted.</div>)}
          {/* a new key per screen and tab, so opening another tab of a screen from the menu starts it fresh (a document id in the URL does not) */}
          <div key={`${pathname}?${params.get('tab') || ''}`} className={newScreen ? 'contents' : ''}>
            {allowed ? children : <div className="px-error">Your role ({role.replace(/_/g, ' ')}) cannot open this screen. Choose one from the menu.</div>}
          </div>
        </main>
      </div>
      <BottomNav role={role} pathname={pathname} onOpenMenu={() => setDrawerOpen(true)} />
      {drawerOpen && (
        <MobileDrawer
          menu={menu}
          company={company}
          user={user}
          currentModule={current?.module}
          currentHref={current?.href}
          favs={favs}
          onClose={() => setDrawerOpen(false)}
          onSignOut={signOut}
        />
      )}
      {calc && <Calculator onClose={() => setCalc(false)} />}
    </div>
  );
}

// ---------- App bar ----------

function AppBar({ menu, currentModule, currentHref, company, user, onCalc, onOpenDrawer, onSignOut }: {
  menu: MenuNode[]; currentModule?: string; currentHref?: string; company: string; user: ShellUser | null; onCalc: () => void; onOpenDrawer: () => void; onSignOut: () => void;
}) {
  const [open, setOpen] = useState<string | null>(null);
  const [left, setLeft] = useState(0);
  const ref = useRef<HTMLDivElement>(null);
  const router = useRouter();
  useEffect(() => {
    const close = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(null); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(null); };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', esc); };
  }, []);
  const go = (href: string) => { setOpen(null); router.push(href); };
  const name = user?.name || 'User';
  const initials = name.split(' ').map(n => n[0]).join('').slice(0, 2).toUpperCase();

  return (
    <header ref={ref} className="px-appbar">
      <button type="button" className="px-menubtn" onClick={onOpenDrawer} title="Open navigation menu" aria-label="Open navigation menu">
        <Menu />
      </button>
      <Link href="/dashboard" className="px-brand" title={company || 'Start page'}>
        <Image src="/images/prodexa_logo.png" alt="" width={28} height={28} />
        <span>Prod<b>e</b>xa</span>
      </Link>
      <nav className="px-modules" aria-label="Modules">
        {menu.map(m => (
          <button key={m.label} className={`px-module ${open === m.label ? 'is-open' : ''} ${currentModule === m.label ? 'is-active' : ''}`}
            aria-expanded={open === m.label}
            onClick={e => { const x = e.currentTarget.getBoundingClientRect().left; setLeft(x); setOpen(o => (o === m.label ? null : m.label)); }}
            onMouseEnter={e => { if (open && open !== m.label && open !== '__user') { setLeft(e.currentTarget.getBoundingClientRect().left); setOpen(m.label); } }}>
            {m.label}<ChevronDown />
          </button>))}
      </nav>
      {/* the drop-down sits under the app bar, lined up with its module button */}
      {open && open !== '__user' && <ModuleDrop key={open} node={menu.find(m => m.label === open)} left={left} currentHref={currentHref} onGo={go} />}
      {open === '__user' && (
        <div className="px-drop" style={{ right: 8 }}>
          <div className="px-drop__head">{name}</div>
          <div style={{ padding: '0 10px 8px', color: 'var(--px-muted)', fontSize: 12 }}>{user?.email}<br />{(user?.role || '').replace(/_/g, ' ')}</div>
          <div className="px-drop__sep" />
          <button className="px-drop__item" onClick={onSignOut}><UserRoundCog className="h-4 w-4" />Switch user</button>
          <button className="px-drop__item" onClick={onSignOut}><LogOut className="h-4 w-4" />Sign out</button>
        </div>)}
      <div className="px-appbar__right">
        <span className="px-chip px-appbar__year" title="Financial year">{financialYear()}</span>
        <PWAControls />
        <button className="px-iconbtn" onClick={onCalc} title="Calculator" aria-label="Calculator"><CalcIcon /></button>
        <button className="px-avatar" onClick={() => setOpen(o => (o === '__user' ? null : '__user'))} title={name} aria-label="User menu">{initials || 'U'}</button>
      </div>
    </header>
  );
}

function ModuleDrop({ node, left, currentHref, onGo }: { node?: MenuNode; left: number; currentHref?: string; onGo: (href: string) => void }) {
  const [sub, setSub] = useState<{ node: MenuNode; top: number } | null>(null);
  const wrapRef = useRef<HTMLDivElement>(null);

  if (!node?.children) return null;

  const openSub = (it: MenuNode, el: HTMLElement) => {
    const wrapTop = wrapRef.current?.getBoundingClientRect().top ?? 0;
    const itemTop = el.getBoundingClientRect().top;
    setSub({ node: it, top: Math.max(0, Math.round(itemTop - wrapTop - 6)) });
  };

  const item = (it: MenuNode, i: number) => {
    if (it.sep) return <div key={`s${i}`} className="px-drop__sep" />;
    if (it.children && it.href) {
      const hasCurrentChild = it.children.some(c => c.href === currentHref);
      const isOpen = sub?.node.label === it.label;
      return (
        <button key={`${it.href}|${it.label}`}
          className={`px-drop__item px-drop__item--sub ${it.href === currentHref || hasCurrentChild ? 'is-current' : ''} ${isOpen ? 'is-open' : ''}`}
          aria-haspopup="menu"
          aria-expanded={isOpen}
          onMouseEnter={e => openSub(it, e.currentTarget)}
          onFocus={e => openSub(it, e.currentTarget)}
          onClick={() => onGo(it.href!)}>
          <span>{it.label}</span><ChevronRight />
        </button>
      );
    }
    if (it.children) return <div key={it.label}><div className="px-drop__head">{it.label}</div>{it.children.map(item)}</div>;
    return (
      <button key={`${it.href}|${it.label}`}
        className={`px-drop__item ${it.href === currentHref ? 'is-current' : ''}`}
        onMouseEnter={() => setSub(null)}
        onClick={() => it.href && onGo(it.href)}>
        {it.label}
      </button>
    );
  };

  return (
    <div ref={wrapRef} className="px-drop-wrap" style={{ left }} onMouseLeave={() => setSub(null)}>
      <div className="px-drop" role="menu" aria-label={node.label}>{node.children.map(item)}</div>
      {sub?.node.children && (
        <div className="px-drop px-drop--sub" style={{ marginTop: sub.top }} role="menu" aria-label={sub.node.label}>
          {sub.node.children.map((c, i) => (
            <button key={`${c.href}|${c.label}|${i}`}
              className={`px-drop__item ${c.href === currentHref ? 'is-current' : ''}`}
              onClick={() => c.href && onGo(c.href)}>
              {c.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

// ---------- Command bar (only while a document screen is open) ----------

const KEYS: Record<string, ToolAction> = { 'ctrl+home': 'first', 'ctrl+pageup': 'prev', 'ctrl+pagedown': 'next', 'ctrl+end': 'last', f3: 'locate', f4: 'list', 'ctrl+n': 'new', 'ctrl+e': 'edit', 'ctrl+s': 'save', escape: 'cancel', 'ctrl+p': 'print' };

function CommandBar() {
  const tb = useToolbarState();
  const [no, setNo] = useState('');
  const editing = tb.mode === 'edit' || tb.mode === 'new';

  const tbRef = useRef(tb);
  useEffect(() => { tbRef.current = tb; });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (document.querySelector('.px-overlay')) return;
      const action = KEYS[`${e.ctrlKey || e.metaKey ? 'ctrl+' : ''}${e.key.toLowerCase()}`];
      if (!action || !tbRef.current.has(action)) return;
      const ed = tbRef.current.mode === 'edit' || tbRef.current.mode === 'new';
      if (action === 'cancel' && !ed) return;
      e.preventDefault();
      tbRef.current.run(action);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  if (!tb.mode) return null;
  const cmd = (action: ToolAction, label: string, Icon: ComponentType, hint?: string, primary?: boolean) => (
    <button key={action} className={`px-cmd ${primary ? 'px-cmd--primary' : ''}`} disabled={!tb.has(action)} onClick={() => tb.run(action)} title={hint ? `${label} (${hint})` : label}>
      <Icon />{label}
    </button>);

  return (
    <div className="px-commandbar" role="toolbar" aria-label="Document commands">
      <div className="px-cmdgroup">
        {editing
          ? <>{cmd('save', 'Save', Save, 'Ctrl+S', true)}{cmd('cancel', 'Discard', Undo2, 'Esc')}</>
          : <>{cmd('new', 'New', FilePlus2, 'Ctrl+N', true)}{cmd('edit', 'Edit', Pencil, 'Ctrl+E')}</>}
      </div>
      {!editing && <div className="px-cmdgroup">{cmd('copy', 'Duplicate', Copy)}{cmd('delete', tb.deleteLabel, Ban)}</div>}
      {!editing && (tb.has('print') || tb.has('preview') || tb.has('email')) && <div className="px-cmdgroup">{cmd('print', 'Print', Printer, 'Ctrl+P')}{cmd('preview', 'Preview', FileText)}{cmd('email', 'E-mail', Mail)}</div>}
      {!editing && (
        <div className="px-cmdbar__right">
          <div className="px-nav" aria-label="Move between documents">
            <button className="px-cmd" disabled={!tb.has('first')} onClick={() => tb.run('first')} title="Oldest (Ctrl+Home)" aria-label="Oldest"><ChevronsLeft /></button>
            <button className="px-cmd" disabled={!tb.has('prev')} onClick={() => tb.run('prev')} title="Previous (Ctrl+PgUp)" aria-label="Previous"><ChevronLeft /></button>
            <span className="px-nav__pos">{tb.position}</span>
            <button className="px-cmd" disabled={!tb.has('next')} onClick={() => tb.run('next')} title="Next (Ctrl+PgDn)" aria-label="Next"><ChevronRight /></button>
            <button className="px-cmd" disabled={!tb.has('last')} onClick={() => tb.run('last')} title="Newest (Ctrl+End)" aria-label="Newest"><ChevronsRight /></button>
          </div>
          <form className="px-find" onSubmit={e => { e.preventDefault(); if (no.trim()) tb.find(no.trim()); }}>
            <input value={no} onChange={e => setNo(e.target.value)} placeholder="Go to doc no." aria-label="Go to document number" disabled={!tb.canFind} />
            <button type="submit" disabled={!tb.canFind} title="Go" aria-label="Go to document"><Search className="h-4 w-4" /></button>
          </form>
          {cmd('locate', 'Browse', ListFilter, 'F3')}
          <button className={`px-cmd ${tb.listing ? 'is-pressed' : ''}`} disabled={!tb.has('list')} aria-pressed={tb.listing} onClick={() => tb.run('list')} title={tb.listing ? 'Back to the open document (F4)' : 'List of all documents (F4)'}><List />List</button>
        </div>)}
    </div>
  );
}

// ---------- Favourites hook & rail ----------

interface Favourite { label: string; href: string }

function useFavourites(role: string, email: string) {
  const key = `prodexa.favourites.${email}`;
  const [collapsed, setCollapsed] = useState(false);
  const [list, setList] = useState<Favourite[] | null>(null);
  const pathname = usePathname();
  const tab = useSearchParams().get('tab');
  const menu = useMemo(() => menuFor(role), [role]);
  const current = leafFor(menu, pathname, useSearchParams().toString());

  useEffect(() => {
    /* eslint-disable react-hooks/set-state-in-effect */
    try {
      const saved = JSON.parse(localStorage.getItem(key) || 'null');
      setList(Array.isArray(saved) ? Array.from(new Map(saved.map((f: Favourite) => [f.href, f])).values()) : DEFAULT_FAVOURITES);
      setCollapsed(localStorage.getItem('prodexa.favourites.collapsed') === '1');
    } catch { setList(DEFAULT_FAVOURITES); }
    /* eslint-enable react-hooks/set-state-in-effect */
  }, [key]);

  const save = (l: Favourite[]) => { setList(l); try { localStorage.setItem(key, JSON.stringify(l)); } catch { } };
  const toggle = () => setCollapsed(c => { try { localStorage.setItem('prodexa.favourites.collapsed', c ? '0' : '1'); } catch { } return !c; });
  const here = pathname + (tab ? `?tab=${tab}` : '');
  const canAdd = !!list && pathname !== '/dashboard' && !list.some(f => f.href === here);
  const add = () => { if (canAdd) save([...(list || []), { label: current?.label || pathname.split('/').pop() || 'Screen', href: here }]); };
  const remove = (href: string) => save((list || []).filter(x => x.href !== href));
  const shown = (list || []).filter(f => canOpen(role, f.href.split('?')[0]));

  return { collapsed, toggle, here, canAdd, add, remove, shown };
}

function Favourites({ favs }: { favs: ReturnType<typeof useFavourites> }) {
  const { collapsed, toggle, here, canAdd, add, remove, shown } = favs;
  if (collapsed) return (
    <aside className="px-rail is-collapsed" aria-label="Favourites">
      <button className="px-rail__toggle" onClick={toggle} title="Show favourites" aria-label="Show favourites"><PanelLeftOpen className="h-5 w-5" /></button>
    </aside>);
  return (
    <aside className="px-rail" aria-label="Favourites">
      <div className="px-rail__head"><Star />Favourites<button className="px-rail__toggle" onClick={toggle} title="Hide favourites" aria-label="Hide favourites"><PanelLeftClose className="h-4 w-4" /></button></div>
      {shown.map(f => (
        <Link key={f.href} href={f.href} className={`px-fav ${f.href === here ? 'is-current' : ''}`}>
          <span className="px-fav__dot" />{f.label}
          <button className="px-fav__x" aria-label={`Remove ${f.label}`} title="Remove"
            onClick={e => { e.preventDefault(); e.stopPropagation(); remove(f.href); }}>×</button>
        </Link>))}
      <button className="px-rail__add" onClick={add} disabled={!canAdd} title="Add the open screen to favourites"><Plus />Add this screen</button>
    </aside>
  );
}

// ---------- Mobile bottom navigation & slide-over drawer ----------

function BottomNav({ role, pathname, onOpenMenu }: { role: string; pathname: string; onOpenMenu: () => void }) {
  const tabs = [
    { label: 'Home', href: '/dashboard', icon: Home, match: (p: string) => p === '/dashboard' },
    { label: 'Stock', href: '/dashboard/inventory/items', icon: Boxes, match: (p: string) => p.startsWith('/dashboard/inventory') },
    { label: 'Production', href: '/dashboard/production', icon: Factory, match: (p: string) => p.startsWith('/dashboard/production') },
    { label: 'Orders', href: '/dashboard/transactions/sales-order', icon: ShoppingBag, match: (p: string) => p.startsWith('/dashboard/transactions/sales-order') || p.startsWith('/dashboard/order-desk') },
  ].filter(t => canOpen(role, t.href));

  return (
    <nav className="px-bottomnav" aria-label="Mobile navigation">
      {tabs.map(t => {
        const Icon = t.icon;
        const active = t.match(pathname);
        return (
          <Link key={t.href} href={t.href} className={`px-bottomnav__item ${active ? 'is-active' : ''}`}>
            <Icon />
            <span>{t.label}</span>
          </Link>
        );
      })}
      <button type="button" className="px-bottomnav__item" onClick={onOpenMenu} aria-label="Open all modules">
        <Menu />
        <span>Menu</span>
      </button>
    </nav>
  );
}

function MobileDrawer({ menu, company, user, currentModule, currentHref, favs, onClose, onSignOut }: {
  menu: MenuNode[];
  company: string;
  user: ShellUser | null;
  currentModule?: string;
  currentHref?: string;
  favs: ReturnType<typeof useFavourites>;
  onClose: () => void;
  onSignOut: () => void;
}) {
  const router = useRouter();
  const [expanded, setExpanded] = useState<string | null>(currentModule || menu[0]?.label || null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const go = (href: string) => {
    onClose();
    router.push(href);
  };

  const renderNode = (it: MenuNode, idx: number): ReactNode => {
    if (it.sep) return <div key={`sep-${idx}`} className="px-drop__sep" />;
    if (it.children?.length) {
      return (
        <div key={it.label}>
          {it.href ? (
            <button type="button" onClick={() => go(it.href!)} className={`px-drawer__link w-full text-left ${it.href === currentHref ? 'is-current' : ''}`}>
              <span>{it.label}</span>
            </button>
          ) : (
            <div className="px-drawer__subhead">{it.label}</div>
          )}
          <div className="pl-2">{it.children.map(renderNode)}</div>
        </div>
      );
    }
    if (!it.href) return null;
    return (
      <button
        key={`${it.href}|${it.label}`}
        type="button"
        onClick={() => go(it.href!)}
        className={`px-drawer__link w-full text-left ${it.href === currentHref ? 'is-current' : ''}`}
      >
        <span>{it.label}</span>
        <ChevronRight className="h-3.5 w-3.5 opacity-50 shrink-0" />
      </button>
    );
  };

  return (
    <div className="px-drawer-backdrop" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
      <aside className="px-drawer" role="dialog" aria-modal="true" aria-label="Navigation menu">
        <div className="px-drawer__head">
          <div className="min-w-0">
            <div className="text-sm font-extrabold tracking-wide">Prod<span className="text-[#f56a0a]">e</span>xa</div>
            <div className="truncate text-[11px] text-slate-300">{company} · {financialYear()}</div>
          </div>
          <button type="button" onClick={onClose} aria-label="Close menu" className="px-iconbtn text-white">
            <X />
          </button>
        </div>

        <div className="px-drawer__body">
          {/* Favourites */}
          <div className="mb-3 rounded-lg border border-[#dfe5ee] bg-[#f8fafc] p-2">
            <div className="flex items-center justify-between px-1 pb-1.5 text-[11px] font-bold uppercase tracking-wider text-[#66758a]">
              <span className="flex items-center gap-1"><Star className="h-3.5 w-3.5 text-[#f56a0a]" /> Favourites</span>
              {favs.canAdd && (
                <button type="button" onClick={favs.add} className="inline-flex items-center gap-0.5 text-[#1a86e8] font-semibold normal-case">
                  <Plus className="h-3 w-3" /> Add screen
                </button>
              )}
            </div>
            <div className="flex flex-col gap-0.5">
              {favs.shown.map(f => (
                <button
                  key={f.href}
                  type="button"
                  onClick={() => go(f.href)}
                  className={`px-drawer__link w-full text-left ${f.href === favs.here ? 'is-current' : ''}`}
                >
                  <span className="truncate">{f.label}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Module accordions */}
          {menu.map(m => {
            const isOpen = expanded === m.label;
            return (
              <div key={m.label} className="px-drawer__group">
                <button
                  type="button"
                  aria-expanded={isOpen}
                  onClick={() => setExpanded(isOpen ? null : m.label)}
                  className={`px-drawer__trigger ${isOpen ? 'is-open' : ''}`}
                >
                  <span>{m.label}</span>
                  <ChevronDown className={`h-4 w-4 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
                </button>
                {isOpen && m.children && (
                  <div className="px-drawer__links">{m.children.map(renderNode)}</div>
                )}
              </div>
            );
          })}

          {/* User footer */}
          <div className="mt-4 rounded-lg border border-[#dfe5ee] p-3 text-xs">
            <div className="font-bold text-[#16243f]">{user?.name || 'User'}</div>
            <div className="text-[#66758a] truncate">{user?.email} · {(user?.role || '').replace(/_/g, ' ')}</div>
            <button
              type="button"
              onClick={onSignOut}
              className="mt-2.5 inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-[#c5cfdc] bg-white py-2 font-semibold text-[#1b2533] hover:bg-[#eef2f7]"
            >
              <LogOut className="h-3.5 w-3.5" /> Sign out
            </button>
          </div>
        </div>
      </aside>
    </div>
  );
}
