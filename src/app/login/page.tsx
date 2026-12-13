'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Store, ShieldCheck, Loader2 } from 'lucide-react';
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
    <div className="min-h-screen flex flex-col lg:flex-row bg-slate-50">
      <div className="lg:w-1/2 bg-slate-950 text-white p-8 lg:p-14 flex flex-col justify-between">
        <div className="flex items-center gap-3">
          <div className="h-10 w-10 rounded-xl bg-blue-600 flex items-center justify-center">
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
            Built for Indian online sellers. Track SKU-level inventory movements, manual orders,
            marketplace fees, GST input/output, customer returns, RTO, wrong returns, claims,
            and bank settlements without double-counting.
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
            <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
              <p className="text-xs font-semibold text-emerald-400 uppercase">Inventory Ledger</p>
              <p className="text-xs text-slate-300 mt-1">
                Sellable vs Damaged stock buckets with inspection gates before restoring stock.
              </p>
            </div>
            <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
              <p className="text-xs font-semibold text-blue-400 uppercase">True P&L Engine</p>
              <p className="text-xs text-slate-300 mt-1">
                Historical cost snapshots, ITC-aware GST, and pending vs recovered claim separation.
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
