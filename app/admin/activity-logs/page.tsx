'use client';

import React, { useEffect, useState } from 'react';
import { Activity, ShieldCheck } from 'lucide-react';
import { AdminGuard } from '@/components/admin/AdminGuard';
import { AdminShell } from '@/components/admin/AdminShell';
import { subscribeActivityLogs } from '@/lib/cms-service';
import { ActivityLogEntry } from '@/lib/types';

function ActivityLogsContent() {
  const [logs, setLogs] = useState<ActivityLogEntry[]>([]);

  useEffect(() => {
    const unsub = subscribeActivityLogs(setLogs, 50);
    return () => unsub();
  }, []);

  return (
    <AdminShell
      title="Owner Activity Logs"
      subtitle="Immutable Firestore audit log of Website CMS updates by the authorized Owner."
    >
      <section className="bg-white rounded-2xl border border-[#e6ebe6] p-6 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#e6ebe6]">
          <div className="flex items-center gap-2">
            <Activity className="w-4 h-4 text-[#1b5e20]" />
            <h2 className="text-sm font-extrabold uppercase tracking-wider text-[#171c18]">
              Recent Administrative Events
            </h2>
          </div>
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#e8f5e9] text-[#1b5e20] text-[11px] font-bold">
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>{logs.length} Recorded Events</span>
          </span>
        </div>

        {logs.length === 0 ? (
          <div className="py-12 text-center bg-[#f5f7f5] rounded-xl border border-[#e6ebe6] text-xs text-[#4a554a]">
            No Firestore activity logs recorded yet.
          </div>
        ) : (
          <div className="space-y-2.5">
            {logs.map((entry) => (
              <div
                key={entry.id}
                className="p-3.5 rounded-xl bg-[#f5f7f5] border border-[#e6ebe6] flex flex-wrap items-start justify-between gap-3"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="px-2 py-0.5 rounded bg-[#e8f5e9] text-[#1b5e20] text-[10px] font-bold uppercase">
                      {entry.action}
                    </span>
                    <span className="text-[11px] font-bold text-[#388e3c]">
                      {entry.entityType}
                    </span>
                    <span className="text-[11px] text-[#717a6d] font-mono">
                      UID: {entry.actorUid}
                    </span>
                  </div>
                  <p className="text-xs font-medium text-[#171c18]">{entry.summary}</p>
                </div>
                <span className="text-[11px] text-[#717a6d] shrink-0 tabular-nums">
                  {entry.createdAt ? new Date(entry.createdAt).toLocaleString() : ''}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>
    </AdminShell>
  );
}

export default function AdminActivityLogsPage() {
  return (
    <AdminGuard>
      <ActivityLogsContent />
    </AdminGuard>
  );
}
