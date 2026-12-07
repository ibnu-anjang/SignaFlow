'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Lock, Mail, ShieldCheck, Tv } from 'lucide-react';
import { apiJson, ApiClientError } from '@/lib/api-client';
import { Alert, Button, Field, inputClass } from '@/components/ui/primitives';

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState('admin@signaflow.local');
  const [password, setPassword] = useState('AdminSignaFlow2026!');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      await apiJson('/api/v1/auth/login', 'POST', { email, password });
      router.replace('/dashboard');
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Gagal masuk ke sistem.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-[#f0f2f8] px-4 py-12">
      <div className="w-full max-w-[420px]">
        <div className="dk-card overflow-hidden">
          <div className="bg-[#1c232f] px-7 py-6 text-center">
            <div className="mx-auto h-11 w-11 rounded-xl bg-[#7267ef] text-white flex items-center justify-center shadow-sm">
              <Tv className="h-6 w-6" />
            </div>
            <h1 className="mt-3 text-xl font-bold text-white">SignaFlow CMS</h1>
            <p className="mt-1 text-xs text-[#94a3b8]">Digital Signage Control &amp; Kiosk Management</p>
          </div>

          <div className="p-7 space-y-5">
            {error && <Alert tone="danger">{error}</Alert>}

            <form onSubmit={handleSubmit} className="space-y-4">
              <Field label="Email Staf">
                <div className="relative">
                  <Mail className="h-4 w-4 text-[#8996a4] absolute left-3 top-2.5" />
                  <input
                    type="email"
                    required
                    className={`${inputClass} pl-9`}
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                  />
                </div>
              </Field>

              <Field label="Password">
                <div className="relative">
                  <Lock className="h-4 w-4 text-[#8996a4] absolute left-3 top-2.5" />
                  <input
                    type="password"
                    required
                    className={`${inputClass} pl-9`}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                  />
                </div>
              </Field>

              <Button type="submit" variant="primary" className="w-full py-2.5" disabled={loading}>
                <ShieldCheck className="h-4 w-4" />
                {loading ? 'Memeriksa...' : 'Masuk ke Dashboard'}
              </Button>
            </form>

            <div className="border-t border-[#edf0f5] pt-4">
              <div className="text-[11px] font-semibold uppercase tracking-wide text-[#8996a4] mb-2">
                Akses Cepat Demo
              </div>
              <div className="grid grid-cols-2 gap-2">
                <Button
                  type="button"
                  size="sm"
                  onClick={() => {
                    setEmail('admin@signaflow.local');
                    setPassword('AdminSignaFlow2026!');
                  }}
                >
                  Akun ADMIN
                </Button>
                <Button
                  type="button"
                  size="sm"
                  onClick={() => {
                    setEmail('operator@signaflow.local');
                    setPassword('OperatorSignaFlow2026!');
                  }}
                >
                  Akun OPERATOR
                </Button>
              </div>
            </div>
          </div>
        </div>

        <div className="mt-5 flex justify-center gap-4 text-xs text-[#6c757d]">
          <a href="/kiosk" className="hover:text-[#7267ef] font-medium">
            Buka Kiosk TV
          </a>
          <span>•</span>
          <a href="/simulasi.html" className="hover:text-[#7267ef] font-medium">
            Simulasi Alur Cerita
          </a>
        </div>
      </div>
    </div>
  );
}
