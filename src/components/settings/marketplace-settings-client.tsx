'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import { Loader2, Save } from 'lucide-react';
import { updateMarketplaceAction } from '@/lib/actions/settings';
import type { Marketplace } from '@/types/database';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';

export function MarketplaceSettingsClient({ marketplaces }: { marketplaces: Marketplace[] }) {
  return (
    <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
      {marketplaces.map((mp) => (
        <MarketplaceCard key={mp.id} marketplace={mp} />
      ))}
    </div>
  );
}

function MarketplaceCard({ marketplace }: { marketplace: Marketplace }) {
  const [form, setForm] = useState(marketplace);
  const [saving, setSaving] = useState(false);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    const res = await updateMarketplaceAction({
      id: form.id,
      default_commission_pct: Number(form.default_commission_pct),
      default_commission_fixed: Number(form.default_commission_fixed),
      default_forward_shipping: Number(form.default_forward_shipping),
      default_closing_fee: Number(form.default_closing_fee),
      default_collection_fee: Number(form.default_collection_fee),
      default_return_shipping_fee: Number(form.default_return_shipping_fee),
      default_rto_fee: Number(form.default_rto_fee),
      default_other_charges: Number(form.default_other_charges),
      gst_on_fees_rate: Number(form.gst_on_fees_rate),
      is_active: Boolean(form.is_active),
      notes: form.notes || '',
    });
    setSaving(false);

    if (res.error) toast.error(res.error);
    else toast.success(`${form.name} defaults updated`);
  }

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-3">
        <div>
          <CardTitle className="text-lg">{form.name}</CardTitle>
          <CardDescription>Slug: {form.slug}</CardDescription>
        </div>
        <div className="flex items-center gap-2">
          <Badge variant={form.is_active ? 'profit' : 'secondary'}>
            {form.is_active ? 'Active' : 'Inactive'}
          </Badge>
          <Switch
            checked={form.is_active}
            onCheckedChange={(checked) => setForm({ ...form, is_active: checked })}
          />
        </div>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSave} className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label>Commission (%)</Label>
              <Input
                type="number"
                step="0.01"
                min="0"
                value={form.default_commission_pct}
                onChange={(e) =>
                  setForm({ ...form, default_commission_pct: Number(e.target.value) })
                }
              />
            </div>
            <div className="space-y-1">
              <Label>Fixed Comm. (₹)</Label>
              <Input
                type="number"
                step="0.01"
                min="0"
                value={form.default_commission_fixed}
                onChange={(e) =>
                  setForm({ ...form, default_commission_fixed: Number(e.target.value) })
                }
              />
            </div>
            <div className="space-y-1">
              <Label>Forward Ship (₹)</Label>
              <Input
                type="number"
                step="0.01"
                min="0"
                value={form.default_forward_shipping}
                onChange={(e) =>
                  setForm({ ...form, default_forward_shipping: Number(e.target.value) })
                }
              />
            </div>
            <div className="space-y-1">
              <Label>Closing Fee (₹)</Label>
              <Input
                type="number"
                step="0.01"
                min="0"
                value={form.default_closing_fee}
                onChange={(e) =>
                  setForm({ ...form, default_closing_fee: Number(e.target.value) })
                }
              />
            </div>
            <div className="space-y-1">
              <Label>Collection Fee (₹)</Label>
              <Input
                type="number"
                step="0.01"
                min="0"
                value={form.default_collection_fee}
                onChange={(e) =>
                  setForm({ ...form, default_collection_fee: Number(e.target.value) })
                }
              />
            </div>
            <div className="space-y-1">
              <Label>Return Fee (₹)</Label>
              <Input
                type="number"
                step="0.01"
                min="0"
                value={form.default_return_shipping_fee}
                onChange={(e) =>
                  setForm({ ...form, default_return_shipping_fee: Number(e.target.value) })
                }
              />
            </div>
            <div className="space-y-1">
              <Label>RTO Fee (₹, can be 0)</Label>
              <Input
                type="number"
                step="0.01"
                min="0"
                value={form.default_rto_fee}
                onChange={(e) => setForm({ ...form, default_rto_fee: Number(e.target.value) })}
              />
            </div>
            <div className="space-y-1">
              <Label>Other Charges (₹)</Label>
              <Input
                type="number"
                step="0.01"
                min="0"
                value={form.default_other_charges}
                onChange={(e) =>
                  setForm({ ...form, default_other_charges: Number(e.target.value) })
                }
              />
            </div>
            <div className="space-y-1 col-span-2">
              <Label>GST on Marketplace Fees (%)</Label>
              <Input
                type="number"
                step="0.01"
                min="0"
                value={form.gst_on_fees_rate}
                onChange={(e) => setForm({ ...form, gst_on_fees_rate: Number(e.target.value) })}
              />
            </div>
          </div>

          <div className="space-y-1">
            <Label>Fee Notes</Label>
            <Textarea
              rows={2}
              placeholder="e.g. Zero RTO fee on Meesho; tier-based shipping on Flipkart"
              value={form.notes || ''}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
            />
          </div>

          <Button type="submit" variant="primary" className="w-full" disabled={saving}>
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
            Save {form.name} Defaults
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
