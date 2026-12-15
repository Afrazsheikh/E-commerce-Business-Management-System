'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import { Loader2, Save, Copy } from 'lucide-react';
import { INDIAN_STATES } from '@/lib/accounting/constants';
import { updateBusinessProfileAction } from '@/lib/actions/settings';
import { changePasswordAction } from '@/lib/actions/auth';
import type { BusinessProfile } from '@/types/database';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Switch } from '@/components/ui/switch';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

const MONTHS = [
  { value: 1, label: 'January' },
  { value: 4, label: 'April (Indian FY Standard)' },
  { value: 7, label: 'July' },
  { value: 10, label: 'October' },
];

export function BusinessSettingsForm({ initial }: { initial: BusinessProfile }) {
  const [form, setForm] = useState(initial);
  const [saving, setSaving] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [changingPw, setChangingPw] = useState(false);

  async function handleChangePassword() {
    setChangingPw(true);
    const res = await changePasswordAction({ currentPassword, newPassword });
    setChangingPw(false);
    if (res.error) {
      toast.error(res.error);
    } else {
      toast.success('Login password updated');
      setCurrentPassword('');
      setNewPassword('');
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    const res = await updateBusinessProfileAction({
      business_name: form.business_name,
      owner_name: form.owner_name,
      business_email: form.business_email,
      phone_number: form.phone_number || '',
      business_address: form.business_address || '',
      state: form.state,
      state_code: form.state_code,
      gstin: form.gstin || '',
      financial_year_start_month: Number(form.financial_year_start_month),
      allow_negative_stock: Boolean(form.allow_negative_stock),
      enable_stock_reservation: Boolean(form.enable_stock_reservation),
      delhivery_api_token: form.delhivery_api_token || '',
      ship24_api_key: form.ship24_api_key || '',
      ship24_webhook_secret: form.ship24_webhook_secret || '',
    });
    setSaving(false);

    if (res.error) {
      toast.error(res.error);
    } else {
      toast.success('Business profile saved');
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>Company & Tax Registration</CardTitle>
          <CardDescription>Primary seller identity and GST registration details (INR ₹).</CardDescription>
        </CardHeader>
        <CardContent className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <Label htmlFor="business_name">Business Name</Label>
            <Input
              id="business_name"
              required
              value={form.business_name}
              onChange={(e) => setForm({ ...form, business_name: e.target.value })}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="owner_name">Owner Name</Label>
            <Input
              id="owner_name"
              required
              value={form.owner_name}
              onChange={(e) => setForm({ ...form, owner_name: e.target.value })}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="business_email">Business Email</Label>
            <Input
              id="business_email"
              type="email"
              required
              value={form.business_email}
              onChange={(e) => setForm({ ...form, business_email: e.target.value })}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="phone_number">Phone Number</Label>
            <Input
              id="phone_number"
              placeholder="+91 98765 43210"
              value={form.phone_number}
              onChange={(e) => setForm({ ...form, phone_number: e.target.value })}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="gstin">GSTIN (15 characters, optional)</Label>
            <Input
              id="gstin"
              placeholder="27ABCDE1234F1Z5"
              maxLength={15}
              value={form.gstin}
              onChange={(e) => setForm({ ...form, gstin: e.target.value.toUpperCase() })}
            />
          </div>
          <div className="space-y-1.5">
            <Label>Financial Year Start Month</Label>
            <Select
              value={String(form.financial_year_start_month)}
              onValueChange={(val) =>
                setForm({ ...form, financial_year_start_month: Number(val) })
              }
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {MONTHS.map((m) => (
                  <SelectItem key={m.value} value={String(m.value)}>
                    {m.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label>Business State</Label>
            <Select
              value={form.state}
              onValueChange={(val) => {
                const found = INDIAN_STATES.find((s) => s.name === val);
                setForm({
                  ...form,
                  state: val,
                  state_code: found?.code || form.state_code,
                });
              }}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {INDIAN_STATES.map((s) => (
                  <SelectItem key={s.code} value={s.name}>
                    {s.name} ({s.code})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="state_code">State Code</Label>
            <Input
              id="state_code"
              value={form.state_code}
              onChange={(e) => setForm({ ...form, state_code: e.target.value })}
            />
          </div>
          <div className="space-y-1.5 md:col-span-2">
            <Label htmlFor="business_address">Business Address</Label>
            <Textarea
              id="business_address"
              value={form.business_address}
              onChange={(e) => setForm({ ...form, business_address: e.target.value })}
            />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Inventory Ledger Policies</CardTitle>
          <CardDescription>Control how orders reserve and deduct sellable stock.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex items-center justify-between gap-4 rounded-lg border border-slate-200 p-4">
            <div>
              <p className="text-sm font-medium text-slate-900">
                Reserve stock when order is marked Shipped
              </p>
              <p className="text-xs text-slate-500">
                Automatically reserves available quantity on shipment and releases on delivery or cancellation.
              </p>
            </div>
            <Switch
              checked={form.enable_stock_reservation}
              onCheckedChange={(checked) =>
                setForm({ ...form, enable_stock_reservation: checked })
              }
            />
          </div>

          <div className="flex items-center justify-between gap-4 rounded-lg border border-slate-200 p-4">
            <div>
              <p className="text-sm font-medium text-slate-900">Allow Negative Stock</p>
              <p className="text-xs text-slate-500">
                Recommended OFF. When disabled, orders cannot be shipped or delivered if sellable stock is insufficient.
              </p>
            </div>
            <Switch
              checked={form.allow_negative_stock}
              onCheckedChange={(checked) => setForm({ ...form, allow_negative_stock: checked })}
            />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Courier Live Tracking (Delhivery API — Optional)</CardTitle>
          <CardDescription>
            Paste your Delhivery One API Token to fetch live AWB scan timelines inside the dashboard. Note: For Meesho-booked Delhivery AWBs without your own client token, you can still track any AWB via the built-in 1-click Delhivery.com tracker.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-2">
          <Label htmlFor="delhivery_api_token">Delhivery One API Token (Own Account Shipments)</Label>
          <Input
            id="delhivery_api_token"
            type="password"
            placeholder="Paste token from Delhivery One → Settings → API Setup"
            value={form.delhivery_api_token || ''}
            onChange={(e) => setForm({ ...form, delhivery_api_token: e.target.value })}
          />

          <div className="border-t border-slate-200 pt-4 mt-4 space-y-3">
            <div>
              <Label htmlFor="ship24_api_key">
                Ship24 Universal API Key (Auto-tracks Meesho, Flipkart &amp; All Couriers)
              </Label>
              <p className="text-xs text-slate-500 mt-0.5">
                Get a free API key at ship24.com (~100 trial shipments, then 10/mo free) to track Meesho/Flipkart AWBs across Delhivery, Xpressbees, Shadowfax &amp; Ekart automatically inside your dashboard.
              </p>
              <Input
                id="ship24_api_key"
                type="password"
                className="mt-1.5"
                placeholder="apik_... from Ship24 Dashboard"
                value={form.ship24_api_key || ''}
                onChange={(e) => setForm({ ...form, ship24_api_key: e.target.value })}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label htmlFor="ship24_webhook_secret">Webhook Secret (Auto-Updates)</Label>
                <div className="flex gap-2">
                  <Input
                    id="ship24_webhook_secret"
                    placeholder="e.g. my-secret-2026"
                    value={form.ship24_webhook_secret || ''}
                    onChange={(e) =>
                      setForm({ ...form, ship24_webhook_secret: e.target.value })
                    }
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      setForm({
                        ...form,
                        ship24_webhook_secret: crypto.randomUUID().replace(/-/g, '').slice(0, 16),
                      })
                    }
                  >
                    Generate
                  </Button>
                </div>
              </div>

              <div className="space-y-1">
                <Label>Ship24 Webhook URL</Label>
                <div className="flex gap-2">
                  <Input
                    readOnly
                    className="font-mono text-xs bg-slate-50"
                    value={
                      form.ship24_webhook_secret
                        ? `/api/tracking/ship24-webhook?secret=${form.ship24_webhook_secret}`
                        : 'Generate & save a Webhook Secret first'
                    }
                  />
                  {form.ship24_webhook_secret && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={async () => {
                        const url = `${window.location.origin}/api/tracking/ship24-webhook?secret=${form.ship24_webhook_secret}`;
                        await navigator.clipboard.writeText(url);
                        toast.success('Full Webhook URL copied');
                      }}
                    >
                      <Copy className="h-3.5 w-3.5" />
                    </Button>
                  )}
                </div>
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      <div className="flex justify-end">
        <Button type="submit" variant="primary" disabled={saving}>
          {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
          Save Business Settings
        </Button>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Account Security (Change Password)</CardTitle>
          <CardDescription>
            Update your login password anytime after signing in with the default credentials.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid grid-cols-1 md:grid-cols-3 gap-4 items-end">
          <div className="space-y-1.5">
            <Label htmlFor="current_pw">Current Password</Label>
            <Input
              id="current_pw"
              type="password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="new_pw">New Password (min 6 chars)</Label>
            <Input
              id="new_pw"
              type="password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
            />
          </div>
          <div>
            <Button
              type="button"
              variant="outline"
              disabled={changingPw || !currentPassword || newPassword.length < 6}
              onClick={handleChangePassword}
            >
              {changingPw && <Loader2 className="h-4 w-4 animate-spin" />}
              Update Password
            </Button>
          </div>
        </CardContent>
      </Card>
    </form>
  );
}
