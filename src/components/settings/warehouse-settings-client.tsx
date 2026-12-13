'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Loader2, Save, Warehouse as WarehouseIcon } from 'lucide-react';
import { INDIAN_STATES } from '@/lib/accounting/constants';
import { saveWarehouseAction } from '@/lib/actions/settings';
import type { Warehouse } from '@/types/database';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Switch } from '@/components/ui/switch';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Badge } from '@/components/ui/badge';

export function WarehouseSettingsClient({ warehouses }: { warehouses: Warehouse[] }) {
  const router = useRouter();
  const primary = warehouses[0];
  const [form, setForm] = useState<Warehouse>(
    primary || {
      id: '',
      owner_id: '',
      name: 'Main Warehouse',
      code: 'WH-01',
      address: '',
      state: 'Maharashtra',
      state_code: '27',
      pincode: '',
      is_default: true,
      is_active: true,
    }
  );
  const [saving, setSaving] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    const res = await saveWarehouseAction({
      id: form.id || undefined,
      name: form.name,
      code: form.code,
      address: form.address || '',
      state: form.state,
      state_code: form.state_code,
      pincode: form.pincode || '',
      is_default: form.is_default,
      is_active: form.is_active,
    });
    setSaving(false);

    if (res.error) toast.error(res.error);
    else {
      toast.success('Warehouse updated');
      router.refresh();
    }
  }

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between">
        <div className="flex items-center gap-2.5">
          <WarehouseIcon className="h-5 w-5 text-blue-600" />
          <CardTitle>{form.name}</CardTitle>
        </div>
        <Badge variant="profit">Primary Warehouse</Badge>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSubmit} className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <Label>Warehouse Name</Label>
            <Input
              required
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
            />
          </div>
          <div className="space-y-1.5">
            <Label>Warehouse Code</Label>
            <Input
              required
              value={form.code}
              onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })}
            />
          </div>
          <div className="space-y-1.5">
            <Label>State</Label>
            <Select
              value={form.state}
              onValueChange={(val) => {
                const found = INDIAN_STATES.find((s) => s.name === val);
                setForm({ ...form, state: val, state_code: found?.code || form.state_code });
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
            <Label>Pincode</Label>
            <Input
              value={form.pincode || ''}
              onChange={(e) => setForm({ ...form, pincode: e.target.value })}
              placeholder="400001"
            />
          </div>
          <div className="space-y-1.5 md:col-span-2">
            <Label>Address</Label>
            <Textarea
              value={form.address || ''}
              onChange={(e) => setForm({ ...form, address: e.target.value })}
            />
          </div>
          <div className="flex items-center justify-between md:col-span-2 rounded-lg border border-slate-200 p-3">
            <span className="text-sm font-medium text-slate-700">Warehouse Active</span>
            <Switch
              checked={form.is_active}
              onCheckedChange={(checked) => setForm({ ...form, is_active: checked })}
            />
          </div>
          <div className="md:col-span-2 flex justify-end">
            <Button type="submit" variant="primary" disabled={saving}>
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
              Save Warehouse
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
