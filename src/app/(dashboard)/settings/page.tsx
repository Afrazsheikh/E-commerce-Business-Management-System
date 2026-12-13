import Link from 'next/link';
import { Building2, Store, Warehouse, ArrowRight } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';

export default function SettingsHubPage() {
  const sections = [
    {
      title: 'Business Profile & GST',
      description:
        'Configure business name, owner details, Indian GSTIN, home state code, financial year, and inventory reservation policy.',
      href: '/settings/business',
      icon: Building2,
    },
    {
      title: 'Marketplace Fee Defaults',
      description:
        'Configure independent default commission, shipping, closing, collection, return, and RTO fees for Meesho, Flipkart & Amazon.',
      href: '/settings/marketplaces',
      icon: Store,
    },
    {
      title: 'Warehouse Configuration',
      description:
        'Manage your primary fulfillment warehouse address, state code for GST place of supply, and active status.',
      href: '/settings/warehouse',
      icon: Warehouse,
    },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">Settings</h1>
        <p className="text-sm text-slate-500">
          Manage business details, Indian GST configuration, marketplace fee templates, and warehouse rules.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        {sections.map((sec) => {
          const Icon = sec.icon;
          return (
            <Link key={sec.href} href={sec.href} className="group">
              <Card className="h-full transition-all hover:border-blue-300 hover:shadow-md">
                <CardHeader>
                  <div className="h-10 w-10 rounded-lg bg-slate-100 text-slate-700 flex items-center justify-center group-hover:bg-blue-50 group-hover:text-blue-600 transition-colors">
                    <Icon className="h-5 w-5" />
                  </div>
                  <CardTitle className="mt-3 flex items-center justify-between">
                    <span>{sec.title}</span>
                    <ArrowRight className="h-4 w-4 text-slate-400 group-hover:translate-x-1 group-hover:text-blue-600 transition-all" />
                  </CardTitle>
                  <CardDescription>{sec.description}</CardDescription>
                </CardHeader>
                <CardContent>
                  <span className="text-xs font-semibold text-blue-600">Configure →</span>
                </CardContent>
              </Card>
            </Link>
          );
        })}
      </div>
    </div>
  );
}
