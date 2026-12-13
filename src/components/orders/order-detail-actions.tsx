'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Loader2 } from 'lucide-react';
import { ORDER_STATUS_LABELS } from '@/lib/accounting/constants';
import { transitionOrderStatusAction } from '@/lib/actions/orders';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

export function OrderDetailActions({
  orderId,
  currentStatus,
}: {
  orderId: string;
  currentStatus: string;
}) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);

  async function handleStatusChange(nextStatus: string) {
    setLoading(true);
    const res = await transitionOrderStatusAction(orderId, nextStatus);
    setLoading(false);
    if (res.error) {
      toast.error(res.error);
    } else {
      toast.success(`Order moved to ${ORDER_STATUS_LABELS[nextStatus] || nextStatus}`);
      router.refresh();
    }
  }

  return (
    <div className="flex items-center gap-2">
      {loading && <Loader2 className="h-4 w-4 animate-spin text-blue-600" />}
      <Select value={currentStatus} onValueChange={handleStatusChange} disabled={loading}>
        <SelectTrigger className="w-48">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {Object.entries(ORDER_STATUS_LABELS).map(([k, label]) => (
            <SelectItem key={k} value={k}>
              {label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}
