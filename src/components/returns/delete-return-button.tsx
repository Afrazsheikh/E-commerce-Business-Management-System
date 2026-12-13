'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Trash2 } from 'lucide-react';
import { deleteReturnAction } from '@/lib/actions/delete';
import { ConfirmDialog } from '@/components/shared/confirm-dialog';
import { Button } from '@/components/ui/button';

interface DeleteReturnButtonProps {
  returnId: string;
  returnNumber: string;
  redirectToList?: boolean;
  variant?: 'ghost' | 'outline';
  label?: string;
}

export function DeleteReturnButton({
  returnId,
  returnNumber,
  redirectToList = false,
  variant = 'ghost',
  label,
}: DeleteReturnButtonProps) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  async function handleConfirm() {
    setDeleting(true);
    const res = await deleteReturnAction(returnId);
    setDeleting(false);
    setOpen(false);
    if (res.error) {
      toast.error(res.error);
      return;
    }
    toast.success(`Return ${returnNumber} deleted and stock/ledger reversed`);
    if (redirectToList) router.push('/returns');
    else router.refresh();
  }

  return (
    <>
      <Button
        variant={variant}
        size="sm"
        onClick={() => setOpen(true)}
        aria-label={`Delete return ${returnNumber}`}
        className={label ? 'text-red-600 hover:text-red-700 hover:bg-red-50' : undefined}
      >
        <Trash2 className={label ? 'h-4 w-4 text-red-500' : 'h-3.5 w-3.5 text-red-500'} />
        {label && <span>{label}</span>}
      </Button>
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title="Delete Return / RTO?"
        description={`Delete ${returnNumber}? All return items, claims, inventory movements, and accounting reversals linked to this return will be removed.`}
        confirmLabel="Delete Return"
        loading={deleting}
        onConfirm={handleConfirm}
      />
    </>
  );
}
