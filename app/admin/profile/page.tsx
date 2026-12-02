'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  Activity,
  CheckCircle2,
  KeyRound,
  LogOut,
  ShieldCheck,
  UserCheck,
  X,
} from 'lucide-react';
import { AdminGuard } from '@/components/admin/AdminGuard';
import { AdminShell } from '@/components/admin/AdminShell';
import { useAdminAuth } from '@/lib/admin-auth';
import { subscribeActivityLogs } from '@/lib/cms-service';
import { ActivityLogEntry } from '@/lib/types';

function AdminProfileContent() {
  const router = useRouter();
  const { user, adminProfile, sendResetEmail, logout, authError, clearAuthError } =
    useAdminAuth();
  const [logs, setLogs] = useState<ActivityLogEntry[]>([]);
  const [resetSent, setResetSent] = useState(false);
  const [sendingReset, setSendingReset] = useState(false);

  useEffect(() => {
    const unsub = subscribeActivityLogs(setLogs, 20);
    return () => unsub();
  }, []);

  const handleSendPasswordReset = async () => {
    if (!user?.email || sendingReset) return;
    clearAuthError();
    setSendingReset(true);
    setResetSent(false);
    try {
      const ok = await sendResetEmail(user.email);
      if (ok) setResetSent(true);
    } finally {
      setSendingReset(false);
    }
  };

  const handleLogout = async () => {
    await logout();
    router.replace('/dashboard-selection');
  };

  return (
    <AdminShell
      title="Admin Profile & Security"
      subtitle="Verify your Owner authentication identity, manage password resets, and review CMS audit history."
    >
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <section className="lg:col-span-5 bg-white rounded-2xl border border-[#e6ebe6] p-6 shadow-xs space-y-5">
          <div className="flex items-center gap-4">
            <div className="w-14 h-14 rounded-2xl bg-[#1b5e20] text-white font-extrabold text-xl flex items-center justify-center uppercase">
              {user?.email?.charAt(0) || 'O'}
            </div>
            <div className="min-w-0">
              <div className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#e8f5e9] text-[#1b5e20] text-[10px] font-extrabold uppercase tracking-wider mb-1">
                <ShieldCheck className="w-3 h-3" />
                <span>Authorized Owner Role</span>
              </div>
              <h2 className="text-base font-extrabold text-[#171c18] truncate">
                {adminProfile?.displayName || user?.displayName || 'HI OPPA Owner'}
              </h2>
              <p className="text-xs text-[#4a554a] truncate">{user?.email}</p>
            </div>
          </div>

          <div className="space-y-2.5 pt-3 border-t border-[#e6ebe6] text-xs">
            <div className="flex items-center justify-between py-1">
              <span className="text-[#4a554a] font-semibold">Firebase UID</span>
              <span className="font-mono text-[11px] text-[#171c18] truncate max-w-[200px]">
                {user?.uid}
              </span>
            </div>
            <div className="flex items-center justify-between py-1">
              <span className="text-[#4a554a] font-semibold">Email Verification</span>
              <span className="inline-flex items-center gap-1 font-bold text-[#1b5e20]">
                <UserCheck className="w-3.5 h-3.5" />
                <span>{user?.emailVerified ? 'Verified' : 'Unverified'}</span>
              </span>
            </div>
            <div className="flex items-center justify-between py-1">
              <span className="text-[#4a554a] font-semibold">Last Sign-In</span>
              <span className="font-semibold text-[#171c18]">
                {adminProfile?.lastLoginAt
                  ? new Date(adminProfile.lastLoginAt).toLocaleString()
                  : 'Active Session'}
              </span>
            </div>
          </div>

          {resetSent && (
            <div className="p-3 rounded-xl bg-[#e8f5e9] border border-[#a5d6a7] text-xs font-semibold text-[#1b5e20] flex items-center justify-between">
              <span className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                Password reset email sent to {user?.email}.
              </span>
              <button type="button" onClick={() => setResetSent(false)}>
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {authError && (
            <div className="p-3 rounded-xl bg-[#ffdad6]/60 border border-[#ba1a1a]/30 text-xs font-semibold text-[#ba1a1a]">
              {authError}
            </div>
          )}

          <div className="space-y-2.5 pt-2">
            <button
              type="button"
              disabled={sendingReset}
              onClick={() => void handleSendPasswordReset()}
              className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#f5f7f5] hover:bg-[#e8f5e9] border border-[#e6ebe6] hover:border-[#1b5e20] text-[#171c18] text-xs font-bold transition-colors"
            >
              <KeyRound className="w-4 h-4 text-[#1b5e20]" />
              <span>{sendingReset ? 'Sending Reset Email...' : 'Send Password Reset Email'}</span>
            </button>
            <button
              type="button"
              onClick={() => void handleLogout()}
              className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#ba1a1a] hover:opacity-90 text-white text-xs font-bold uppercase tracking-wider transition-opacity"
            >
              <LogOut className="w-4 h-4" />
              <span>Sign Out of Website Dashboard</span>
            </button>
          </div>
        </section>

        <section className="lg:col-span-7 bg-white rounded-2xl border border-[#e6ebe6] p-6 shadow-xs space-y-4">
          <div className="flex items-center justify-between pb-2 border-b border-[#e6ebe6]">
            <div className="flex items-center gap-2">
              <Activity className="w-4 h-4 text-[#1b5e20]" />
              <h2 className="text-sm font-extrabold uppercase tracking-wider text-[#171c18]">
                Owner Audit Activity History
              </h2>
            </div>
            <span className="text-[11px] text-[#4a554a]">Last {logs.length} actions</span>
          </div>

          {logs.length === 0 ? (
            <div className="py-12 text-center bg-[#f5f7f5] rounded-xl border border-[#e6ebe6] text-xs text-[#4a554a]">
              No Firestore activity logs recorded yet.
            </div>
          ) : (
            <div className="space-y-2.5 max-h-[480px] overflow-y-auto pr-1">
              {logs.map((entry) => (
                <div
                  key={entry.id}
                  className="p-3 rounded-xl bg-[#f5f7f5] border border-[#e6ebe6] flex items-start justify-between gap-3"
                >
                  <div className="space-y-0.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="px-2 py-0.5 rounded bg-[#e8f5e9] text-[#1b5e20] text-[10px] font-bold uppercase">
                        {entry.action}
                      </span>
                      <span className="text-[11px] font-bold text-[#388e3c]">
                        {entry.entityType}
                      </span>
                      <span className="text-[11px] text-[#717a6d] truncate">
                        {entry.actorEmail}
                      </span>
                    </div>
                    <p className="text-xs font-medium text-[#171c18]">{entry.summary}</p>
                  </div>
                  <span className="text-[10px] text-[#717a6d] shrink-0 tabular-nums">
                    {entry.createdAt
                      ? new Date(entry.createdAt).toLocaleString([], {
                          month: 'short',
                          day: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit',
                        })
                      : ''}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </AdminShell>
  );
}

export default function AdminProfilePage() {
  return (
    <AdminGuard>
      <AdminProfileContent />
    </AdminGuard>
  );
}
