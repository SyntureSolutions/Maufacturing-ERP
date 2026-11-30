import PlatformAnalytics from '@/components/analytics/PlatformAnalytics';

export default function AnalyticsModulePage() {
  return (
    <div className="mx-auto max-w-[1440px] space-y-4 pb-6">
      <PlatformAnalytics showHeader={true} />
    </div>
  );
}
