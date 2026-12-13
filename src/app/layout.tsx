import type { Metadata } from 'next';
import { Toaster } from 'sonner';
import './globals.css';

export const metadata: Metadata = {
  title: 'VyaparLedger — E-Commerce Seller P&L & Inventory System',
  description:
    'Complete Indian e-commerce seller management system for Meesho, Flipkart & Amazon with inventory ledger, returns/RTO tracking, GST, and true net profit calculation.',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-slate-50 text-slate-900 antialiased">
        {children}
        <Toaster richColors position="top-right" closeButton />
      </body>
    </html>
  );
}
