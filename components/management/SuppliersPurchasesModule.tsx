'use client';

import React, { useMemo, useState } from 'react';
import {
  Archive,
  Building2,
  CheckCircle2,
  PackageCheck,
  Pencil,
  Plus,
  Trash2,
  Truck,
  X,
} from 'lucide-react';
import { useCms } from '@/components/CmsContext';
import { useAdminAuth } from '@/lib/admin-auth';
import { archiveRecordApi } from '@/lib/data-protection-service';
import {
  ManagementActor,
  receivePurchaseOrder,
  savePurchaseOrder,
  saveSupplier,
} from '@/lib/management-service';
import { toSafeUserMessage } from '@/lib/security';
import { InventoryItem, PurchaseOrder, PurchaseOrderItem, SupplierRecord } from '@/lib/types';

function createPurchaseOrderNumber(): string {
  return `PO-${new Date().toISOString().slice(2, 10).replace(/-/g, '')}-${Math.random().toString(36).slice(2, 5).toUpperCase()}`;
}

export function SuppliersPurchasesModule({
  initialTab = 'suppliers',
  suppliers,
  purchaseOrders,
  inventory = [],
}: {
  initialTab?: 'suppliers' | 'purchaseOrders';
  suppliers: SupplierRecord[];
  purchaseOrders: PurchaseOrder[];
  inventory?: InventoryItem[];
}) {
  const { user, role, hasPermission } = useAdminAuth();
  const { products, websiteSettings } = useCms();
  const currency = websiteSettings.currencySymbol || 'Rs.';

  const [tab, setTab] = useState<'suppliers' | 'purchaseOrders'>(initialTab);
  const [supplierFilterId, setSupplierFilterId] = useState<string>('all');
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Supplier modal state
  const [supModalOpen, setSupModalOpen] = useState(false);
  const [supId, setSupId] = useState<string | undefined>(undefined);
  const [companyName, setCompanyName] = useState('');
  const [contactPerson, setContactPerson] = useState('');
  const [supEmail, setSupEmail] = useState('');
  const [supPhone, setSupPhone] = useState('');
  const [supCountry, setSupCountry] = useState('South Korea');
  const [supSpecialty, setSupSpecialty] = useState('K-Beauty & Derma');
  const [leadTimeDays, setLeadTimeDays] = useState(14);
  const [paymentTerms, setPaymentTerms] = useState('TT Wire / Net 15');
  const [supStatus, setSupStatus] = useState<'active' | 'paused'>('active');
  const [savingSup, setSavingSup] = useState(false);

  // PO modal state
  const [poModalOpen, setPoModalOpen] = useState(false);
  const [editingPo, setEditingPo] = useState<PurchaseOrder | null>(null);
  const [poSupplierId, setPoSupplierId] = useState('');
  const [poStatus, setPoStatus] = useState<PurchaseOrder['status']>('ordered');
  const [poFreight, setPoFreight] = useState<PurchaseOrder['freightMethod']>('air_freight');
  const [poExpectedDate, setPoExpectedDate] = useState('');
  const [poActualDate, setPoActualDate] = useState('');
  const [poShippingCost, setPoShippingCost] = useState(0);
  const [poItems, setPoItems] = useState<PurchaseOrderItem[]>([]);
  const [savingPo, setSavingPo] = useState(false);
  const [receivingPoId, setReceivingPoId] = useState<string | null>(null);
  const [confirmPoAction, setConfirmPoAction] = useState<{
    type: 'receive' | 'cancel';
    po: PurchaseOrder;
    actualArrivalDate: string;
  } | null>(null);
  const [archiveSupplierTarget, setArchiveSupplierTarget] = useState<SupplierRecord | null>(null);
  const [archiveReason, setArchiveReason] = useState('Outdated contact or partner record');
  const [archivingSupplier, setArchivingSupplier] = useState(false);

  const actor: ManagementActor | null = user && role
    ? { uid: user.uid, email: user.email || 'staff', role }
    : null;

  const isOwner = role === 'owner';
  const canCreateSup = hasPermission('suppliers', 'create');
  const canEditSup = hasPermission('suppliers', 'edit');
  const canArchiveSup =
    isOwner ||
    (hasPermission('dataProtection', 'view') &&
      (hasPermission('suppliers', 'edit') || hasPermission('suppliers', 'delete')));
  const canCreatePo = hasPermission('purchaseOrders', 'create');
  const canEditPo = hasPermission('purchaseOrders', 'edit');
  const canApprovePo = hasPermission('purchaseOrders', 'approve');

  const activeSuppliers = useMemo(
    () => suppliers.filter((s) => s.archived !== true),
    [suppliers]
  );

  const unitCostByProductId = useMemo(() => {
    const map = new Map<string, number>();
    for (const inv of inventory) {
      if (inv.productId && inv.unitCostLkr > 0) {
        map.set(inv.productId, inv.unitCostLkr);
      }
    }
    return map;
  }, [inventory]);

  const supplierMetrics = useMemo(() => {
    const stats = new Map<string, { totalPos: number; openPos: number; totalSpend: number }>();
    for (const po of purchaseOrders) {
      if (po.status === 'cancelled') continue;
      const cur = stats.get(po.supplierId) || { totalPos: 0, openPos: 0, totalSpend: 0 };
      cur.totalPos += 1;
      if (po.status === 'draft' || po.status === 'ordered' || po.status === 'partially_received') {
        cur.openPos += 1;
      }
      cur.totalSpend += po.totalLkr || 0;
      stats.set(po.supplierId, cur);
    }
    return stats;
  }, [purchaseOrders]);

  const visiblePurchaseOrders = useMemo(() => {
    if (supplierFilterId === 'all') return purchaseOrders;
    return purchaseOrders.filter((po) => po.supplierId === supplierFilterId);
  }, [purchaseOrders, supplierFilterId]);

  const openNewSupplier = () => {
    setSupId(undefined);
    setCompanyName('');
    setContactPerson('');
    setSupEmail('');
    setSupPhone('');
    setSupCountry('South Korea');
    setSupSpecialty('K-Beauty & Derma');
    setLeadTimeDays(14);
    setPaymentTerms('TT Wire / Net 15');
    setSupStatus('active');
    setSupModalOpen(true);
  };

  const openEditSupplier = (s: SupplierRecord) => {
    setSupId(s.id);
    setCompanyName(s.companyName);
    setContactPerson(s.contactPerson);
    setSupEmail(s.email);
    setSupPhone(s.phone);
    setSupCountry(s.country);
    setSupSpecialty(s.categorySpecialty);
    setLeadTimeDays(s.leadTimeDays);
    setPaymentTerms(s.paymentTerms);
    setSupStatus(s.status);
    setSupModalOpen(true);
  };

  const handleSaveSupplier = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actor || savingSup) return;
    setSavingSup(true);
    setError(null);
    try {
      await saveSupplier(
        {
          id: supId,
          companyName,
          contactPerson,
          email: supEmail,
          phone: supPhone,
          country: supCountry,
          categorySpecialty: supSpecialty,
          leadTimeDays,
          paymentTerms,
          status: supStatus,
        },
        actor
      );
      setNotice(`Saved supplier "${companyName}".`);
      setSupModalOpen(false);
    } catch (err) {
      setError(toSafeUserMessage(err, 'Unable to save supplier.'));
    } finally {
      setSavingSup(false);
    }
  };

  const openNewPo = () => {
    const firstSup = activeSuppliers[0];
    const firstProd = products[0];
    const initialCost = isOwner && firstProd ? unitCostByProductId.get(firstProd.id) ?? 0 : 0;
    setEditingPo(null);
    setPoSupplierId(firstSup?.id || 'direct-seoul');
    setPoStatus('ordered');
    setPoFreight('air_freight');
    setPoExpectedDate(new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10));
    setPoActualDate('');
    setPoShippingCost(0);
    setPoItems(
      firstProd
        ? [
            {
              productId: firstProd.id,
              productName: firstProd.name,
              sku: firstProd.sku,
              quantityOrdered: 25,
              quantityReceived: 0,
              unitCostLkr: initialCost,
              lineTotalLkr: 25 * initialCost,
            },
          ]
        : []
    );
    setPoModalOpen(true);
  };

  const openEditPo = (po: PurchaseOrder) => {
    setEditingPo(po);
    setPoSupplierId(po.supplierId);
    setPoStatus(po.status);
    setPoFreight(po.freightMethod);
    setPoExpectedDate(po.expectedArrivalDate || '');
    setPoActualDate(po.actualArrivalDate || '');
    setPoShippingCost(po.shippingCostLkr || 0);
    setPoItems(po.items.map((it) => ({ ...it })));
    setPoModalOpen(true);
  };

  const handleSavePo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actor || savingPo) return;
    setSavingPo(true);
    setError(null);
    try {
      const sup = suppliers.find((s) => s.id === poSupplierId);
      const poNumber = editingPo?.poNumber || createPurchaseOrderNumber();
      const effectiveShippingCost = isOwner ? poShippingCost : editingPo?.shippingCostLkr || 0;
      const subtotalLkr = poItems.reduce((s, i) => s + i.quantityOrdered * i.unitCostLkr, 0);
      await savePurchaseOrder(
        {
          id: editingPo?.id || poNumber.toLowerCase(),
          poNumber,
          supplierId: sup?.id || poSupplierId,
          supplierName: sup?.companyName || editingPo?.supplierName || 'Seoul Authorized Trade Partner',
          status: editingPo ? poStatus : 'ordered',
          expectedArrivalDate: poExpectedDate,
          actualArrivalDate: poActualDate,
          freightMethod: poFreight,
          subtotalLkr,
          shippingCostLkr: effectiveShippingCost,
          totalLkr: subtotalLkr + effectiveShippingCost,
          items: poItems,
        },
        actor
      );
      setNotice(`${editingPo ? 'Updated' : 'Created'} Purchase Order ${poNumber}.`);
      setPoModalOpen(false);
    } catch (err) {
      setError(toSafeUserMessage(err, 'Unable to save Purchase Order.'));
    } finally {
      setSavingPo(false);
    }
  };

  const handleReceivePo = async (po: PurchaseOrder, actualDate?: string) => {
    if (!actor || !canApprovePo || receivingPoId) return;
    setReceivingPoId(po.id);
    setError(null);
    try {
      await receivePurchaseOrder(po, actor, actualDate);
      setNotice(`Received ${po.poNumber} and added inbound quantities to warehouse stock.`);
      setConfirmPoAction(null);
    } catch (err) {
      setError(toSafeUserMessage(err, 'Unable to receive Purchase Order.'));
    } finally {
      setReceivingPoId(null);
    }
  };

  const handleCancelPo = async (po: PurchaseOrder) => {
    if (!actor || !canEditPo || po.status === 'received') return;
    setError(null);
    try {
      await savePurchaseOrder({ ...po, status: 'cancelled' }, actor);
      setNotice(`Cancelled Purchase Order ${po.poNumber}.`);
      setConfirmPoAction(null);
    } catch (err) {
      setError(toSafeUserMessage(err, 'Unable to cancel Purchase Order.'));
    }
  };

  const handleArchiveSupplier = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!archiveSupplierTarget || archivingSupplier) return;
    setArchivingSupplier(true);
    setError(null);
    try {
      await archiveRecordApi('suppliers', archiveSupplierTarget.id, archiveReason.trim() || 'Archived from Suppliers Directory');
      setNotice(
        `Archived supplier "${archiveSupplierTarget.companyName}". Restore or manage permanent deletion in Data Protection Center.`
      );
      setArchiveSupplierTarget(null);
    } catch (err) {
      setError(toSafeUserMessage(err, 'Unable to archive supplier.'));
    } finally {
      setArchivingSupplier(false);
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
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setTab('suppliers')}
            className={`px-4 py-2 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 ${
              tab === 'suppliers'
                ? 'bg-[#1b5e20] text-white'
                : 'bg-[#f5f7f5] text-[#4a554a] hover:bg-[#e8f5e9]'
            }`}
          >
            <Building2 className="w-3.5 h-3.5" />
            <span>Suppliers ({activeSuppliers.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('purchaseOrders')}
            className={`px-4 py-2 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 ${
              tab === 'purchaseOrders'
                ? 'bg-[#1b5e20] text-white'
                : 'bg-[#f5f7f5] text-[#4a554a] hover:bg-[#e8f5e9]'
            }`}
          >
            <Truck className="w-3.5 h-3.5" />
            <span>Purchase Orders ({purchaseOrders.length})</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {tab === 'purchaseOrders' && activeSuppliers.length > 0 && (
            <select
              value={supplierFilterId}
              onChange={(e) => setSupplierFilterId(e.target.value)}
              className="h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6] text-xs font-semibold"
            >
              <option value="all">All Suppliers</option>
              {activeSuppliers.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.companyName}
                </option>
              ))}
            </select>
          )}

          {tab === 'suppliers' && canCreateSup && (
            <button
              type="button"
              onClick={openNewSupplier}
              className="h-9 px-4 rounded-lg bg-[#1b5e20] hover:bg-[#388e3c] text-white text-xs font-bold inline-flex items-center gap-1.5"
            >
              <Plus className="w-4 h-4" />
              <span>Add Supplier</span>
            </button>
          )}

          {tab === 'purchaseOrders' && canCreatePo && (
            <button
              type="button"
              onClick={openNewPo}
              className="h-9 px-4 rounded-lg bg-[#1b5e20] hover:bg-[#388e3c] text-white text-xs font-bold inline-flex items-center gap-1.5"
            >
              <Plus className="w-4 h-4" />
              <span>Create Purchase Order</span>
            </button>
          )}
        </div>
      </div>

      {tab === 'suppliers' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {activeSuppliers.length === 0 ? (
            <div className="md:col-span-2 lg:col-span-3 bg-white rounded-2xl border border-[#e6ebe6] py-14 text-center text-xs text-[#4a554a]">
              No active Korean or local suppliers added yet.
            </div>
          ) : (
            activeSuppliers.map((s) => {
              const stat = supplierMetrics.get(s.id) || { totalPos: 0, openPos: 0, totalSpend: 0 };
              return (
                <div
                  key={s.id}
                  className="bg-white rounded-2xl border border-[#e6ebe6] p-5 shadow-xs space-y-3 flex flex-col justify-between"
                >
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="px-2 py-0.5 rounded bg-[#e8f5e9] text-[#1b5e20] text-[10px] font-extrabold uppercase">
                        {s.country} &bull; {s.status}
                      </span>
                      <span className="text-[11px] text-[#717a6d] font-semibold">
                        Lead: {s.leadTimeDays}d
                      </span>
                    </div>
                    <h3 className="text-sm font-extrabold text-[#171c18]">{s.companyName}</h3>
                    <p className="text-xs text-[#388e3c] font-semibold">{s.categorySpecialty}</p>
                    <div className="text-xs text-[#4a554a] pt-1 space-y-0.5">
                      <div>Contact: {s.contactPerson || 'Export Desk'}</div>
                      <div>{s.phone}</div>
                      <div>{s.email}</div>
                      <div className="text-[11px] text-[#717a6d]">Terms: {s.paymentTerms}</div>
                    </div>
                    <div className="mt-2 pt-2 border-t border-[#e6ebe6] flex items-center justify-between text-[11px]">
                      <span className="text-[#4a554a]">
                        <strong>{stat.totalPos}</strong> PO(s) ({stat.openPos} open)
                      </span>
                      {isOwner && (
                        <span className="font-extrabold text-[#1b5e20] tabular-nums">
                          {currency} {stat.totalSpend.toLocaleString()}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-3 border-t border-[#e6ebe6]">
                    <button
                      type="button"
                      onClick={() => {
                        setSupplierFilterId(s.id);
                        setTab('purchaseOrders');
                      }}
                      className="text-[11px] font-bold text-[#1b5e20] hover:underline"
                    >
                      View PO History &rarr;
                    </button>
                    <div className="flex items-center gap-2">
                      {canEditSup && (
                        <button
                          type="button"
                          onClick={() => openEditSupplier(s)}
                          className="px-3 py-1.5 rounded-lg border border-[#e6ebe6] text-xs font-bold hover:border-[#1b5e20]"
                        >
                          Edit
                        </button>
                      )}
                      {canArchiveSup && actor && (
                        <button
                          type="button"
                          title="Archive supplier (permanent deletion is Owner-only in Data Protection Center)"
                          onClick={() => {
                            setArchiveReason('Outdated contact or partner record');
                            setArchiveSupplierTarget(s);
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#e6ebe6] text-[#4a554a] hover:border-[#388e3c] hover:text-[#1b5e20] text-[11px] font-bold"
                        >
                          <Archive className="w-3.5 h-3.5" />
                          <span>Archive</span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      ) : (
        <div className="bg-white rounded-2xl border border-[#e6ebe6] shadow-xs overflow-hidden">
          {visiblePurchaseOrders.length === 0 ? (
            <div className="py-14 text-center text-xs text-[#4a554a]">
              No inbound purchase orders match this view.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#f5f7f5] border-b border-[#e6ebe6] text-[#4a554a] uppercase text-[10px]">
                  <tr>
                    <th className="py-3 px-4 font-extrabold">PO Number</th>
                    <th className="py-3 px-4 font-extrabold">Supplier</th>
                    <th className="py-3 px-4 font-extrabold">Freight &amp; Dates</th>
                    <th className="py-3 px-4 font-extrabold">SKUs</th>
                    <th className="py-3 px-4 font-extrabold">{isOwner ? 'Total Landed' : 'Total Units'}</th>
                    <th className="py-3 px-4 font-extrabold">Status</th>
                    <th className="py-3 px-4 font-extrabold text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#e6ebe6]">
                  {visiblePurchaseOrders.map((po) => {
                    const totalUnits = po.items.reduce((sum, item) => sum + (item.quantityOrdered || 0), 0);
                    return (
                      <tr key={po.id} className="hover:bg-[#f5f7f5]/60">
                        <td className="py-3 px-4 font-mono font-bold text-[#1b5e20]">{po.poNumber}</td>
                        <td className="py-3 px-4 font-semibold">{po.supplierName}</td>
                        <td className="py-3 px-4 text-[11px] text-[#4a554a]">
                          <div className="uppercase">{po.freightMethod.replace('_', ' ')}</div>
                          {po.expectedArrivalDate && (
                            <div className="text-[10px] text-[#717a6d]">ETA: {po.expectedArrivalDate}</div>
                          )}
                          {po.actualArrivalDate && (
                            <div className="text-[10px] font-bold text-[#1b5e20]">
                              Arrived: {po.actualArrivalDate}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-4">{po.items.length} line(s)</td>
                        <td className="py-3 px-4 font-extrabold tabular-nums">
                          {isOwner ? `${currency} ${po.totalLkr.toLocaleString()}` : `${totalUnits} units`}
                        </td>
                        <td className="py-3 px-4">
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                              po.status === 'cancelled'
                                ? 'bg-[#ffdad6]/70 text-[#93000a]'
                                : po.status === 'received'
                                ? 'bg-[#1b5e20] text-white'
                                : 'bg-[#e8f5e9] text-[#1b5e20]'
                            }`}
                          >
                            {po.status.replace('_', ' ')}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right space-x-1.5 whitespace-nowrap">
                          {canEditPo && (po.status === 'draft' || po.status === 'ordered') && (
                            <button
                              type="button"
                              onClick={() => openEditPo(po)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#e6ebe6] bg-white hover:border-[#1b5e20] text-[11px] font-bold"
                            >
                              <Pencil className="w-3 h-3" />
                              <span>Edit</span>
                            </button>
                          )}
                          {canEditPo && (po.status === 'draft' || po.status === 'ordered') && (
                            <button
                              type="button"
                              onClick={() =>
                                setConfirmPoAction({
                                  type: 'cancel',
                                  po,
                                  actualArrivalDate: po.actualArrivalDate || '',
                                })
                              }
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#e6ebe6] text-[#ba1a1a] hover:bg-[#ffdad6]/40 text-[11px] font-bold"
                            >
                              Cancel
                            </button>
                          )}
                          {canApprovePo && (po.status === 'ordered' || po.status === 'partially_received') && (
                            <button
                              type="button"
                              disabled={receivingPoId === po.id}
                              onClick={() =>
                                setConfirmPoAction({
                                  type: 'receive',
                                  po,
                                  actualArrivalDate:
                                    po.actualArrivalDate || new Date().toISOString().slice(0, 10),
                                })
                              }
                              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#1b5e20] hover:bg-[#388e3c] text-white text-[11px] font-bold disabled:opacity-60"
                            >
                              <PackageCheck className="w-3.5 h-3.5" />
                              <span>{receivingPoId === po.id ? 'Receiving...' : 'Receive Stock'}</span>
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Supplier Modal */}
      {supModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="fixed inset-0 bg-black/50" onClick={() => setSupModalOpen(false)} />
          <form
            onSubmit={handleSaveSupplier}
            className="relative z-10 bg-white rounded-2xl border border-[#e6ebe6] shadow-2xl max-w-lg w-full p-6 space-y-4"
          >
            <div className="flex items-center justify-between pb-2 border-b border-[#e6ebe6]">
              <h3 className="text-base font-extrabold text-[#171c18]">
                {supId ? 'Edit Supplier' : 'Add Korean / Local Supplier'}
              </h3>
              <button type="button" onClick={() => setSupModalOpen(false)}>
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="sm:col-span-2">
                <label className="font-bold block mb-1">Company Name *</label>
                <input
                  required
                  value={companyName}
                  onChange={(e) => setCompanyName(e.target.value)}
                  className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                />
              </div>
              <div>
                <label className="font-bold block mb-1">Contact Person</label>
                <input
                  value={contactPerson}
                  onChange={(e) => setContactPerson(e.target.value)}
                  className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                />
              </div>
              <div>
                <label className="font-bold block mb-1">Phone</label>
                <input
                  value={supPhone}
                  onChange={(e) => setSupPhone(e.target.value)}
                  className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                />
              </div>
              <div>
                <label className="font-bold block mb-1">Email</label>
                <input
                  type="email"
                  value={supEmail}
                  onChange={(e) => setSupEmail(e.target.value)}
                  className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                />
              </div>
              <div>
                <label className="font-bold block mb-1">Country</label>
                <input
                  value={supCountry}
                  onChange={(e) => setSupCountry(e.target.value)}
                  className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                />
              </div>
              <div>
                <label className="font-bold block mb-1">Category Specialty</label>
                <input
                  value={supSpecialty}
                  onChange={(e) => setSupSpecialty(e.target.value)}
                  className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                />
              </div>
              <div>
                <label className="font-bold block mb-1">Lead Time (Days)</label>
                <input
                  type="number"
                  min={1}
                  value={leadTimeDays}
                  onChange={(e) => setLeadTimeDays(Number(e.target.value) || 7)}
                  className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                />
              </div>
              <div>
                <label className="font-bold block mb-1">Payment Terms</label>
                <input
                  value={paymentTerms}
                  onChange={(e) => setPaymentTerms(e.target.value)}
                  className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                />
              </div>
              <div>
                <label className="font-bold block mb-1">Status</label>
                <select
                  value={supStatus}
                  onChange={(e) => setSupStatus(e.target.value as 'active' | 'paused')}
                  className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                >
                  <option value="active">Active</option>
                  <option value="paused">Paused</option>
                </select>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setSupModalOpen(false)}
                className="px-4 py-2 rounded-lg border border-[#e6ebe6] text-xs font-bold"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingSup}
                className="px-5 py-2 rounded-lg bg-[#1b5e20] hover:bg-[#388e3c] text-white text-xs font-bold uppercase tracking-wider"
              >
                {savingSup ? 'Saving...' : 'Save Supplier'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* PO Modal */}
      {poModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="fixed inset-0 bg-black/50" onClick={() => setPoModalOpen(false)} />
          <form
            onSubmit={handleSavePo}
            className="relative z-10 bg-white rounded-2xl border border-[#e6ebe6] shadow-2xl max-w-xl w-full p-6 space-y-4 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between pb-2 border-b border-[#e6ebe6]">
              <h3 className="text-base font-extrabold text-[#171c18]">
                {editingPo ? `Edit ${editingPo.poNumber}` : 'Create Inbound Purchase Order'}
              </h3>
              <button type="button" onClick={() => setPoModalOpen(false)}>
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <label className="font-bold block mb-1">Supplier</label>
                <select
                  value={poSupplierId}
                  onChange={(e) => setPoSupplierId(e.target.value)}
                  className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                >
                  {activeSuppliers.length === 0 && (
                    <option value="direct-seoul">Seoul Authorized Trade Partner</option>
                  )}
                  {activeSuppliers.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.companyName}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="font-bold block mb-1">Freight Method</label>
                <select
                  value={poFreight}
                  onChange={(e) =>
                    setPoFreight(e.target.value as PurchaseOrder['freightMethod'])
                  }
                  className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                >
                  <option value="air_freight">Incheon Air Freight</option>
                  <option value="sea_freight">Sea Cargo</option>
                  <option value="local">Local Transfer</option>
                </select>
              </div>
              <div>
                <label className="font-bold block mb-1">Expected Arrival</label>
                <input
                  type="date"
                  value={poExpectedDate}
                  onChange={(e) => setPoExpectedDate(e.target.value)}
                  className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                />
              </div>
              <div>
                <label className="font-bold block mb-1">Actual Arrival Date</label>
                <input
                  type="date"
                  value={poActualDate}
                  onChange={(e) => setPoActualDate(e.target.value)}
                  className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                />
              </div>
              {isOwner && (
                <div>
                  <label className="font-bold block mb-1">Freight &amp; Customs Cost (LKR)</label>
                  <input
                    type="number"
                    min={0}
                    value={poShippingCost}
                    onChange={(e) => setPoShippingCost(Number(e.target.value) || 0)}
                    className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                  />
                </div>
              )}
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-extrabold uppercase text-[#171c18]">
                  {isOwner ? 'Line Items (Enter Actual Unit Cost)' : 'Inbound Line Items & Quantities'}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    const first = products[0];
                    if (!first) return;
                    const knownCost = isOwner ? unitCostByProductId.get(first.id) ?? 0 : 0;
                    setPoItems((prev) => [
                      ...prev,
                      {
                        productId: first.id,
                        productName: first.name,
                        sku: first.sku,
                        quantityOrdered: 10,
                        quantityReceived: 0,
                        unitCostLkr: knownCost,
                        lineTotalLkr: 10 * knownCost,
                      },
                    ]);
                  }}
                  className="font-bold text-[#1b5e20] hover:underline"
                >
                  + Add Product
                </button>
              </div>

              {poItems.map((it, idx) => (
                <div key={idx} className="grid grid-cols-12 gap-2 items-center text-xs">
                  <select
                    value={it.productId}
                    onChange={(e) => {
                      const prod = products.find((p) => p.id === e.target.value);
                      if (!prod) return;
                      const knownCost = isOwner ? unitCostByProductId.get(prod.id) ?? 0 : 0;
                      setPoItems((prev) =>
                        prev.map((row, i) =>
                          i === idx
                            ? {
                                ...row,
                                productId: prod.id,
                                productName: prod.name,
                                sku: prod.sku,
                                unitCostLkr: knownCost,
                              }
                            : row
                        )
                      );
                    }}
                    className={`${isOwner ? 'col-span-6' : 'col-span-9'} h-9 px-2 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]`}
                  >
                    {products.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                  <input
                    type="number"
                    min={1}
                    value={it.quantityOrdered}
                    onChange={(e) =>
                      setPoItems((prev) =>
                        prev.map((row, i) =>
                          i === idx
                            ? { ...row, quantityOrdered: Math.max(1, Number(e.target.value) || 1) }
                            : row
                        )
                      )
                    }
                    placeholder="Qty"
                    className="col-span-2 h-9 px-2 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                  />
                  {isOwner && (
                    <input
                      type="number"
                      min={0}
                      value={it.unitCostLkr}
                      onChange={(e) =>
                        setPoItems((prev) =>
                          prev.map((row, i) =>
                            i === idx
                              ? { ...row, unitCostLkr: Math.max(0, Number(e.target.value) || 0) }
                              : row
                          )
                        )
                      }
                      placeholder="Unit Cost"
                      className="col-span-3 h-9 px-2 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                    />
                  )}
                  <button
                    type="button"
                    onClick={() => setPoItems((prev) => prev.filter((_, i) => i !== idx))}
                    className="col-span-1 text-[#ba1a1a] flex justify-center"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setPoModalOpen(false)}
                className="px-4 py-2 rounded-lg border border-[#e6ebe6] text-xs font-bold"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingPo || poItems.length === 0}
                className="px-5 py-2 rounded-lg bg-[#1b5e20] hover:bg-[#388e3c] text-white text-xs font-bold uppercase tracking-wider"
              >
                {savingPo ? 'Saving...' : 'Save Purchase Order'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Confirm PO Receive / Cancel Modal */}
      {confirmPoAction && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
          <div className="fixed inset-0 bg-black/50" onClick={() => setConfirmPoAction(null)} />
          <div className="relative z-10 bg-white rounded-2xl border border-[#e6ebe6] shadow-2xl max-w-md w-full p-6 space-y-4">
            <h3 className="text-base font-extrabold text-[#171c18]">
              {confirmPoAction.type === 'receive'
                ? `Receive Inbound Stock (${confirmPoAction.po.poNumber})`
                : `Cancel Purchase Order (${confirmPoAction.po.poNumber})`}
            </h3>
            {confirmPoAction.type === 'receive' ? (
              <div className="space-y-3 text-xs">
                <p className="text-[#4a554a]">
                  Confirm inbound receipt from <strong>{confirmPoAction.po.supplierName}</strong>. This marks the PO as received and adds{' '}
                  <strong>
                    {confirmPoAction.po.items.reduce(
                      (s, it) => s + Math.max(0, it.quantityOrdered - (it.quantityReceived || 0)),
                      0
                    )}{' '}
                    units
                  </strong>{' '}
                  to Matara warehouse stock.
                </p>
                <div>
                  <label className="font-bold block mb-1">Actual Arrival Date</label>
                  <input
                    type="date"
                    value={confirmPoAction.actualArrivalDate}
                    onChange={(e) =>
                      setConfirmPoAction((prev) =>
                        prev ? { ...prev, actualArrivalDate: e.target.value } : null
                      )
                    }
                    className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                  />
                </div>
              </div>
            ) : (
              <p className="text-xs text-[#4a554a]">
                Are you sure you want to cancel Purchase Order{' '}
                <strong className="font-mono text-[#171c18]">{confirmPoAction.po.poNumber}</strong>? Cancelled purchase orders cannot be received into stock.
              </p>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setConfirmPoAction(null)}
                className="px-4 py-2 rounded-lg border border-[#e6ebe6] text-xs font-bold text-[#4a554a]"
              >
                Back
              </button>
              {confirmPoAction.type === 'receive' ? (
                <button
                  type="button"
                  disabled={receivingPoId === confirmPoAction.po.id}
                  onClick={() =>
                    void handleReceivePo(confirmPoAction.po, confirmPoAction.actualArrivalDate)
                  }
                  className="px-4 py-2 rounded-lg bg-[#1b5e20] hover:bg-[#388e3c] text-white text-xs font-bold uppercase tracking-wider disabled:opacity-60"
                >
                  {receivingPoId === confirmPoAction.po.id ? 'Receiving...' : 'Confirm & Add Stock'}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => void handleCancelPo(confirmPoAction.po)}
                  className="px-4 py-2 rounded-lg bg-[#ba1a1a] hover:bg-[#93000a] text-white text-xs font-bold uppercase tracking-wider"
                >
                  Confirm Cancel PO
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {archiveSupplierTarget && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
          <div className="fixed inset-0 bg-black/50" onClick={() => setArchiveSupplierTarget(null)} />
          <form
            onSubmit={handleArchiveSupplier}
            className="relative z-10 bg-white rounded-2xl border border-[#e6ebe6] shadow-2xl max-w-md w-full p-6 space-y-4"
          >
            <div className="flex items-center justify-between pb-2 border-b border-[#e6ebe6]">
              <h3 className="text-base font-extrabold text-[#171c18]">Archive Supplier</h3>
              <button type="button" onClick={() => setArchiveSupplierTarget(null)}>
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-[#4a554a]">
              Archiving <strong className="text-[#171c18]">{archiveSupplierTarget.companyName}</strong> pauses it and hides it from active supplier lists while preserving all purchase orders and audit history.
            </p>
            <div className="text-xs">
              <label className="font-bold block mb-1">Archive Reason *</label>
              <input
                required
                minLength={3}
                value={archiveReason}
                onChange={(e) => setArchiveReason(e.target.value)}
                className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setArchiveSupplierTarget(null)}
                className="px-4 py-2 rounded-lg border border-[#e6ebe6] text-xs font-bold text-[#4a554a]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={archivingSupplier || archiveReason.trim().length < 3}
                className="px-4 py-2 rounded-lg bg-[#1b5e20] hover:bg-[#388e3c] text-white text-xs font-bold disabled:opacity-60"
              >
                {archivingSupplier ? 'Archiving...' : 'Confirm Archive'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
