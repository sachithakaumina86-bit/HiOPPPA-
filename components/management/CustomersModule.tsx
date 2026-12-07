'use client';

import React, { useMemo, useState } from 'react';
import { CheckCircle2, Download, Plus, Search, Users, X } from 'lucide-react';
import { useCms } from '@/components/CmsContext';
import { useAdminAuth } from '@/lib/admin-auth';
import {
  exportToSafeCsv,
  ManagementActor,
  saveCustomerRecord,
} from '@/lib/management-service';
import { toSafeUserMessage } from '@/lib/security';
import { CustomerRecord, OrderRecord } from '@/lib/types';

export function CustomersModule({
  customers,
  orders,
}: {
  customers: CustomerRecord[];
  orders: OrderRecord[];
}) {
  const { user, role, hasPermission } = useAdminAuth();
  const { websiteSettings } = useCms();
  const currency = websiteSettings.currencySymbol || 'Rs.';

  const [searchQuery, setSearchQuery] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | undefined>(undefined);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [district, setDistrict] = useState('Colombo');
  const [city, setCity] = useState('Colombo');
  const [tier, setTier] = useState<CustomerRecord['loyaltyTier']>('standard');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const canCreate = hasPermission('customers', 'create');
  const canEdit = hasPermission('customers', 'edit');
  const canExport = hasPermission('customers', 'export');

  const actor: ManagementActor | null = user && role
    ? { uid: user.uid, email: user.email || 'staff', role }
    : null;

  // Merge stored CRM records with order-derived customer summaries cleanly
  const mergedCustomers = useMemo(() => {
    const map = new Map<string, CustomerRecord>();
    for (const c of customers) {
      map.set(c.id, c);
    }
    for (const o of orders) {
      const key = (o.customerPhone || '').replace(/\D/g, '') || o.customerId;
      if (!key) continue;
      if (!map.has(key)) {
        map.set(key, {
          id: key,
          name: o.customerName,
          email: o.customerEmail,
          phone: o.customerPhone,
          district: o.district,
          city: o.city,
          addressLine: o.addressLine,
          totalOrders: 1,
          totalSpentLkr: o.total,
          loyaltyTier: o.total >= 75000 ? 'vip' : 'standard',
          lastOrderAt: o.createdAt,
        });
      }
    }
    const q = searchQuery.trim().toLowerCase();
    return Array.from(map.values()).filter((c) => {
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        c.phone.toLowerCase().includes(q) ||
        c.district.toLowerCase().includes(q)
      );
    });
  }, [customers, orders, searchQuery]);

  const openModal = (cust?: CustomerRecord) => {
    setEditingId(cust?.id);
    setName(cust?.name || '');
    setPhone(cust?.phone || '');
    setEmail(cust?.email || '');
    setDistrict(cust?.district || 'Colombo');
    setCity(cust?.city || 'Colombo');
    setTier(cust?.loyaltyTier || 'standard');
    setNotes(cust?.notes || '');
    setError(null);
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actor || saving) return;
    setSaving(true);
    setError(null);
    try {
      await saveCustomerRecord(
        {
          id: editingId,
          name,
          phone,
          email,
          district,
          city,
          totalOrders: 0,
          totalSpentLkr: 0,
          loyaltyTier: tier,
          notes,
        },
        actor
      );
      setNotice(`Saved customer profile for "${name}".`);
      setModalOpen(false);
    } catch (err) {
      setError(toSafeUserMessage(err, 'Unable to save customer record.'));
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

      <div className="bg-white rounded-2xl border border-[#e6ebe6] p-5 shadow-xs flex flex-wrap items-center justify-between gap-4">
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-[#717a6d] absolute left-3 top-2.5" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search customers, phone, district..."
            className="h-9 pl-8 pr-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6] text-xs w-64"
          />
        </div>

        <div className="flex items-center gap-2.5">
          {canExport && (
            <button
              type="button"
              onClick={() =>
                exportToSafeCsv(
                  `hioppa-customers-${new Date().toISOString().slice(0, 10)}.csv`,
                  ['Name', 'Phone', 'Email', 'District', 'Orders', 'Spent (LKR)', 'Tier'],
                  mergedCustomers.map((c) => [
                    c.name,
                    c.phone,
                    c.email,
                    c.district,
                    c.totalOrders,
                    c.totalSpentLkr,
                    c.loyaltyTier,
                  ])
                )
              }
              className="h-9 px-3 rounded-lg border border-[#e6ebe6] bg-[#f5f7f5] hover:bg-[#e8f5e9] text-xs font-bold inline-flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5 text-[#388e3c]" />
              <span>Export CSV</span>
            </button>
          )}
          {canCreate && (
            <button
              type="button"
              onClick={() => openModal()}
              className="h-9 px-4 rounded-lg bg-[#1b5e20] hover:bg-[#388e3c] text-white text-xs font-bold inline-flex items-center gap-1.5"
            >
              <Plus className="w-4 h-4" />
              <span>Add Customer</span>
            </button>
          )}
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-[#e6ebe6] shadow-xs overflow-hidden">
        {mergedCustomers.length === 0 ? (
          <div className="py-14 text-center space-y-2">
            <Users className="w-8 h-8 text-[#81c784] mx-auto" />
            <p className="text-sm font-bold text-[#171c18]">No customer records yet</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#f5f7f5] border-b border-[#e6ebe6] text-[#4a554a] uppercase text-[10px]">
                <tr>
                  <th className="py-3 px-4 font-extrabold">Customer</th>
                  <th className="py-3 px-4 font-extrabold">Phone</th>
                  <th className="py-3 px-4 font-extrabold">District / City</th>
                  <th className="py-3 px-4 font-extrabold">Orders</th>
                  <th className="py-3 px-4 font-extrabold">Total Spent</th>
                  <th className="py-3 px-4 font-extrabold">Loyalty</th>
                  <th className="py-3 px-4 font-extrabold text-right">Edit</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#e6ebe6]">
                {mergedCustomers.map((c) => (
                  <tr key={c.id} className="hover:bg-[#f5f7f5]/60">
                    <td className="py-3 px-4">
                      <div className="font-bold text-[#171c18]">{c.name}</div>
                      <div className="text-[11px] text-[#717a6d]">{c.email}</div>
                    </td>
                    <td className="py-3 px-4 font-mono">{c.phone}</td>
                    <td className="py-3 px-4 text-[#4a554a]">
                      {c.city}, {c.district}
                    </td>
                    <td className="py-3 px-4 font-bold">{c.totalOrders}</td>
                    <td className="py-3 px-4 font-extrabold text-[#1b5e20] tabular-nums">
                      {currency} {c.totalSpentLkr.toLocaleString()}
                    </td>
                    <td className="py-3 px-4">
                      <span className="px-2 py-0.5 rounded bg-[#e8f5e9] text-[#1b5e20] text-[10px] font-extrabold uppercase">
                        {c.loyaltyTier}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right">
                      {canEdit && (
                        <button
                          type="button"
                          onClick={() => openModal(c)}
                          className="px-3 py-1 rounded-lg border border-[#e6ebe6] text-xs font-bold hover:border-[#1b5e20]"
                        >
                          Edit
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="fixed inset-0 bg-black/50" onClick={() => setModalOpen(false)} />
          <form
            onSubmit={handleSave}
            className="relative z-10 bg-white rounded-2xl border border-[#e6ebe6] shadow-2xl max-w-md w-full p-6 space-y-4"
          >
            <div className="flex items-center justify-between pb-2 border-b border-[#e6ebe6]">
              <h3 className="text-base font-extrabold text-[#171c18]">
                {editingId ? 'Edit Customer' : 'Add Customer'}
              </h3>
              <button type="button" onClick={() => setModalOpen(false)}>
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="sm:col-span-2">
                <label className="font-bold block mb-1">Full Name *</label>
                <input
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                />
              </div>
              <div>
                <label className="font-bold block mb-1">Phone *</label>
                <input
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                />
              </div>
              <div>
                <label className="font-bold block mb-1">Email</label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                />
              </div>
              <div>
                <label className="font-bold block mb-1">District</label>
                <input
                  value={district}
                  onChange={(e) => setDistrict(e.target.value)}
                  className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                />
              </div>
              <div>
                <label className="font-bold block mb-1">City</label>
                <input
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="font-bold block mb-1">Loyalty Tier</label>
                <select
                  value={tier}
                  onChange={(e) => setTier(e.target.value as CustomerRecord['loyaltyTier'])}
                  className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                >
                  <option value="standard">Standard</option>
                  <option value="silver">Silver Member</option>
                  <option value="vip">VIP Priority</option>
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="font-bold block mb-1">Notes</label>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="w-full p-2.5 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="px-4 py-2 rounded-lg border border-[#e6ebe6] text-xs font-bold"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-5 py-2 rounded-lg bg-[#1b5e20] hover:bg-[#388e3c] text-white text-xs font-bold uppercase tracking-wider"
              >
                {saving ? 'Saving...' : 'Save Customer'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
