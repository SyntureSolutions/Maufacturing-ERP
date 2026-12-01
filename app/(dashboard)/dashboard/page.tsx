import Link from 'next/link';
import { Fragment } from 'react';
import { getSession } from '@/lib/auth';
import { FLOWS } from '@/components/workspace/menu';
import { canOpen } from '@/components/layout/navigation';
import PlatformAnalytics from '@/components/analytics/PlatformAnalytics';

// Main initial dashboard: renders live, priority-ordered platform analytics from MongoDB
// alongside quick-access business process flows (Procure to Pay, Order to Cash, Plan to Produce).
export default async function StartPage() {
  const session = await getSession();
  const role = session?.user?.role || 'VIEWER';
  const first = (session?.user?.name || '').split(' ')[0];
  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';

  return (
    <div className="mx-auto max-w-[1440px] space-y-5 pb-6">
      <div className="flex flex-wrap items-end justify-between gap-3 pt-1">
        <div>
          <h1 className="m-0 text-[24px] font-bold text-[var(--px-navy)]">
            {greeting}{first ? `, ${first}` : ''}
          </h1>
          <p className="mt-0.5 text-[13px] text-[var(--px-muted)]">
            Real-time operational &amp; financial analytics across your entire ERP, plus quick process flows below.
          </p>
        </div>
        <Link
          href="/dashboard/analytics"
          className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--px-line)] bg-white px-3 py-1.5 text-[12px] font-semibold text-[var(--px-navy)] shadow-xs hover:border-[var(--px-blue)] hover:bg-[var(--px-blue-soft)]"
        >
          Full Analytics View →
        </Link>
      </div>

      {/* Priority 1: Live Graphical Platform Analytics */}
      <PlatformAnalytics showHeader={true} />

      {/* Quick Process Flows */}
      <div className="space-y-3 pt-1">
        <h2 className="text-[14px] font-bold uppercase tracking-wider text-[var(--px-muted)]">
          Quick Process Flows
        </h2>
        <div className="grid grid-cols-1 gap-3 xl:grid-cols-3">
          {FLOWS.map(flow => (
            <section key={flow.title} className="px-lane !mb-0">
              <h2>{flow.title}</h2>
              <div className="px-steps">
                {flow.steps.map((s, i) => {
                  const ok = canOpen(role, s.href.split('?')[0]);
                  return (
                    <Fragment key={s.label}>
                      {i > 0 && <span className="px-arrow" aria-hidden>→</span>}
                      {ok ? (
                        <Link href={s.href} className="px-step">
                          <span className="px-step__n">{i + 1}</span>
                          {s.label}
                        </Link>
                      ) : (
                        <span className="px-step" style={{ opacity: 0.45 }} title="Not available for your role">
                          <span className="px-step__n">{i + 1}</span>
                          {s.label}
                        </span>
                      )}
                    </Fragment>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}
