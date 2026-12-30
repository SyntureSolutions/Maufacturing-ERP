'use client';

import { PdfButton, pdfUrl } from '@/components/workspace/PdfButton';

/** Material Issue Slip preview & A4 print button for a work order */
export default function IssueSlipButton({
  workOrderId,
  label = 'Issue Slip',
  className,
}: {
  workOrderId: string;
  label?: string;
  className?: string;
}) {
  return (
    <PdfButton
      url={pdfUrl.issueSlip(workOrderId)}
      title="Issue Slip"
      label={label}
      className={className}
    />
  );
}
