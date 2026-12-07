'use client';

import React, { useEffect, useState } from 'react';
import { ShieldAlert, Trash2, UserPlus } from 'lucide-react';
import { apiFetch, apiJson, ApiClientError } from '@/lib/api-client';
import { useAuthUser } from '@/components/AdminShell';
import { useFeedback } from '@/components/ui/FeedbackProvider';
import { Badge, Button, Card, CardHeader, Field, inputClass, PageHeader } from '@/components/ui/primitives';
import type { UserRole } from '@/types/contracts';

interface StaffUser {
  id: string;
  email: string;
  fullName: string;
  role: UserRole;
  isActive: boolean;
  createdAt: string;
}

export default function UsersPage() {
  const { user: currentUser, isAdmin } = useAuthUser();
  const { toast, confirm } = useFeedback();
  const [users, setUsers] = useState<StaffUser[]>([]);
  const [saving, setSaving] = useState(false);

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<UserRole>('OPERATOR');

  async function loadUsers() {
    try {
      const res = await apiFetch<{ items: StaffUser[] }>('/api/v1/users');
      setUsers(res.items);
    } catch (err) {
      toast.error(err instanceof ApiClientError ? err.message : 'Gagal memuat pengguna.');
    }
  }

  useEffect(() => {
    if (isAdmin) loadUsers();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAdmin]);

  if (!isAdmin) {
    return (
      <Card className="p-8 text-center max-w-lg mx-auto mt-10 space-y-3">
        <ShieldAlert className="h-10 w-10 text-[#ea4d4d] mx-auto" />
        <h2 className="text-lg font-bold text-[#1c232f]">Akses Khusus Administrator</h2>
        <p className="text-sm text-[#6c757d]">
          Manajemen akun staf CMS hanya dapat diakses oleh pengguna dengan role <strong>ADMIN</strong>.
        </p>
      </Card>
    );
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      await apiJson('/api/v1/users', 'POST', { fullName, email, password, role });
      toast.success(`Akun "${fullName}" (${role}) berhasil ditambahkan.`);
      setFullName('');
      setEmail('');
      setPassword('');
      setRole('OPERATOR');
      await loadUsers();
    } catch (err) {
      toast.error(err instanceof ApiClientError ? err.message : 'Gagal menambah pengguna.');
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleActive(u: StaffUser) {
    try {
      await apiJson(`/api/v1/users/${u.id}`, 'PATCH', { isActive: !u.isActive });
      toast.success(
        !u.isActive ? `Akun ${u.fullName} diaktifkan kembali.` : `Akun ${u.fullName} dinonaktifkan (sesi aktif langsung dicabut).`,
      );
      await loadUsers();
    } catch (err) {
      toast.error(err instanceof ApiClientError ? err.message : 'Gagal mengubah status.');
    }
  }

  async function handleChangeRole(u: StaffUser, newRole: UserRole) {
    try {
      await apiJson(`/api/v1/users/${u.id}`, 'PATCH', { role: newRole });
      toast.success(`Role ${u.fullName} diubah menjadi ${newRole}.`);
      await loadUsers();
    } catch (err) {
      toast.error(err instanceof ApiClientError ? err.message : 'Gagal mengubah role.');
    }
  }

  async function handleDelete(u: StaffUser) {
    const ok = await confirm({
      title: 'Hapus Akun Staf?',
      message: `Akun "${u.fullName}" (${u.email}) akan dihapus permanen. Data konten yang pernah dibuat tetap aman.`,
      confirmLabel: 'Ya, Hapus',
      variant: 'danger',
    });
    if (!ok) return;
    try {
      await apiJson(`/api/v1/users/${u.id}`, 'DELETE');
      toast.success(`Akun ${u.email} dihapus.`);
      await loadUsers();
    } catch (err) {
      toast.error(err instanceof ApiClientError ? err.message : 'Gagal menghapus akun.');
    }
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="Kelola Pengguna Staf"
        description="Tambah akun Administrator atau Operator baru, ubah role, dan aktif/nonaktifkan akses secara instan."
      />

      <Card>
        <CardHeader title="Tambah Akun Staf Baru" subtitle="Password otomatis dienkripsi dengan bcrypt" />
        <form onSubmit={handleCreate} className="p-4 sm:p-5 grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-4 items-end">
          <Field label="Nama Lengkap">
            <input type="text" required className={inputClass} value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="Budi Santoso" />
          </Field>
          <Field label="Email">
            <input type="email" required className={inputClass} value={email} onChange={(e) => setEmail(e.target.value)} placeholder="budi@signaflow.local" />
          </Field>
          <Field label="Password (min 8 karakter)">
            <input type="password" minLength={8} required className={inputClass} value={password} onChange={(e) => setPassword(e.target.value)} placeholder="••••••••" />
          </Field>
          <div className="flex gap-2 items-end">
            <div className="flex-1 min-w-0">
              <Field label="Role">
                <select className={inputClass} value={role} onChange={(e) => setRole(e.target.value as UserRole)}>
                  <option value="OPERATOR">OPERATOR</option>
                  <option value="ADMIN">ADMIN</option>
                </select>
              </Field>
            </div>
            <Button type="submit" variant="primary" disabled={saving}>
              <UserPlus className="h-4 w-4" />
              {saving ? '...' : 'Tambah'}
            </Button>
          </div>
        </form>
      </Card>

      <Card>
        <CardHeader title="Daftar Akun Staf CMS" subtitle={`${users.length} akun terdaftar`} />

        {/* Mobile Card View (< md) */}
        <div className="md:hidden divide-y divide-[#edf0f5]">
          {users.map((u) => {
            const isSelf = u.id === currentUser?.id;
            return (
              <div key={u.id} className="p-4 space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-semibold text-sm text-[#1c232f] truncate">
                      {u.fullName} {isSelf && <Badge tone="primary">Kamu</Badge>}
                    </div>
                    <div className="text-xs text-[#6c757d] truncate">{u.email}</div>
                  </div>
                  <Badge tone={u.isActive ? 'success' : 'danger'}>{u.isActive ? 'Aktif' : 'Nonaktif'}</Badge>
                </div>
                {!isSelf && (
                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      value={u.role}
                      onChange={(e) => handleChangeRole(u, e.target.value as UserRole)}
                      className="rounded-lg border border-[#dbe0e5] px-2.5 py-1.5 text-xs bg-white"
                    >
                      <option value="ADMIN">ADMIN</option>
                      <option value="OPERATOR">OPERATOR</option>
                    </select>
                    <Button size="sm" className="flex-1" onClick={() => handleToggleActive(u)}>
                      {u.isActive ? 'Nonaktifkan' : 'Aktifkan'}
                    </Button>
                    <Button size="sm" variant="danger" onClick={() => handleDelete(u)}>
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* Desktop Table View (md+) */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-[#f8f9fa] text-[11px] font-bold uppercase text-[#5b6b79]">
              <tr>
                <th className="px-5 py-3">Nama &amp; Email</th>
                <th className="px-4 py-3">Role</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-5 py-3 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#edf0f5]">
              {users.map((u) => {
                const isSelf = u.id === currentUser?.id;
                return (
                  <tr key={u.id} className="hover:bg-[#f8f9fc]">
                    <td className="px-5 py-3.5">
                      <div className="font-semibold text-[#1c232f]">
                        {u.fullName} {isSelf && <Badge tone="primary">Kamu</Badge>}
                      </div>
                      <div className="text-xs text-[#6c757d]">{u.email}</div>
                    </td>
                    <td className="px-4 py-3.5">
                      <select
                        disabled={isSelf}
                        value={u.role}
                        onChange={(e) => handleChangeRole(u, e.target.value as UserRole)}
                        className="rounded-lg border border-[#dbe0e5] px-2.5 py-1 text-xs bg-white disabled:opacity-60"
                      >
                        <option value="ADMIN">ADMIN</option>
                        <option value="OPERATOR">OPERATOR</option>
                      </select>
                    </td>
                    <td className="px-4 py-3.5">
                      <Badge tone={u.isActive ? 'success' : 'danger'}>{u.isActive ? 'Aktif' : 'Nonaktif'}</Badge>
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      {!isSelf && (
                        <div className="inline-flex gap-1.5">
                          <Button size="sm" onClick={() => handleToggleActive(u)}>
                            {u.isActive ? 'Nonaktifkan' : 'Aktifkan'}
                          </Button>
                          <Button size="sm" variant="danger" onClick={() => handleDelete(u)}>
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
