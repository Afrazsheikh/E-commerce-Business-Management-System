'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import {
  Store,
  ShieldCheck,
  Loader2,
  FileUp,
  BellRing,
  TrendingUp,
  Boxes,
} from 'lucide-react';
import {
  requestPasswordResetAction,
  signInAction,
  signUpAction,
} from '@/lib/actions/auth';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';

type AuthMode = 'login' | 'signup' | 'reset';

export default function LoginPage() {
  const router = useRouter();
  const [mode, setMode] = useState<AuthMode>('login');
  const [email, setEmail] = useState('seller@vyaparledger.in');
  const [password, setPassword] = useState('Seller@123');
  const [fullName, setFullName] = useState('');
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);

    try {
      if (mode === 'login') {
        const res = await signInAction({ email, password });
        if (res.error) {
          toast.error(res.error);
          return;
        }
        toast.success('Signed in successfully');
        router.push('/dashboard');
        router.refresh();
      } else if (mode === 'signup') {
        const res = await signUpAction({ email, password, fullName });
        if (res.error) {
          toast.error(res.error);
          return;
        }
        toast.success('Seller account created! Welcome to VyaparLedger.');
        router.push('/dashboard');
        router.refresh();
      } else {
        const res = await requestPasswordResetAction(email);
        if (res.error) {
          toast.error(res.error);
          return;
        }
        toast.success(res.message || 'Password reset requested');
        setMode('login');
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-[#f4f7fb]">
      <div className="lg:w-1/2 bg-gradient-to-br from-slate-950 via-indigo-950 to-slate-900 text-white p-8 lg:p-14 flex flex-col justify-between">
        <div className="flex items-center gap-3">
          <div className="h-11 w-11 rounded-2xl bg-gradient-to-br from-blue-500 to-indigo-600 flex items-center justify-center shadow-lg shadow-blue-600/30">
            <Store className="h-5 w-5 text-white" />
          </div>
          <div>
            <p className="font-bold text-lg tracking-tight">VyaparLedger</p>
            <p className="text-xs text-slate-400">E-Commerce Seller Accounting & Inventory</p>
          </div>
        </div>

        <div className="my-10 space-y-6 max-w-lg">
          <h1 className="text-3xl lg:text-4xl font-bold leading-tight">
            Know your <span className="text-emerald-400">actual net profit</span> across Meesho, Flipkart & Amazon.
          </h1>
          <p className="text-slate-300 text-sm leading-relaxed">
            Upload your daily shipping label PDFs, get 4-day location-wise delivery reminders,
            track returns & reverse charges, and see your real profit after every cost.
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
            <div className="rounded-2xl border border-white/10 bg-white/5 p-4 backdrop-blur-xs">
              <div className="flex items-center gap-2 text-sky-400 text-xs font-semibold uppercase">
                <FileUp className="h-4 w-4" /> Label PDF Import
              </div>
              <p className="text-xs text-slate-300 mt-1.5">
                Auto-extracts orders, SKUs, HSN & GST from Meesho PDFs with zero duplicates.
              </p>
            </div>
            <div className="rounded-2xl border border-white/10 bg-white/5 p-4 backdrop-blur-xs">
              <div className="flex items-center gap-2 text-amber-400 text-xs font-semibold uppercase">
                <BellRing className="h-4 w-4" /> 4-Day Delivery Stack
              </div>
              <p className="text-xs text-slate-300 mt-1.5">
                Location-wise reminders to mark Delivered, In Transit, RTO, or Customer Return.
              </p>
            </div>
            <div className="rounded-2xl border border-white/10 bg-white/5 p-4 backdrop-blur-xs">
              <div className="flex items-center gap-2 text-emerald-400 text-xs font-semibold uppercase">
                <TrendingUp className="h-4 w-4" /> True Net Profit
              </div>
              <p className="text-xs text-slate-300 mt-1.5">
                Includes COGS, packaging cost, marketplace fees, GST, and reverse shipping.
              </p>
            </div>
            <div className="rounded-2xl border border-white/10 bg-white/5 p-4 backdrop-blur-xs">
              <div className="flex items-center gap-2 text-indigo-400 text-xs font-semibold uppercase">
                <Boxes className="h-4 w-4" /> Inventory Ledger
              </div>
              <p className="text-xs text-slate-300 mt-1.5">
                Sellable vs Damaged buckets with inspection gates before restoring stock.
              </p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 text-xs text-slate-400">
          <ShieldCheck className="h-4 w-4 text-emerald-400" />
          <span>Powered by MongoDB Atlas & Encrypted Session Auth (INR ₹)</span>
        </div>
      </div>

      <div className="lg:w-1/2 flex items-center justify-center p-6 sm:p-10">
        <div className="w-full max-w-md space-y-4">
          <Card className="shadow-md">
            <CardHeader>
              <CardTitle className="text-xl">
                {mode === 'login' && 'Sign in to your Seller Dashboard'}
                {mode === 'signup' && 'Create Seller Owner Account'}
                {mode === 'reset' && 'Reset Password'}
              </CardTitle>
              <CardDescription>
                {mode === 'login' && 'Enter your email and password to manage your business.'}
                {mode === 'signup' && 'Single-owner account setup with default marketplaces.'}
                {mode === 'reset' && 'Request a password recovery reset for your seller email.'}
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleSubmit} className="space-y-4">
                {mode === 'signup' && (
                  <div className="space-y-1.5">
                    <Label htmlFor="fullName">Owner Full Name</Label>
                    <Input
                      id="fullName"
                      required
                      placeholder="e.g. Rajesh Sharma"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                    />
                  </div>
                )}

                <div className="space-y-1.5">
                  <Label htmlFor="email">Business Email</Label>
                  <Input
                    id="email"
                    type="email"
                    required
                    placeholder="seller@yourstore.in"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                  />
                </div>

                {mode !== 'reset' && (
                  <div className="space-y-1.5">
                    <Label htmlFor="password">Password</Label>
                    <Input
                      id="password"
                      type="password"
                      required
                      minLength={6}
                      placeholder="••••••••"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                    />
                  </div>
                )}

                <Button type="submit" variant="primary" className="w-full" disabled={loading}>
                  {loading && <Loader2 className="h-4 w-4 animate-spin" />}
                  {mode === 'login' && 'Sign In'}
                  {mode === 'signup' && 'Create Seller Account'}
                  {mode === 'reset' && 'Request Reset'}
                </Button>
              </form>

              {mode === 'login' && (
                <div className="mt-4 rounded-lg border border-blue-100 bg-blue-50/70 px-3 py-2 text-xs text-blue-900">
                  <p className="font-semibold">Default Starter Login:</p>
                  <p className="mt-0.5 font-mono">
                    Email: seller@vyaparledger.in · Password: Seller@123
                  </p>
                </div>
              )}

              <div className="mt-5 pt-4 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
                {mode === 'login' ? (
                  <>
                    <button
                      type="button"
                      onClick={() => setMode('signup')}
                      className="text-blue-600 hover:underline font-medium cursor-pointer"
                    >
                      New seller? Create account
                    </button>
                    <button
                      type="button"
                      onClick={() => setMode('reset')}
                      className="text-slate-500 hover:underline cursor-pointer"
                    >
                      Forgot password?
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => setMode('login')}
                    className="text-blue-600 hover:underline font-medium cursor-pointer"
                  >
                    Back to Sign In
                  </button>
                )}
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
