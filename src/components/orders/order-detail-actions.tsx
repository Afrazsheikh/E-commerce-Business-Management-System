'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Loader2, Trash2 } from 'lucide-react';
import { ORDER_STATUS_LABELS } from '@/lib/accounting/constants';
import { transitionOrderStatusAction } from '@/lib/actions/orders';
import { deleteOrderAction } from '@/lib/actions/delete';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/shared/confirm-dialog';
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
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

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

  async function handleDelete() {
    setDeleting(true);
    const res = await deleteOrderAction(orderId);
    setDeleting(false);
    setConfirmOpen(false);
    if (res.error) {
      toast.error(res.error);
    } else {
      toast.success('Order deleted and stock movements cleaned up');
      router.push('/orders');
      router.refresh();
    }
  }

  return (
    <div className="flex items-center gap-2">
      {loading && <Loader2 className="h-4 w-4 animate-spin text-blue-600" />}
      <Select value={currentStatus} onValueChange={handleStatusChange} disabled={loading}>
        <SelectTrigger className="w-44">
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

      <Button
        variant="outline"
        size="sm"
        onClick={() => setConfirmOpen(true)}
        title="Delete Order"
      >
        <Trash2 className="h-4 w-4 text-rose-500" />
      </Button>

      <ConfirmDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title="Delete Order?"
        description="This permanently deletes the order and cleans up any inventory movements or returns linked to it."
        confirmLabel="Delete Order"
        loading={deleting}
        onConfirm={handleDelete}
      />
    </div>
  );
}
