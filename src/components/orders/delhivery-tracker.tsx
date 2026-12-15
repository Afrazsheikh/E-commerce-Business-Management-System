'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import {
  Truck,
  ExternalLink,
  Loader2,
  MapPin,
  Search,
  Settings,
  CheckCircle2,
  AlertCircle,
  RefreshCw,
} from 'lucide-react';
import {
  syncOpenOrdersTrackingAction,
  trackDelhiveryAwbAction,
  type DelhiveryTrackActionResult,
} from '@/lib/actions/delhivery';
import { getDelhiveryTrackUrl } from '@/lib/tracking/delhivery';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

interface DelhiveryTrackModalProps {
  awb: string | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialResult?: DelhiveryTrackActionResult | null;
}

function getStatusBadgeVariant(
  category: 'delivered' | 'rto' | 'in_transit' | 'manifested' | 'other'
) {
  if (category === 'delivered') return 'profit';
  if (category === 'rto') return 'loss';
  if (category === 'in_transit') return 'pending';
  return 'sales';
}

export function DelhiveryTrackModal({
  awb,
  open,
  onOpenChange,
  initialResult,
}: DelhiveryTrackModalProps) {
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<DelhiveryTrackActionResult | null>(
    initialResult ?? null
  );
  const [fetchedAwb, setFetchedAwb] = useState<string>('');

  const cleanAwb = (awb || '').trim();
  const trackUrl = getDelhiveryTrackUrl(cleanAwb);

  async function fetchLiveStatus(targetAwb: string) {
    if (!targetAwb) return;
    setLoading(true);
    const res = await trackDelhiveryAwbAction(targetAwb);
    setResult(res);
    setFetchedAwb(targetAwb);
    setLoading(false);
  }

  const activeResult = fetchedAwb === cleanAwb ? result : initialResult ?? null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base">
            <Truck className="h-4 w-4 text-indigo-600" />
            Delhivery AWB Tracking
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-4">
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                Waybill / AWB Number
              </p>
              <p className="font-mono text-sm sm:text-base font-bold text-slate-900">
                {cleanAwb || '—'}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={loading || !cleanAwb}
                onClick={() => fetchLiveStatus(cleanAwb)}
              >
                {loading ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Search className="h-3.5 w-3.5" />
                )}
                Check via API
              </Button>
              <Button asChild size="sm" variant="primary">
                <a href={trackUrl} target="_blank" rel="noopener noreferrer">
                  <ExternalLink className="h-3.5 w-3.5" />
                  Track on Delhivery.com
                </a>
              </Button>
            </div>
          </div>

          {activeResult?.data && (
            <div className="space-y-3">
              <div className="rounded-xl border border-slate-200 p-3.5 space-y-2.5 bg-white">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                    <span className="text-sm font-bold text-slate-900">
                      {activeResult.data.currentStatus}
                    </span>
                  </div>
                  <Badge variant={getStatusBadgeVariant(activeResult.data.category)}>
                    {activeResult.data.subStatus || activeResult.data.currentStatus}
                  </Badge>
                </div>

                {(activeResult.data.origin || activeResult.data.destination) && (
                  <p className="text-xs text-slate-600 flex items-center gap-1.5">
                    <MapPin className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                    <span>
                      {activeResult.data.origin || 'Origin'} →{' '}
                      {activeResult.data.destination || 'Destination'}
                    </span>
                  </p>
                )}

                {activeResult.data.instructions && (
                  <p className="text-xs text-slate-500 bg-slate-50 rounded-lg p-2">
                    {activeResult.data.instructions}
                  </p>
                )}
              </div>

              {activeResult.data.scans.length > 0 && (
                <div className="space-y-2">
                  <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                    Scan Timeline ({activeResult.data.scans.length})
                  </p>
                  <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                    {activeResult.data.scans.map((scan, idx) => (
                      <div
                        key={`${scan.time}-${idx}`}
                        className="rounded-lg border border-slate-200/80 bg-white p-2.5 text-xs space-y-0.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-slate-900">
                            {scan.status || 'Scan Update'}
                          </span>
                          <span className="text-[11px] text-slate-400 font-mono">
                            {scan.time}
                          </span>
                        </div>
                        {scan.detail && <p className="text-slate-600">{scan.detail}</p>}
                        {scan.location && (
                          <p className="text-[11px] text-slate-400">{scan.location}</p>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {activeResult?.error && (
            <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3 text-xs text-amber-900 space-y-2">
              <div className="flex items-start gap-2">
                <AlertCircle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
                <p className="leading-relaxed">{activeResult.error}</p>
              </div>
              {!activeResult.hasToken && (
                <div className="pl-6">
                  <Link
                    href="/settings/business"
                    className="inline-flex items-center gap-1 font-semibold text-indigo-700 hover:underline"
                    onClick={() => onOpenChange(false)}
                  >
                    <Settings className="h-3 w-3" />
                    Add Delhivery API Token in Business Settings →
                  </Link>
                </div>
              )}
            </div>
          )}

          {!activeResult && !loading && (
            <p className="text-xs text-slate-500 leading-relaxed">
              Tap <strong>Track on Delhivery.com</strong> to open live tracking directly (works for all Meesho, Flipkart &amp; self-shipped AWBs), or click <strong>Check via API</strong> if you have saved your Delhivery One API token.
            </p>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

/**
 * Compact AWB lookup card to track any Delhivery AWB immediately.
 */
export function DelhiveryQuickLookupCard() {
  const router = useRouter();
  const [awbInput, setAwbInput] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [activeAwb, setActiveAwb] = useState<string | null>(null);
  const [initialResult, setInitialResult] = useState<DelhiveryTrackActionResult | null>(null);
  const [checking, setChecking] = useState(false);
  const [syncingAll, setSyncingAll] = useState(false);

  async function handleSyncAll() {
    setSyncingAll(true);
    const res = await syncOpenOrdersTrackingAction();
    setSyncingAll(false);
    if (res.error) {
      toast.error(res.error);
      return;
    }
    toast.success(
      `Synced ${res.syncedCount} AWB(s)${
        res.autoDeliveredCount > 0 ? ` · Auto-marked ${res.autoDeliveredCount} Delivered` : ''
      }`
    );
    router.refresh();
  }

  async function handleTrackSubmit(e: React.FormEvent) {
    e.preventDefault();
    const clean = awbInput.trim();
    if (!clean) return;
    setActiveAwb(clean);
    setChecking(true);
    const res = await trackDelhiveryAwbAction(clean);
    setInitialResult(res);
    setChecking(false);
    setModalOpen(true);
  }

  return (
    <>
      <Card className="border-indigo-200/80 bg-gradient-to-r from-indigo-50/70 via-white to-slate-50">
        <CardContent className="p-3.5 sm:p-4">
          <form
            onSubmit={handleTrackSubmit}
            className="flex flex-col sm:flex-row sm:items-center gap-2.5"
          >
            <div className="flex items-center gap-2 shrink-0">
              <div className="h-8 w-8 rounded-lg bg-indigo-600 text-white flex items-center justify-center">
                <Truck className="h-4 w-4" />
              </div>
              <div>
                <p className="text-xs font-bold text-slate-900 leading-tight">
                  Live Courier Tracker &amp; Auto-Sync
                </p>
                <p className="text-[11px] text-slate-500">
                  Paste AWB or auto-sync open orders via API
                </p>
              </div>
            </div>

            <div className="flex flex-1 flex-wrap sm:flex-nowrap gap-2">
              <Input
                value={awbInput}
                onChange={(e) => setAwbInput(e.target.value)}
                placeholder="Enter AWB (e.g. 1490844739752863)"
                className="bg-white font-mono text-xs sm:text-sm min-w-[160px]"
              />
              <Button
                type="submit"
                variant="primary"
                size="sm"
                disabled={checking || !awbInput.trim()}
                className="shrink-0 h-9"
              >
                {checking ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Search className="h-3.5 w-3.5" />
                )}
                Track AWB
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={syncingAll}
                onClick={handleSyncAll}
                className="shrink-0 h-9 bg-white"
              >
                {syncingAll ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <RefreshCw className="h-3.5 w-3.5 text-indigo-600" />
                )}
                Auto-Sync Open AWBs
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      <DelhiveryTrackModal
        awb={activeAwb}
        open={modalOpen}
        onOpenChange={setModalOpen}
        initialResult={initialResult}
      />
    </>
  );
}

/**
 * Reusable inline button for tracking a specific order's AWB number.
 */
export function TrackAwbButton({ awb, courier }: { awb: string; courier?: string }) {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<DelhiveryTrackActionResult | null>(null);
  if (!awb.trim()) return null;

  async function handleOpenAndTrack() {
    setLoading(true);
    const res = await trackDelhiveryAwbAction(awb, courier);
    setResult(res);
    setLoading(false);
    setOpen(true);
  }

  return (
    <>
      <button
        type="button"
        disabled={loading}
        onClick={handleOpenAndTrack}
        className="inline-flex items-center gap-1 rounded-md border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[11px] font-semibold text-indigo-700 hover:bg-indigo-100 disabled:opacity-60 cursor-pointer"
      >
        {loading ? (
          <Loader2 className="h-3 w-3 animate-spin" />
        ) : (
          <Truck className="h-3 w-3" />
        )}
        Track
      </button>
      <DelhiveryTrackModal
        awb={awb}
        open={open}
        onOpenChange={setOpen}
        initialResult={result}
      />
    </>
  );
}
