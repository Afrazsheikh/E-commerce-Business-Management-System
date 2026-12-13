import { redirect } from 'next/navigation';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { requireAuthenticatedUser } from '@/lib/auth/session';
import { findAllClean } from '@/lib/mongodb/client';
import { formatDateIN, formatINR } from '@/lib/accounting/format';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import type { InventoryMovement } from '@/types/database';

export default async function InventoryHistoryPage() {
  const { db, user } = await requireAuthenticatedUser();
  if (!user) redirect('/login');

  const movements = await findAllClean<InventoryMovement>(
    db,
    'inventory_movements',
    { owner_id: user.id },
    { movement_date: -1, created_at: -1 },
    200
  );

  return (
    <div className="space-y-6">
      <div>
        <Link
          href="/inventory"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-800 mb-2"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Inventory
        </Link>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          Inventory Movement Ledger
        </h1>
        <p className="text-sm text-slate-500">
          Complete immutable audit trail of every stock increase, reservation, sale, return, and write-off.
        </p>
      </div>

      <Card>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Date</TableHead>
                <TableHead>SKU</TableHead>
                <TableHead>Movement Type</TableHead>
                <TableHead>Bucket</TableHead>
                <TableHead className="text-right">Qty Delta</TableHead>
                <TableHead className="text-right">Unit Cost</TableHead>
                <TableHead className="text-right">Total Value</TableHead>
                <TableHead>Reference</TableHead>
                <TableHead>Reason / Notes</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {movements.map((m) => (
                <TableRow key={m.id}>
                  <TableCell className="whitespace-nowrap text-xs">
                    {formatDateIN(m.movement_date)}
                  </TableCell>
                  <TableCell className="font-mono text-xs font-semibold">{m.sku}</TableCell>
                  <TableCell className="text-xs font-medium">{m.movement_type}</TableCell>
                  <TableCell>
                    <Badge variant="outline" className="text-[11px]">
                      {m.bucket}
                    </Badge>
                  </TableCell>
                  <TableCell
                    className={`text-right font-bold ${
                      m.quantity_delta > 0 ? 'text-emerald-600' : 'text-red-600'
                    }`}
                  >
                    {m.quantity_delta > 0 ? `+${m.quantity_delta}` : m.quantity_delta}
                  </TableCell>
                  <TableCell className="text-right text-xs">{formatINR(m.unit_cost)}</TableCell>
                  <TableCell className="text-right text-xs font-medium">
                    {formatINR(m.total_cost)}
                  </TableCell>
                  <TableCell className="text-xs font-mono text-slate-600">
                    {m.reference_code || m.reference_type}
                  </TableCell>
                  <TableCell className="text-xs text-slate-500 max-w-[240px] truncate">
                    {m.reason || m.notes || '—'}
                  </TableCell>
                </TableRow>
              ))}
              {movements.length === 0 && (
                <TableRow>
                  <TableCell colSpan={9} className="text-center py-8 text-slate-500">
                    No inventory movements recorded yet.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}
