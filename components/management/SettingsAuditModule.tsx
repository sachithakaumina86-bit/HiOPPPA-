'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  CheckCircle2,
  Download,
  Lock,
  Save,
  Search,
  Settings,
  ShieldCheck,
  X,
} from 'lucide-react';
import { useAdminAuth } from '@/lib/admin-auth';
import {
  DEFAULT_BUSINESS_SETTINGS,
  exportToSafeCsv,
  saveBusinessSettings,
  subscribeBusinessSettings,
} from '@/lib/management-service';
import { toSafeUserMessage } from '@/lib/security';
import { ActivityLogEntry, AuditLogRecord, BusinessSettings } from '@/lib/types';

export function BusinessSettingsView() {
  const { user, role, hasPermission } = useAdminAuth();
  const [form, setForm] = useState<BusinessSettings>(DEFAULT_BUSINESS_SETTINGS);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const canView = hasPermission('businessSettings', 'view');
  const canEdit = hasPermission('businessSettings', 'edit');

  useEffect(() => {
    const unsub = subscribeBusinessSettings(setForm, (msg) => setError(msg));
    return () => unsub();
  }, []);

  if (!user || !role || !canView) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving || !canEdit) return;
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      await saveBusinessSettings(form, {
        uid: user.uid,
        email: user.email || 'staff',
        role,
      });
      setNotice('Saved corporate HI OPPA Business Settings.');
    } catch (err) {
      setError(toSafeUserMessage(err, 'Unable to save business settings.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      {(notice || error) && (
        <div
          className={`p-3.5 rounded-xl border text-xs font-semibold flex items-center justify-between gap-3 ${
            error
              ? 'bg-[#ffdad6]/60 border-[#ba1a1a]/30 text-[#93000a]'
              : 'bg-[#e8f5e9] border-[#a5d6a7] text-[#1b5e20]'
          }`}
        >
          <span className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{error || notice}</span>
          </span>
          <button
            type="button"
            onClick={() => {
              setNotice(null);
              setError(null);
            }}
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      <div className="bg-white rounded-2xl border border-[#a5d6a7] p-5 shadow-xs flex items-center gap-3">
        <div className="w-10 h-10 rounded-xl bg-[#1b5e20] text-white flex items-center justify-center shrink-0">
          <Settings className="w-5 h-5" />
        </div>
        <div>
          <h2 className="text-sm font-extrabold uppercase tracking-wider text-[#1b5e20]">
            Corporate, Inventory, Order &amp; Dashboard Settings
          </h2>
          <p className="text-xs text-[#4a554a]">
            Configure Matara Headquarters details, warehouse alert thresholds, shipping defaults, notification triggers, and dashboard preferences.
          </p>
        </div>
      </div>

      {!canEdit && (
        <div className="p-3.5 rounded-xl bg-[#f5f7f5] border border-[#e6ebe6] text-xs font-semibold text-[#4a554a]">
          Read-only access granted. Contact the Owner to enable editing Business Settings.
        </div>
      )}

      <form
        onSubmit={handleSubmit}
        className="space-y-6"
      >
        <fieldset disabled={!canEdit} className="space-y-6 disabled:opacity-90">
        {/* 1. Corporate & Tax Details */}
        <section className="bg-white rounded-2xl border border-[#e6ebe6] p-6 shadow-xs space-y-4">
          <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#1b5e20] pb-2 border-b border-[#e6ebe6]">
            1. General Corporate &amp; Headquarters Details
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            <div>
              <label className="font-bold block mb-1">Registered Company Name</label>
              <input
                required
                value={form.companyName}
                onChange={(e) => setForm((p) => ({ ...p, companyName: e.target.value }))}
                className="w-full h-10 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
              />
            </div>
            <div>
              <label className="font-bold block mb-1">Business Registration No.</label>
              <input
                required
                value={form.registrationNumber}
                onChange={(e) => setForm((p) => ({ ...p, registrationNumber: e.target.value }))}
                className="w-full h-10 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
              />
            </div>
            <div>
              <label className="font-bold block mb-1">Matara Headquarters Address</label>
              <input
                required
                value={form.headquartersAddress}
                onChange={(e) => setForm((p) => ({ ...p, headquartersAddress: e.target.value }))}
                className="w-full h-10 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
              />
            </div>
            <div>
              <label className="font-bold block mb-1">Primary Warehouse &amp; Dispatch Hub</label>
              <input
                required
                value={form.warehouseAddress}
                onChange={(e) => setForm((p) => ({ ...p, warehouseAddress: e.target.value }))}
                className="w-full h-10 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
              />
            </div>
            <div>
              <label className="font-bold block mb-1">Tax / VAT ID (Optional)</label>
              <input
                value={form.taxId || ''}
                onChange={(e) => setForm((p) => ({ ...p, taxId: e.target.value }))}
                className="w-full h-10 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
              />
            </div>
            <div>
              <label className="font-bold block mb-1">Default Currency &amp; Fiscal Start Month</label>
              <div className="grid grid-cols-2 gap-2">
                <input
                  value={form.defaultCurrency}
                  onChange={(e) => setForm((p) => ({ ...p, defaultCurrency: e.target.value }))}
                  className="h-10 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                />
                <input
                  type="number"
                  min={1}
                  max={12}
                  value={form.fiscalYearStartMonth}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, fiscalYearStartMonth: Number(e.target.value) || 1 }))
                  }
                  className="h-10 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                />
              </div>
            </div>
          </div>
        </section>

        {/* 2. Inventory & Orders Settings */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <section className="bg-white rounded-2xl border border-[#e6ebe6] p-6 shadow-xs space-y-4">
            <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#1b5e20] pb-2 border-b border-[#e6ebe6]">
              2. Inventory &amp; Stock Control
            </h3>
            <div className="space-y-3 text-xs">
              <div>
                <label className="font-bold block mb-1">Default Low-Stock Alert Threshold</label>
                <input
                  type="number"
                  min={1}
                  max={5000}
                  value={form.lowStockThreshold}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, lowStockThreshold: Number(e.target.value) || 10 }))
                  }
                  className="w-full h-10 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                />
              </div>
              <label className="flex items-center gap-2 font-bold cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.enableLowStockAlerts !== false}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, enableLowStockAlerts: e.target.checked }))
                  }
                  className="accent-[#1b5e20] w-4 h-4"
                />
                <span>Trigger automatic low-stock &amp; out-of-stock notifications</span>
              </label>
              <label className="flex items-center gap-2 font-bold cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.autoDeductStockOnOrder}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, autoDeductStockOnOrder: e.target.checked }))
                  }
                  className="accent-[#1b5e20] w-4 h-4"
                />
                <span>Auto-deduct warehouse stock on manual &amp; WhatsApp desk orders</span>
              </label>
              <label className="flex items-center gap-2 font-bold cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.requireReturnApproval}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, requireReturnApproval: e.target.checked }))
                  }
                  className="accent-[#1b5e20] w-4 h-4"
                />
                <span>Require manager approval before return inventory restocking</span>
              </label>
            </div>
          </section>

          <section className="bg-white rounded-2xl border border-[#e6ebe6] p-6 shadow-xs space-y-4">
            <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#1b5e20] pb-2 border-b border-[#e6ebe6]">
              3. Order Fulfillment &amp; Shipping
            </h3>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="col-span-2 p-3.5 rounded-xl bg-[#f0f5ee] border border-[#a5d6a7]/70 space-y-1">
                <div className="text-xs font-extrabold text-[#1b5e20]">
                  Weight-Based Post-Order Delivery Assessment Active
                </div>
                <p className="text-[11px] text-[#4a554a] leading-relaxed">
                  Fixed Colombo and Outstation fees are disabled. Delivery charges are calculated from
                  product weight after orders are packed and weighed.
                </p>
              </div>
              <div className="col-span-2">
                <label className="font-bold block mb-1">Target Dispatch SLA (Hours)</label>
                <input
                  type="number"
                  min={1}
                  max={240}
                  value={form.defaultOrderDispatchSlaHours ?? 24}
                  onChange={(e) =>
                    setForm((p) => ({
                      ...p,
                      defaultOrderDispatchSlaHours: Number(e.target.value) || 24,
                    }))
                  }
                  className="w-full h-10 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                />
              </div>
              <label className="col-span-2 flex items-center gap-2 font-bold cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.autoConfirmManualOrders !== false}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, autoConfirmManualOrders: e.target.checked }))
                  }
                  className="accent-[#1b5e20] w-4 h-4"
                />
                <span>Auto-confirm manual &amp; WhatsApp desk orders upon entry</span>
              </label>
            </div>
          </section>
        </div>

        {/* 4 & 5. Notifications & Dashboard Preferences */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <section className="bg-white rounded-2xl border border-[#e6ebe6] p-6 shadow-xs space-y-4">
            <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#1b5e20] pb-2 border-b border-[#e6ebe6]">
              4. Operational Notification Preferences
            </h3>
            <div className="space-y-3 text-xs font-bold">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.notifyOnNewOrder !== false}
                  onChange={(e) => setForm((p) => ({ ...p, notifyOnNewOrder: e.target.checked }))}
                  className="accent-[#1b5e20] w-4 h-4"
                />
                <span>Alert on new orders requiring fulfillment</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.notifyOnLowStock !== false}
                  onChange={(e) => setForm((p) => ({ ...p, notifyOnLowStock: e.target.checked }))}
                  className="accent-[#1b5e20] w-4 h-4"
                />
                <span>Alert on low-stock &amp; out-of-stock items</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.notifyOnPendingPurchase !== false}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, notifyOnPendingPurchase: e.target.checked }))
                  }
                  className="accent-[#1b5e20] w-4 h-4"
                />
                <span>Alert on pending inbound Purchase Orders</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.notifyOnPendingPayment !== false}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, notifyOnPendingPayment: e.target.checked }))
                  }
                  className="accent-[#1b5e20] w-4 h-4"
                />
                <span>Alert on pending bank transfers &amp; unverified payments</span>
              </label>
            </div>
          </section>

          <section className="bg-white rounded-2xl border border-[#e6ebe6] p-6 shadow-xs space-y-4">
            <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#1b5e20] pb-2 border-b border-[#e6ebe6]">
              5. Executive Dashboard Preferences
            </h3>
            <div className="grid grid-cols-2 gap-4 text-xs">
              <div>
                <label className="font-bold block mb-1">Default Date Range Preset</label>
                <select
                  value={form.defaultDateRangePreset || 'last_30_days'}
                  onChange={(e) =>
                    setForm((p) => ({
                      ...p,
                      defaultDateRangePreset: e.target.value as BusinessSettings['defaultDateRangePreset'],
                    }))
                  }
                  className="w-full h-10 px-2.5 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                >
                  <option value="today">Today</option>
                  <option value="last_7_days">Last 7 Days</option>
                  <option value="last_30_days">Last 30 Days</option>
                  <option value="this_month">This Month</option>
                  <option value="all">All Time</option>
                </select>
              </div>
              <div>
                <label className="font-bold block mb-1">Default Trend Chart Granularity</label>
                <select
                  value={form.defaultChartGranularity || 'daily'}
                  onChange={(e) =>
                    setForm((p) => ({
                      ...p,
                      defaultChartGranularity: e.target.value as BusinessSettings['defaultChartGranularity'],
                    }))
                  }
                  className="w-full h-10 px-2.5 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                >
                  <option value="daily">Daily</option>
                  <option value="weekly">Weekly</option>
                  <option value="monthly">Monthly</option>
                </select>
              </div>
            </div>
          </section>
        </div>

        {/* 6. Invoice Creation & Numbering Defaults */}
        <section className="bg-white rounded-2xl border border-[#e6ebe6] p-6 shadow-xs space-y-4">
          <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#1b5e20] pb-2 border-b border-[#e6ebe6]">
            6. Invoice Numbering &amp; Tax Defaults
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
            <div>
              <label className="font-bold block mb-1">Invoice Number Prefix</label>
              <input
                value={form.invoicePrefix || 'HI-INV-'}
                onChange={(e) =>
                  setForm((p) => ({
                    ...p,
                    invoicePrefix: e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 16),
                  }))
                }
                placeholder="HI-INV-"
                className="w-full h-10 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6] font-mono font-bold"
              />
            </div>
            <div>
              <label className="font-bold block mb-1">Default Invoice Tax Rate (%)</label>
              <input
                type="number"
                min={0}
                max={100}
                step={0.01}
                value={form.defaultTaxRatePercent ?? 0}
                onChange={(e) =>
                  setForm((p) => ({
                    ...p,
                    defaultTaxRatePercent: Math.max(0, Math.min(100, Number(e.target.value) || 0)),
                  }))
                }
                className="w-full h-10 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6] tabular-nums"
              />
            </div>
            <div>
              <label className="font-bold block mb-1">Default Payment Terms</label>
              <input
                value={form.defaultPaymentTerms || 'Due on Receipt'}
                onChange={(e) => setForm((p) => ({ ...p, defaultPaymentTerms: e.target.value }))}
                placeholder="Due on Receipt / Net 7 Days"
                className="w-full h-10 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
              />
            </div>
            <div className="md:col-span-3 grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="font-bold block mb-1">Default Invoice Notes</label>
                <textarea
                  rows={2}
                  value={form.defaultInvoiceNotes || ''}
                  onChange={(e) => setForm((p) => ({ ...p, defaultInvoiceNotes: e.target.value }))}
                  className="w-full p-2.5 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                />
              </div>
              <div>
                <label className="font-bold block mb-1">Default Terms &amp; Conditions</label>
                <textarea
                  rows={2}
                  value={form.defaultInvoiceTerms || ''}
                  onChange={(e) => setForm((p) => ({ ...p, defaultInvoiceTerms: e.target.value }))}
                  className="w-full p-2.5 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                />
              </div>
            </div>
          </div>
        </section>

        </fieldset>
        {canEdit && (
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={saving}
              className="h-10 px-6 rounded-xl bg-[#1b5e20] hover:bg-[#388e3c] text-white text-xs font-bold uppercase tracking-wider inline-flex items-center gap-2 disabled:opacity-60"
            >
              <Save className="w-4 h-4" />
              <span>{saving ? 'Saving...' : 'Save Business Settings'}</span>
            </button>
          </div>
        )}
      </form>
    </div>
  );
}

export function AuditLogsView({
  auditLogs,
  activityLogs,
}: {
  auditLogs: AuditLogRecord[];
  activityLogs: ActivityLogEntry[];
}) {
  const { role, hasPermission } = useAdminAuth();
  const canView = hasPermission('auditLogs', 'view');
  const canExport = hasPermission('auditLogs', 'export');
  const [filterRole, setFilterRole] = useState<'all' | 'owner' | 'director'>('all');
  const [filterModule, setFilterModule] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const { combinedLogs, availableModules } = useMemo(() => {
    const merged = [
      ...auditLogs.map((a) => ({
        id: a.id,
        actorEmail: a.actorEmail,
        actorRole: a.actorRole,
        module: a.module,
        action: a.action,
        entityType: a.entityType,
        summary: a.summary,
        previousValues: a.previousValues,
        updatedValues: a.updatedValues,
        createdAt: a.createdAt || '',
      })),
      ...activityLogs.map((l) => ({
        id: `cms_${l.id}`,
        actorEmail: l.actorEmail,
        actorRole: 'owner' as const,
        module: 'cms',
        action: l.action,
        entityType: l.entityType,
        summary: l.summary,
        previousValues: undefined,
        updatedValues: undefined,
        createdAt: l.createdAt || '',
      })),
    ].sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));

    const modulesSet = new Set(merged.map((m) => m.module));
    const q = searchQuery.trim().toLowerCase();

    return {
      availableModules: Array.from(modulesSet).sort(),
      combinedLogs: merged.filter((entry) => {
        if (filterRole !== 'all' && entry.actorRole !== filterRole) return false;
        if (filterModule !== 'all' && entry.module !== filterModule) return false;
        if (!q) return true;
        return (
          entry.actorEmail.toLowerCase().includes(q) ||
          entry.module.toLowerCase().includes(q) ||
          entry.summary.toLowerCase().includes(q)
        );
      }),
    };
  }, [activityLogs, auditLogs, filterModule, filterRole, searchQuery]);

  if (!role || !canView) return null;

  return (
    <div className="space-y-6">
      <div className="bg-white rounded-2xl border border-[#a5d6a7] p-5 shadow-xs flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#1b5e20] text-white flex items-center justify-center shrink-0">
            <Lock className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-sm font-extrabold uppercase tracking-wider text-[#1b5e20]">
              Complete Cross-Workspace Audit Logs
            </h2>
            <p className="text-xs text-[#4a554a]">
              Append-only operational{role === 'owner' ? ' & CMS' : ''} activity stream across Owner and Director accounts with before/after value diffs.
            </p>
          </div>
        </div>

        {canExport && (
          <button
            type="button"
            onClick={() =>
              exportToSafeCsv(
                `hioppa-audit-logs-${new Date().toISOString().slice(0, 10)}.csv`,
                ['Timestamp', 'Actor Role', 'Actor Email', 'Module', 'Action', 'Summary', 'Previous Values', 'Updated Values'],
                combinedLogs.map((l) => [
                  l.createdAt,
                  l.actorRole,
                  l.actorEmail,
                  l.module,
                  l.action,
                  l.summary,
                  l.previousValues || '',
                  l.updatedValues || '',
                ])
              )
            }
            className="h-9 px-4 rounded-lg bg-[#1b5e20] hover:bg-[#388e3c] text-white text-xs font-bold inline-flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export Audit CSV</span>
          </button>
        )}
      </div>

      {/* Filters */}
      <div className="bg-white rounded-2xl border border-[#e6ebe6] p-4 shadow-xs flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {(['all', 'owner', 'director'] as const).map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => setFilterRole(r)}
              className={`px-3 py-1.5 rounded-lg text-[11px] font-bold uppercase tracking-wider ${
                filterRole === r
                  ? 'bg-[#1b5e20] text-white'
                  : 'bg-[#f5f7f5] text-[#4a554a] hover:bg-[#e8f5e9]'
              }`}
            >
              {r}
            </button>
          ))}
          <select
            value={filterModule}
            onChange={(e) => setFilterModule(e.target.value)}
            className="h-8 px-2.5 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6] text-xs font-semibold"
          >
            <option value="all">All Modules</option>
            {availableModules.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
        </div>
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-[#717a6d] absolute left-3 top-2.5" />
          <input
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search email, module, action..."
            className="h-9 pl-8 pr-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6] text-xs w-60"
          />
        </div>
      </div>

      {/* Log Stream */}
      <div className="bg-white rounded-2xl border border-[#e6ebe6] shadow-xs overflow-hidden">
        {combinedLogs.length === 0 ? (
          <div className="py-14 text-center space-y-2">
            <Activity className="w-8 h-8 text-[#81c784] mx-auto" />
            <p className="text-xs text-[#4a554a]">No audit log entries match this filter yet.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#f5f7f5] border-b border-[#e6ebe6] text-[#4a554a] uppercase text-[10px]">
                <tr>
                  <th className="py-3 px-4 font-extrabold">Actor</th>
                  <th className="py-3 px-4 font-extrabold">Module / Action</th>
                  <th className="py-3 px-4 font-extrabold">Summary &amp; Value Changes</th>
                  <th className="py-3 px-4 font-extrabold">Timestamp</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#e6ebe6]">
                {combinedLogs.slice(0, 150).map((entry) => (
                  <tr key={entry.id} className="hover:bg-[#f5f7f5]/60">
                    <td className="py-3 px-4">
                      <span
                        className={`inline-block px-2 py-0.5 rounded text-[10px] font-extrabold uppercase mr-2 ${
                          entry.actorRole === 'owner'
                            ? 'bg-[#1b5e20] text-white'
                            : 'bg-[#e8f5e9] text-[#1b5e20]'
                        }`}
                      >
                        {entry.actorRole}
                      </span>
                      <span className="font-semibold text-[#171c18]">{entry.actorEmail}</span>
                    </td>
                    <td className="py-3 px-4 font-mono text-[#1b5e20]">
                      {entry.module} &bull; {entry.action}
                    </td>
                    <td className="py-3 px-4">
                      <div className="text-[#171c18]">{entry.summary}</div>
                      {(entry.previousValues || entry.updatedValues) && (
                        <div className="mt-1 flex flex-wrap items-center gap-2 text-[10px] font-mono">
                          {entry.previousValues && (
                            <span className="px-1.5 py-0.5 rounded bg-[#f5f7f5] text-[#4a554a] border border-[#e6ebe6]">
                              Prev: {entry.previousValues}
                            </span>
                          )}
                          {entry.updatedValues && (
                            <span className="px-1.5 py-0.5 rounded bg-[#e8f5e9] text-[#1b5e20] border border-[#a5d6a7]">
                              Next: {entry.updatedValues}
                            </span>
                          )}
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-4 text-[11px] text-[#717a6d] whitespace-nowrap">
                      {entry.createdAt ? new Date(entry.createdAt).toLocaleString() : ''}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Security Architecture Reference */}
      <div className="bg-white rounded-2xl border border-[#e6ebe6] p-5 shadow-xs flex items-start gap-3">
        <ShieldCheck className="w-5 h-5 text-[#1b5e20] shrink-0 mt-0.5" />
        <div className="text-xs text-[#4a554a] leading-relaxed space-y-1">
          <div className="font-extrabold text-[#171c18]">
            Immutable Audit Enforcement
          </div>
          <p>
            Firestore Security Rules allow authenticated Owner and active Director accounts to append
            signed audit events matching their own UID and role, while forbidding all edits or deletions
            and restricting full read access to the Owner and authorized accounts.
          </p>
        </div>
      </div>
    </div>
  );
}
