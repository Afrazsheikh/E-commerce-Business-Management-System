'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { CheckCircle2, ShieldAlert, Loader2 } from 'lucide-react';
import { CLAIM_STATUS_LABELS, CONDITION_LABELS } from '@/lib/accounting/constants';
import { formatINR } from '@/lib/accounting/format';
import { inspectReturnItemAction, upsertReturnClaimAction } from '@/lib/actions/returns';
import { generateDocNumber } from '@/lib/utils';
import type { ClaimStatus, ReturnClaim, ReturnItem, ReturnRecord } from '@/types/database';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

interface ReturnDetailClientProps {
  retRecord: ReturnRecord;
  items: ReturnItem[];
  claims: ReturnClaim[];
}

export function ReturnDetailClient({ retRecord, items, claims }: ReturnDetailClientProps) {
  return (
    <div className="space-y-5">
      {items.map((item) => {
        const claim = claims.find((c) => c.return_item_id === item.id);
        return (
          <ReturnItemInspectorCard
            key={item.id}
            retRecord={retRecord}
            item={item}
            existingClaim={claim}
          />
        );
      })}
    </div>
  );
}

function ReturnItemInspectorCard({
  retRecord,
  item,
  existingClaim,
}: {
  retRecord: ReturnRecord;
  item: ReturnItem;
  existingClaim?: ReturnClaim;
}) {
  const router = useRouter();
  const [condition, setCondition] = useState<
    'good_resellable' | 'damaged' | 'wrong_product' | 'empty_box' | 'missing'
  >(
    item.product_condition !== 'under_inspection'
      ? (item.product_condition as
          | 'good_resellable'
          | 'damaged'
          | 'wrong_product'
          | 'empty_box'
          | 'missing')
      : 'good_resellable'
  );
  const [wrongDesc, setWrongDesc] = useState(item.wrong_item_description || '');
  const [inspecting, setInspecting] = useState(false);

  const [claimRef, setClaimRef] = useState(
    existingClaim?.claim_reference || generateDocNumber('CLM')
  );
  const [claimStatus, setClaimStatus] = useState<ClaimStatus>(
    existingClaim?.claim_status || 'pending'
  );
  const [claimAmount, setClaimAmount] = useState(
    String(existingClaim?.claim_amount ?? item.product_cost_snapshot)
  );
  const [recoveryAmount, setRecoveryAmount] = useState(
    String(existingClaim?.actual_recovery_amount ?? 0)
  );
  const [evidence, setEvidence] = useState(existingClaim?.evidence_notes || '');
  const [savingClaim, setSavingClaim] = useState(false);

  async function handleInspect() {
    setInspecting(true);
    const res = await inspectReturnItemAction({
      return_item_id: item.id,
      return_id: retRecord.id,
      condition,
      wrong_item_description: wrongDesc,
    });
    setInspecting(false);

    if (res.error) toast.error(res.error);
    else {
      toast.success('Return inspected and inventory ledger updated');
      router.refresh();
    }
  }

  async function handleSaveClaim(e: React.FormEvent) {
    e.preventDefault();
    setSavingClaim(true);
    const res = await upsertReturnClaimAction({
      id: existingClaim?.id,
      return_id: retRecord.id,
      return_item_id: item.id,
      marketplace_id: retRecord.marketplace_id,
      claim_reference: claimRef,
      filed_date: existingClaim?.filed_date || new Date().toISOString().slice(0, 10),
      claim_amount: Number(claimAmount),
      approved_amount:
        claimStatus === 'recovered' ? Number(recoveryAmount) : existingClaim?.approved_amount || 0,
      actual_recovery_amount: claimStatus === 'recovered' ? Number(recoveryAmount) : 0,
      recovery_date:
        claimStatus === 'recovered' ? new Date().toISOString().slice(0, 10) : null,
      claim_status: claimStatus,
      evidence_notes: evidence,
    });
    setSavingClaim(false);

    if (res.error) toast.error(res.error);
    else {
      toast.success('Claim updated');
      router.refresh();
    }
  }

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between pb-3">
        <div>
          <CardTitle className="font-mono text-base">
            {item.sku} × {item.return_quantity} unit(s)
          </CardTitle>
          <p className="text-xs text-slate-500 mt-1">
            Cost Snapshot: {formatINR(item.product_cost_snapshot)}/unit · Refund:{' '}
            {formatINR(item.refund_amount)} · Revenue Reversal: {formatINR(item.taxable_reversal)}
          </p>
        </div>
        <Badge variant={item.inventory_processed ? 'profit' : 'pending'}>
          {item.inventory_processed
            ? CONDITION_LABELS[item.product_condition]
            : 'Pending Physical Inspection'}
        </Badge>
      </CardHeader>
      <CardContent className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Physical Inspection Panel */}
        <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
          <p className="text-xs font-bold uppercase text-slate-600 flex items-center gap-1.5">
            <CheckCircle2 className="h-4 w-4 text-blue-600" />
            Physical Receipt & Stock Inspection
          </p>

          {item.inventory_processed ? (
            <div className="text-sm text-slate-700 space-y-1">
              <p>
                Inspected as{' '}
                <strong>{CONDITION_LABELS[item.product_condition]}</strong>.
              </p>
              <p className="text-xs text-slate-500">
                {item.product_condition === 'good_resellable' &&
                  'Sellable stock has been restored in the inventory ledger.'}
                {item.product_condition === 'damaged' &&
                  'Added to Damaged inventory bucket (sellable stock unchanged).'}
                {item.product_condition === 'wrong_product' &&
                  'Recorded as Wrong Product received + Missing original SKU (sellable stock NOT restored).'}
                {(item.product_condition === 'empty_box' ||
                  item.product_condition === 'missing') &&
                  'Original SKU recorded as Missing / Inventory Loss.'}
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="space-y-1">
                <Label>Inspected Condition</Label>
                <Select
                  value={condition}
                  onValueChange={(v) =>
                    setCondition(
                      v as
                        | 'good_resellable'
                        | 'damaged'
                        | 'wrong_product'
                        | 'empty_box'
                        | 'missing'
                    )
                  }
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="good_resellable">
                      Good / Resellable (Restores Sellable Stock)
                    </SelectItem>
                    <SelectItem value="damaged">
                      Damaged (Moves to Damaged Stock)
                    </SelectItem>
                    <SelectItem value="wrong_product">
                      Wrong Product Received (Does NOT restore SKU)
                    </SelectItem>
                    <SelectItem value="empty_box">
                      Empty Box (Marks SKU Missing)
                    </SelectItem>
                    <SelectItem value="missing">Missing Product</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label>Inspection / Wrong Item Notes</Label>
                <Input
                  placeholder="Optional details (e.g. received torn box / wrong item)"
                  value={wrongDesc}
                  onChange={(e) => setWrongDesc(e.target.value)}
                />
              </div>
              <Button
                type="button"
                variant="primary"
                className="w-full"
                onClick={handleInspect}
                disabled={inspecting}
              >
                {inspecting && <Loader2 className="h-4 w-4 animate-spin" />}
                Confirm Inspection & Post Inventory Ledger
              </Button>
            </div>
          )}
        </div>

        {/* Marketplace Claim Panel */}
        <form
          onSubmit={handleSaveClaim}
          className="rounded-xl border border-slate-200 bg-white p-4 space-y-3"
        >
          <p className="text-xs font-bold uppercase text-slate-600 flex items-center gap-1.5">
            <ShieldAlert className="h-4 w-4 text-amber-600" />
            Marketplace Claim & Recovery
          </p>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label>Claim Reference</Label>
              <Input
                required
                value={claimRef}
                onChange={(e) => setClaimRef(e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <Label>Claim Status</Label>
              <Select
                value={claimStatus}
                onValueChange={(v) => setClaimStatus(v as ClaimStatus)}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {Object.entries(CLAIM_STATUS_LABELS).map(([k, label]) => (
                    <SelectItem key={k} value={k}>
                      {label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label>Claim Amount (₹)</Label>
              <Input
                type="number"
                step="0.01"
                min="0"
                value={claimAmount}
                onChange={(e) => setClaimAmount(e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <Label>Actual Recovery (₹)</Label>
              <Input
                type="number"
                step="0.01"
                min="0"
                disabled={claimStatus !== 'recovered'}
                value={claimStatus === 'recovered' ? recoveryAmount : '0'}
                onChange={(e) => setRecoveryAmount(e.target.value)}
              />
            </div>
          </div>

          <div className="space-y-1">
            <Label>Evidence / Notes</Label>
            <Input
              placeholder="Unboxing video link / AWB / ticket notes"
              value={evidence}
              onChange={(e) => setEvidence(e.target.value)}
            />
          </div>

          <Button type="submit" variant="outline" className="w-full" disabled={savingClaim}>
            {savingClaim && <Loader2 className="h-4 w-4 animate-spin" />}
            {existingClaim ? 'Update Claim' : 'File Marketplace Claim'}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
