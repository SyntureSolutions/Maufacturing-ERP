import { PageShimmer } from '@/components/workspace/Shimmer';

export default function DashboardLoading() {
  return <PageShimmer cards={4} rows={8} cols={6} />;
}
