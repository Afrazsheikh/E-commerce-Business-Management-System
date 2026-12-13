'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { ShieldAlert, Download, Trash2 } from 'lucide-react';
import { CLAIM_STATUS_LABELS, RETURN_TYPE_LABELS } from '@/lib/accounting/constants';
import { formatDateIN, formatINR } from '@/lib/accounting/format';
import { upsertReturnClaimAction } from '@/lib/actions/returns';
import { deleteClaimAction } from '@/lib/actions/delete';
import { exportToCsv, exportToExcel } from '@/lib/export/exporters';
import type { Marketplace, ReturnClaim, ReturnRecord } from '@/types/database';
import { KpiCard } from '@/components/shared/kpi-card';
import { EmptyState } from '@/components/shared/empty-state';
import { ConfirmDialog } from '@/components/shared/confirm-dialog';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';

interface ClaimsClientProps {
  claims: ReturnClaim[];
  returns: Pick<ReturnRecord, 'id' | 'return_number' | 'return_type'>[];
  marketplaces: Pick<Marketplace, 'id' | 'name'>[];
}

export function ClaimsClient({ claims, returns, marketplaces }: ClaimsClientProps) {
  const router = useRouter();
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ReturnClaim | null>(null);
  const [deleting, setDeleting] = useState(false);

  async function handleDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    const res = await deleteClaimAction(deleteTarget.id);
    setDeleting(false);
    setDeleteTarget(null);
    if (res.error) toast.error(res.error);
    else {
      toast.success('Claim deleted');
      router.refresh();
    }
  }

  const retMap = useMemo(() => new Map(returns.map((r) => [r.id, r])), [returns]);
  const mpMap = useMemo(() => new Map(marketplaces.map((m) => [m.id, m.name])), [marketplaces]);

  const totals = useMemo(() => {
    let pending = 0;
    let recovered = 0;
    let rejected = 0;

    for (const c of claims) {
      if (['pending', 'approved', 'partially_approved'].includes(c.claim_status)) {
        pending += Number(c.claim_amount || 0);
      } else if (c.claim_status === 'recovered') {
        recovered += Number(c.actual_recovery_amount || 0);
      } else if (c.claim_status === 'rejected') {
        rejected += Number(c.claim_amount || 0);
      }
    }

    return { pending, recovered, rejected };
  }, [claims]);

  async function markRecovered(c: ReturnClaim) {
    setUpdatingId(c.id);
    const res = await upsertReturnClaimAction({
      id: c.id,
      return_id: c.return_id,
      return_item_id: c.return_item_id,
      marketplace_id: c.marketplace_id,
      claim_reference: c.claim_reference,
      filed_date: c.filed_date,
      claim_amount: Number(c.claim_amount),
      approved_amount: Number(c.claim_amount),
      actual_recovery_amount: Number(c.claim_amount),
      recovery_date: new Date().toISOString().slice(0, 10),
      claim_status: 'recovered',
      evidence_notes: c.evidence_notes || '',
    });
    setUpdatingId(null);

    if (res.error) toast.error(res.error);
    else {
      toast.success(`Claim ${c.claim_reference} marked Recovered`);
      router.refresh();
    }
  }

  const exportCols = [
    { header: 'Claim Ref', key: 'claim_reference' as const, width: 18 },
    {
      header: 'Marketplace',
      key: (c: ReturnClaim) => mpMap.get(c.marketplace_id) || '',
      width: 14,
    },
    { header: 'Filed Date', key: 'filed_date' as const, width: 14 },
    { header: 'Claim Amount', key: 'claim_amount' as const, width: 14 },
    { header: 'Actual Recovery', key: 'actual_recovery_amount' as const, width: 16 },
    { header: 'Status', key: 'claim_status' as const, width: 16 },
  ];

  if (claims.length === 0) {
    return (
      <EmptyState
        icon={<ShieldAlert className="h-6 w-6" />}
        title="No marketplace claims filed"
        description="When you receive a damaged, wrong, or empty-box return, file a marketplace claim from the Return details page."
        actionLabel="Go to Returns & RTO"
        actionHref="/returns"
      />
    );
  }

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <KpiCard
          title="Pending / Open Claims"
          value={formatINR(totals.pending)}
          subtitle="Excluded from P&L until recovered"
          tone="pending"
        />
        <KpiCard
          title="Total Recovered"
          value={formatINR(totals.recovered)}
          subtitle="Credited in P&L recoveries"
          tone="profit"
        />
        <KpiCard title="Rejected Claims" value={formatINR(totals.rejected)} tone="loss" />
      </div>

      <div className="flex justify-end gap-2">
        <Button
          variant="outline"
          size="sm"
          onClick={() => exportToCsv('claims-report', claims, exportCols)}
        >
          <Download className="h-3.5 w-3.5" />
          CSV
        </Button>
        <Button
          variant="outline"
          size="sm"
          onClick={() => exportToExcel('claims-report', 'Claims', claims, exportCols)}
        >
          <Download className="h-3.5 w-3.5" />
          Excel
        </Button>
      </div>

      {/* Mobile Card List */}
      <div className="space-y-3 md:hidden">
        {claims.map((c) => {
          const ret = retMap.get(c.return_id);
          return (
            <Card key={c.id} className="p-4 space-y-2.5">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="font-mono text-sm font-semibold text-slate-900">{c.claim_reference}</p>
                  <p className="text-xs text-slate-500">
                    {mpMap.get(c.marketplace_id) || '—'} · {formatDateIN(c.filed_date)}
                  </p>
                </div>
                <Badge
                  variant={
                    c.claim_status === 'recovered'
                      ? 'profit'
                      : c.claim_status === 'rejected'
                        ? 'loss'
                        : 'pending'
                  }
                >
                  {CLAIM_STATUS_LABELS[c.claim_status] || c.claim_status}
                </Badge>
              </div>
              <div className="flex items-center justify-between text-xs border-t border-slate-100 pt-2">
                <span>Claim: <strong>{formatINR(c.claim_amount)}</strong></span>
                <span>Recovered: <strong className="text-emerald-600">{formatINR(c.actual_recovery_amount)}</strong></span>
              </div>
              <div className="flex gap-2">
                {c.claim_status !== 'recovered' && c.claim_status !== 'rejected' && (
                  <Button
                    variant="success"
                    size="sm"
                    className="flex-1"
                    disabled={updatingId === c.id}
                    onClick={() => markRecovered(c)}
                  >
                    Mark Recovered
                  </Button>
                )}
                <Button asChild variant="outline" size="sm" className="flex-1">
                  <Link href={`/returns/${c.return_id}`}>
                    {ret?.return_number || 'Details'}
                  </Link>
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setDeleteTarget(c)}
                  aria-label="Delete claim"
                >
                  <Trash2 className="h-4 w-4 text-red-500" />
                </Button>
              </div>
            </Card>
          );
        })}
      </div>

      <Card className="hidden md:block">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Claim Ref</TableHead>
              <TableHead>Return #</TableHead>
              <TableHead>Marketplace</TableHead>
              <TableHead>Filed Date</TableHead>
              <TableHead className="text-right">Claim Amount</TableHead>
              <TableHead className="text-right">Recovered</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="text-right">Action</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {claims.map((c) => {
              const ret = retMap.get(c.return_id);
              return (
                <TableRow key={c.id}>
                  <TableCell className="font-mono text-xs font-semibold">
                    {c.claim_reference}
                  </TableCell>
                  <TableCell>
                    <Link
                      href={`/returns/${c.return_id}`}
                      className="font-mono text-xs text-blue-600 hover:underline"
                    >
                      {ret?.return_number || 'View Return'}
                    </Link>
                    {ret && (
                      <span className="block text-[11px] text-slate-500">
                        {RETURN_TYPE_LABELS[ret.return_type] || ret.return_type}
                      </span>
                    )}
                  </TableCell>
                  <TableCell>{mpMap.get(c.marketplace_id) || '—'}</TableCell>
                  <TableCell className="text-xs">{formatDateIN(c.filed_date)}</TableCell>
                  <TableCell className="text-right font-medium">
                    {formatINR(c.claim_amount)}
                  </TableCell>
                  <TableCell className="text-right font-semibold text-emerald-600">
                    {formatINR(c.actual_recovery_amount)}
                  </TableCell>
                  <TableCell>
                    <Badge
                      variant={
                        c.claim_status === 'recovered'
                          ? 'profit'
                          : c.claim_status === 'rejected'
                            ? 'loss'
                            : 'pending'
                      }
                    >
                      {CLAIM_STATUS_LABELS[c.claim_status] || c.claim_status}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-right space-x-2">
                    {c.claim_status !== 'recovered' && c.claim_status !== 'rejected' && (
                      <Button
                        variant="success"
                        size="sm"
                        disabled={updatingId === c.id}
                        onClick={() => markRecovered(c)}
                      >
                        Mark Recovered
                      </Button>
                    )}
                    <Button asChild variant="outline" size="sm">
                      <Link href={`/returns/${c.return_id}`}>Details</Link>
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => setDeleteTarget(c)}
                      aria-label="Delete claim"
                    >
                      <Trash2 className="h-3.5 w-3.5 text-red-500" />
                    </Button>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </Card>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(o) => !o && setDeleteTarget(null)}
        title="Delete Marketplace Claim?"
        description={`Delete claim ${deleteTarget?.claim_reference}? Any recorded recovery accounting entry will also be removed.`}
        confirmLabel="Delete"
        loading={deleting}
        onConfirm={handleDelete}
      />
    </div>
  );
}
