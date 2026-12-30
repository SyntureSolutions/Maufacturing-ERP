'use client';

import { PdfButton, pdfUrl } from '@/components/workspace/PdfButton';

/** Output from Production Slip preview & A4 print button for a work order */
export default function ProductionSlipButton({
  workOrderId,
  label = 'Production Slip',
  className,
}: {
  workOrderId: string;
  label?: string;
  className?: string;
}) {
  return (
    <PdfButton
      url={pdfUrl.productionSlip(workOrderId)}
      title="Production Slip"
      label={label}
      className={className}
    />
  );
}
