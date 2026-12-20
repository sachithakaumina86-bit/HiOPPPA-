'use client';

import React, { useState } from 'react';
import {
  Archive,
  CheckCircle2,
  Plus,
  RotateCcw,
  TicketPercent,
  X,
} from 'lucide-react';
import { useCms } from '@/components/CmsContext';
import { useAdminAuth } from '@/lib/admin-auth';
import { archiveRecordApi } from '@/lib/data-protection-service';
import {
  ManagementActor,
  saveCouponRecord,
  saveReturnRecord,
  submitReturnOperationalReview,
} from '@/lib/management-service';
import { toSafeUserMessage } from '@/lib/security';
import { getVariantSellingPriceLkr, hasVariationsEnabled } from '@/lib/variations';
import { CouponRecord, OrderRecord, ReturnRecord } from '@/lib/types';

function getTodayDateString(): string {
  return new Date().toISOString().slice(0, 10);
}

function getDefaultCouponExpiryString(): string {
  return new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);
}

function createReturnId(): string {
  return `ret_${Date.now().toString(36)}`;
}

export function ReturnsCouponsModule({
  initialTab = 'returns',
  returnsList,
  coupons,
  orders,
}: {
  initialTab?: 'returns' | 'coupons';
  returnsList: ReturnRecord[];
  coupons: CouponRecord[];
  orders: OrderRecord[];
}) {
  const { user, role, hasPermission } = useAdminAuth();
  const { products, websiteSettings } = useCms();
  const currency = websiteSettings.currencySymbol || 'Rs.';

  const [tab, setTab] = useState<'returns' | 'coupons'>(initialTab);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Return modal
  const [retModalOpen, setRetModalOpen] = useState(false);
  const [retOrderId, setRetOrderId] = useState('');
  const [retCustName, setRetCustName] = useState('');
  const [retCustPhone, setRetCustPhone] = useState('');
  const [retProdId, setRetProdId] = useState('');
  const [retVariantId, setRetVariantId] = useState('');
  const [retQty, setRetQty] = useState(1);
  const [retRefund, setRetRefund] = useState(0);
  const [refundManuallyEdited, setRefundManuallyEdited] = useState(false);
  const [retReason, setRetReason] = useState('Damaged packaging / customer exchange');
  const [retRestock, setRetRestock] = useState(true);
  const [savingRet, setSavingRet] = useState(false);

  // Coupon modal
  const [cpModalOpen, setCpModalOpen] = useState(false);
  const [cpCode, setCpCode] = useState('');
  const [cpDesc, setCpDesc] = useState('Welcome Korean Beauty Discount');
  const [cpType, setCpType] = useState<'percentage' | 'fixed'>('percentage');
  const [cpValue, setCpValue] = useState(10);
  const [cpMinOrder, setCpMinOrder] = useState(3000);
  const [cpLimit, setCpLimit] = useState(100);
  const [cpFrom, setCpFrom] = useState(getTodayDateString);
  const [cpUntil, setCpUntil] = useState(getDefaultCouponExpiryString);
  const [cpActive, setCpActive] = useState(true);
  const [savingCp, setSavingCp] = useState(false);

  const [reviewTarget, setReviewTarget] = useState<ReturnRecord | null>(null);
  const [recChoice, setRecChoice] = useState<NonNullable<ReturnRecord['operationalRecommendation']>>('approve_return');
  const [recOpNotes, setRecOpNotes] = useState('');
  const [recResNotes, setRecResNotes] = useState('');
  const [savingReview, setSavingReview] = useState(false);

  const [confirmRetAction, setConfirmRetAction] = useState<{
    ret: ReturnRecord;
    nextStatus: ReturnRecord['status'];
  } | null>(null);
  const [updatingRetStatus, setUpdatingRetStatus] = useState(false);
  const [archiveCouponTarget, setArchiveCouponTarget] = useState<CouponRecord | null>(null);
  const [archiveCouponReason, setArchiveCouponReason] = useState('Seasonal / temporary campaign ended');
  const [archivingCoupon, setArchivingCoupon] = useState(false);

  const actor: ManagementActor | null = user && role
    ? { uid: user.uid, email: user.email || 'staff', role }
    : null;

  const isOwner = role === 'owner';
  const canCreateRet = hasPermission('returns', 'create');
  const canApproveRet = isOwner || hasPermission('returns', 'approve');
  const canReviewRet = hasPermission('returns', 'edit') || canApproveRet;
  const canCreateCp = hasPermission('coupons', 'create');
  const canEditCp = hasPermission('coupons', 'edit');
  const canArchiveCp =
    isOwner ||
    (hasPermission('dataProtection', 'view') &&
      (hasPermission('coupons', 'edit') || hasPermission('coupons', 'delete')));
  const activeCoupons = coupons.filter((cp) => cp.archived !== true);

  const resolveReturnUnitPriceInfo = (
    orderId: string,
    productId: string,
    variantId?: string
  ): { unitPrice: number; source: 'historical' | 'catalog'; tierLabel?: string } => {
    const cleanOrderId = orderId.trim();
    const matchedOrder = orders.find((o) => o.orderId === cleanOrderId);
    if (matchedOrder && Array.isArray(matchedOrder.items)) {
      const exactLine =
        matchedOrder.items.find(
          (it) =>
            it.productId === productId &&
            (!variantId || !it.variantId || it.variantId === variantId)
        ) || matchedOrder.items.find((it) => it.productId === productId);
      if (exactLine && Number.isFinite(Number(exactLine.unitPrice)) && Number(exactLine.unitPrice) >= 0) {
        return {
          unitPrice: Math.round(Number(exactLine.unitPrice)),
          source: 'historical',
          tierLabel: exactLine.pricingTierLabel,
        };
      }
    }
    const prod = products.find((p) => p.id === productId);
    if (!prod) return { unitPrice: 0, source: 'catalog' };
    const matchedVar = hasVariationsEnabled(prod)
      ? prod.variants.find((v) => v.id === variantId) ||
        prod.variants.find((v) => v.active !== false) ||
        prod.variants[0]
      : undefined;
    return {
      unitPrice: matchedVar ? getVariantSellingPriceLkr(prod, matchedVar) : prod.priceLkr,
      source: 'catalog',
    };
  };

  const applyReturnOrderContext = (ord: OrderRecord) => {
    const firstItem = ord.items?.[0];
    const nextProdId = firstItem?.productId || products[0]?.id || '';
    const nextProd = products.find((p) => p.id === nextProdId);
    const nextVar =
      firstItem?.variantId
        ? nextProd?.variants?.find((v) => v.id === firstItem.variantId)
        : nextProd && hasVariationsEnabled(nextProd)
        ? nextProd.variants.find((v) => v.active !== false) || nextProd.variants[0]
        : undefined;
    const nextVarId = firstItem?.variantId || nextVar?.id || '';
    const priceInfo = resolveReturnUnitPriceInfo(ord.orderId, nextProdId, nextVarId);
    setRetOrderId(ord.orderId);
    setRetCustName(ord.customerName || '');
    setRetCustPhone(ord.customerPhone || '');
    setRetProdId(nextProdId);
    setRetVariantId(nextVarId);
    setRetQty(1);
    setRefundManuallyEdited(false);
    setRetRefund(priceInfo.unitPrice);
  };

  const openNewReturn = () => {
    const ord = orders[0];
    if (ord) {
      applyReturnOrderContext(ord);
    } else {
      const prod = products[0];
      const firstVar =
        prod && hasVariationsEnabled(prod)
          ? prod.variants.find((v) => v.active !== false) || prod.variants[0]
          : undefined;
      setRetOrderId('HO-REF');
      setRetCustName('');
      setRetCustPhone('');
      setRetProdId(prod?.id || '');
      setRetVariantId(firstVar?.id || '');
      setRetQty(1);
      setRefundManuallyEdited(false);
      setRetRefund(
        prod ? (firstVar ? getVariantSellingPriceLkr(prod, firstVar) : prod.priceLkr) : 0
      );
    }
    setRetRestock(true);
    setRetModalOpen(true);
  };

  const handleSaveReturn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actor || savingRet) return;
    setSavingRet(true);
    setError(null);
    try {
      const prod = products.find((p) => p.id === retProdId);
      const matchedVar =
        prod && hasVariationsEnabled(prod)
          ? prod.variants.find((v) => v.id === retVariantId) || prod.variants[0]
          : undefined;
      const id = createReturnId();
      await saveReturnRecord(
        {
          id,
          orderId: retOrderId,
          customerName: retCustName,
          customerPhone: retCustPhone,
          productId: prod?.id || retProdId,
          sku: matchedVar?.sku || prod?.sku,
          productName: prod?.name || 'HI OPPA Product',
          variantId: matchedVar?.id,
          variantLabel: matchedVar?.label || prod?.packSummary,
          quantity: retQty,
          refundAmountLkr: retRefund,
          reason: retReason,
          restockInventory: retRestock,
          status: 'requested',
        },
        actor
      );
      setNotice(`Logged return request for order ${retOrderId}.`);
      setRetModalOpen(false);
    } catch (err) {
      setError(toSafeUserMessage(err, 'Unable to record return request.'));
    } finally {
      setSavingRet(false);
    }
  };

  const openOperationalReview = (ret: ReturnRecord) => {
    setReviewTarget(ret);
    setRecChoice(ret.operationalRecommendation || 'approve_return');
    setRecOpNotes(ret.operationalNotes || '');
    setRecResNotes(ret.resolutionNotes || '');
    setError(null);
  };

  const handleSaveOperationalReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actor || !reviewTarget || !canReviewRet || savingReview) return;
    setSavingReview(true);
    setError(null);
    try {
      await submitReturnOperationalReview(
        {
          returnRecord: reviewTarget,
          recommendation: recChoice,
          operationalNotes: recOpNotes,
          resolutionNotes: recResNotes,
        },
        actor
      );
      setNotice(`Saved operational review on return ${reviewTarget.id} (${recChoice.replace(/_/g, ' ')}).`);
      setReviewTarget(null);
    } catch (err) {
      setError(toSafeUserMessage(err, 'Unable to save operational review.'));
    } finally {
      setSavingReview(false);
    }
  };

  const handleUpdateReturnStatus = async (
    ret: ReturnRecord,
    nextStatus: ReturnRecord['status']
  ) => {
    if (!actor || !canApproveRet || updatingRetStatus) return;
    setUpdatingRetStatus(true);
    setError(null);
    try {
      await saveReturnRecord({ ...ret, status: nextStatus }, actor);
      setNotice(`Return ${ret.id} marked "${nextStatus}".`);
      setConfirmRetAction(null);
    } catch (err) {
      setError(toSafeUserMessage(err, 'Unable to update return status.'));
    } finally {
      setUpdatingRetStatus(false);
    }
  };

  const handleSaveCoupon = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actor || savingCp) return;
    setSavingCp(true);
    setError(null);
    try {
      await saveCouponRecord(
        {
          id: cpCode.trim().toUpperCase(),
          code: cpCode,
          description: cpDesc,
          discountType: cpType,
          discountValue: cpValue,
          minOrderLkr: cpMinOrder,
          usageLimit: cpLimit,
          usedCount: 0,
          validFrom: cpFrom,
          validUntil: cpUntil,
          active: cpActive,
        },
        actor
      );
      setNotice(`Saved coupon code "${cpCode.trim().toUpperCase()}".`);
      setCpModalOpen(false);
    } catch (err) {
      setError(toSafeUserMessage(err, 'Unable to save coupon.'));
    } finally {
      setSavingCp(false);
    }
  };

  const handleArchiveCoupon = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!archiveCouponTarget || archivingCoupon) return;
    setArchivingCoupon(true);
    setError(null);
    try {
      await archiveRecordApi('coupons', archiveCouponTarget.code, archiveCouponReason.trim() || 'Archived from Coupons module');
      setNotice(
        `Archived coupon "${archiveCouponTarget.code}". Restore or manage permanent deletion in Data Protection Center.`
      );
      setArchiveCouponTarget(null);
    } catch (err) {
      setError(toSafeUserMessage(err, 'Unable to archive coupon.'));
    } finally {
      setArchivingCoupon(false);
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
            onClick={() => setTab('returns')}
            className={`px-4 py-2 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 ${
              tab === 'returns'
                ? 'bg-[#1b5e20] text-white'
                : 'bg-[#f5f7f5] text-[#4a554a] hover:bg-[#e8f5e9]'
            }`}
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Returns &amp; Refunds ({returnsList.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('coupons')}
            className={`px-4 py-2 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 ${
              tab === 'coupons'
                ? 'bg-[#1b5e20] text-white'
                : 'bg-[#f5f7f5] text-[#4a554a] hover:bg-[#e8f5e9]'
            }`}
          >
            <TicketPercent className="w-3.5 h-3.5" />
            <span>Coupons &amp; Vouchers ({activeCoupons.length})</span>
          </button>
        </div>

        {tab === 'returns' && canCreateRet && (
          <button
            type="button"
            onClick={openNewReturn}
            className="h-9 px-4 rounded-lg bg-[#1b5e20] hover:bg-[#388e3c] text-white text-xs font-bold inline-flex items-center gap-1.5"
          >
            <Plus className="w-4 h-4" />
            <span>Log Return Request</span>
          </button>
        )}

        {tab === 'coupons' && canCreateCp && (
          <button
            type="button"
            onClick={() => {
              setCpCode('');
              setCpModalOpen(true);
            }}
            className="h-9 px-4 rounded-lg bg-[#1b5e20] hover:bg-[#388e3c] text-white text-xs font-bold inline-flex items-center gap-1.5"
          >
            <Plus className="w-4 h-4" />
            <span>Create Coupon</span>
          </button>
        )}
      </div>

      {tab === 'returns' ? (
        <div className="bg-white rounded-2xl border border-[#e6ebe6] shadow-xs overflow-hidden">
          {returnsList.length === 0 ? (
            <div className="py-14 text-center text-xs text-[#4a554a]">
              No return or refund requests logged yet.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#f5f7f5] border-b border-[#e6ebe6] text-[#4a554a] uppercase text-[10px]">
                  <tr>
                    <th className="py-3 px-4 font-extrabold">Order &amp; Customer</th>
                    <th className="py-3 px-4 font-extrabold">Product</th>
                    <th className="py-3 px-4 font-extrabold">Refund Amount</th>
                    <th className="py-3 px-4 font-extrabold">Restock</th>
                    <th className="py-3 px-4 font-extrabold">Status &amp; Review</th>
                    <th className="py-3 px-4 font-extrabold text-right">Workflow</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#e6ebe6]">
                  {returnsList.map((r) => (
                    <tr key={r.id}>
                      <td className="py-3 px-4">
                        <div className="font-mono font-bold text-[#1b5e20]">{r.orderId}</div>
                        <div className="text-[11px] text-[#4a554a]">
                          {r.customerName} &bull; {r.customerPhone}
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-bold text-[#171c18]">
                          {r.productName} (&times;{r.quantity})
                        </div>
                        {(r.variantLabel || r.sku) && (
                          <div className="text-[10px] font-mono text-[#1b5e20]">
                            {r.variantLabel ? `${r.variantLabel} ` : ''}
                            {r.sku ? `[${r.sku}]` : ''}
                          </div>
                        )}
                        <div className="text-[11px] text-[#717a6d]">{r.reason}</div>
                        {r.operationalNotes && (
                          <div className="text-[11px] text-[#1b5e20] mt-0.5">
                            Inspection: {r.operationalNotes}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 font-extrabold tabular-nums">
                        {currency} {r.refundAmountLkr.toLocaleString()}
                      </td>
                      <td className="py-3 px-4">{r.restockInventory ? 'Yes' : 'No'}</td>
                      <td className="py-3 px-4 space-y-1">
                        <span className="inline-block px-2 py-0.5 rounded bg-[#e8f5e9] text-[#1b5e20] text-[10px] font-bold uppercase">
                          {r.status}
                        </span>
                        {r.operationalRecommendation && (
                          <div className="text-[10px] font-bold uppercase text-[#388e3c]">
                            Rec: {r.operationalRecommendation.replace(/_/g, ' ')}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right space-x-1.5 whitespace-nowrap">
                        {canReviewRet && r.status === 'requested' && (
                          <button
                            type="button"
                            onClick={() => openOperationalReview(r)}
                            className="px-2.5 py-1 rounded border border-[#a5d6a7] text-[#1b5e20] bg-[#e8f5e9]/60 hover:bg-[#e8f5e9] text-[10px] font-bold"
                          >
                            Review Note
                          </button>
                        )}
                        {canApproveRet && r.status === 'requested' && (
                          <>
                            <button
                              type="button"
                              onClick={() => setConfirmRetAction({ ret: r, nextStatus: 'approved' })}
                              className="px-2.5 py-1 rounded bg-[#1b5e20] text-white text-[10px] font-bold"
                            >
                              Approve
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmRetAction({ ret: r, nextStatus: 'rejected' })}
                              className="px-2.5 py-1 rounded border border-[#e6ebe6] text-[#ba1a1a] text-[10px] font-bold"
                            >
                              Reject
                            </button>
                          </>
                        )}
                        {canApproveRet && r.status === 'approved' && (
                          <button
                            type="button"
                            onClick={() => setConfirmRetAction({ ret: r, nextStatus: 'refunded' })}
                            className="px-2.5 py-1 rounded bg-[#388e3c] text-white text-[10px] font-bold"
                          >
                            Mark Refunded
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
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {activeCoupons.length === 0 ? (
            <div className="md:col-span-2 lg:col-span-3 bg-white rounded-2xl border border-[#e6ebe6] py-14 text-center text-xs text-[#4a554a]">
              No active promotional coupons created yet. Coupons created here work automatically at checkout.
            </div>
          ) : (
            activeCoupons.map((cp) => (
              <div
                key={cp.code}
                className="bg-white rounded-2xl border border-[#e6ebe6] p-5 shadow-xs space-y-3 flex flex-col justify-between"
              >
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono font-extrabold text-sm px-2.5 py-1 rounded-lg bg-[#e8f5e9] text-[#1b5e20]">
                      {cp.code}
                    </span>
                    <span
                      className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded ${
                        cp.active
                          ? 'bg-[#1b5e20] text-white'
                          : 'bg-[#f5f7f5] text-[#717a6d]'
                      }`}
                    >
                      {cp.active ? 'Active' : 'Paused'}
                    </span>
                  </div>
                  <p className="text-xs font-bold text-[#171c18]">{cp.description}</p>
                  <p className="text-xs text-[#388e3c] font-extrabold">
                    {cp.discountType === 'percentage'
                      ? `${cp.discountValue}% Off`
                      : `${currency} ${cp.discountValue.toLocaleString()} Off`}
                    {' • '}Min {currency} {cp.minOrderLkr.toLocaleString()}
                  </p>
                  <p className="text-[11px] text-[#717a6d]">
                    Used {cp.usedCount} / {cp.usageLimit} &bull; {cp.validFrom} &rarr; {cp.validUntil}
                  </p>
                </div>

                {(canEditCp || canArchiveCp) && actor && (
                  <div className="flex items-center justify-between pt-3 border-t border-[#e6ebe6]">
                    {canEditCp && (
                      <button
                        type="button"
                        onClick={() =>
                          void saveCouponRecord({ ...cp, active: !cp.active }, actor)
                            .then(() => {
                              setError(null);
                              setNotice(`Coupon ${cp.code} ${!cp.active ? 'activated' : 'paused'}.`);
                            })
                            .catch((err) => setError(toSafeUserMessage(err, 'Unable to update coupon status.')))
                        }
                        className="px-3 py-1.5 rounded-lg border border-[#e6ebe6] text-xs font-bold hover:border-[#1b5e20]"
                      >
                        {cp.active ? 'Pause' : 'Activate'}
                      </button>
                    )}
                    {canArchiveCp && (
                      <button
                        type="button"
                        title="Archive coupon (permanent deletion is Owner-only in Data Protection Center)"
                        onClick={() => {
                          setArchiveCouponReason('Seasonal / temporary campaign ended');
                          setArchiveCouponTarget(cp);
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#e6ebe6] text-[#4a554a] hover:border-[#388e3c] hover:text-[#1b5e20] text-[11px] font-bold"
                      >
                        <Archive className="w-3.5 h-3.5" />
                        <span>Archive</span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {/* Return Modal */}
      {retModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="fixed inset-0 bg-black/50" onClick={() => setRetModalOpen(false)} />
          <form
            onSubmit={handleSaveReturn}
            className="relative z-10 bg-white rounded-2xl border border-[#e6ebe6] shadow-2xl max-w-md w-full p-6 space-y-4"
          >
            <div className="flex items-center justify-between pb-2 border-b border-[#e6ebe6]">
              <h3 className="text-base font-extrabold text-[#171c18]">Log Return Request</h3>
              <button type="button" onClick={() => setRetModalOpen(false)}>
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-3 text-xs">
              {orders.length > 0 && (
                <div>
                  <label className="font-bold block mb-1">Load From Recorded Order (Optional)</label>
                  <select
                    value={orders.some((o) => o.orderId === retOrderId) ? retOrderId : ''}
                    onChange={(e) => {
                      const chosen = orders.find((o) => o.orderId === e.target.value);
                      if (chosen) applyReturnOrderContext(chosen);
                    }}
                    className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                  >
                    <option value="">— Manual Order Reference —</option>
                    {orders.slice(0, 40).map((o) => (
                      <option key={o.orderId} value={o.orderId}>
                        {o.orderId} · {o.customerName} ({currency} {o.total.toLocaleString()})
                      </option>
                    ))}
                  </select>
                </div>
              )}
              <div>
                <label className="font-bold block mb-1">Order ID *</label>
                <input
                  required
                  value={retOrderId}
                  onChange={(e) => {
                    const nextOrderId = e.target.value;
                    setRetOrderId(nextOrderId);
                    if (!refundManuallyEdited) {
                      const priceInfo = resolveReturnUnitPriceInfo(
                        nextOrderId,
                        retProdId,
                        retVariantId
                      );
                      setRetRefund(priceInfo.unitPrice * retQty);
                    }
                  }}
                  className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6] font-mono"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="font-bold block mb-1">Customer Name *</label>
                  <input
                    required
                    value={retCustName}
                    onChange={(e) => setRetCustName(e.target.value)}
                    className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                  />
                </div>
                <div>
                  <label className="font-bold block mb-1">Phone *</label>
                  <input
                    required
                    value={retCustPhone}
                    onChange={(e) => setRetCustPhone(e.target.value)}
                    className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                  />
                </div>
              </div>
              <div>
                <label className="font-bold block mb-1">Product</label>
                <select
                  value={retProdId}
                  onChange={(e) => {
                    const nextId = e.target.value;
                    setRetProdId(nextId);
                    const nextProd = products.find((p) => p.id === nextId);
                    const nextVar =
                      nextProd && hasVariationsEnabled(nextProd)
                        ? nextProd.variants.find((v) => v.active !== false) || nextProd.variants[0]
                        : undefined;
                    const nextVarId = nextVar?.id || '';
                    setRetVariantId(nextVarId);
                    setRefundManuallyEdited(false);
                    const priceInfo = resolveReturnUnitPriceInfo(retOrderId, nextId, nextVarId);
                    setRetRefund(priceInfo.unitPrice * retQty);
                  }}
                  className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                >
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>
              {(() => {
                const selectedRetProd = products.find((p) => p.id === retProdId);
                if (!selectedRetProd || !hasVariationsEnabled(selectedRetProd)) return null;
                return (
                  <div>
                    <label className="font-bold block mb-1">Product Variation</label>
                    <select
                      value={retVariantId}
                      onChange={(e) => {
                        const nextVarId = e.target.value;
                        setRetVariantId(nextVarId);
                        setRefundManuallyEdited(false);
                        const priceInfo = resolveReturnUnitPriceInfo(
                          retOrderId,
                          selectedRetProd.id,
                          nextVarId
                        );
                        setRetRefund(priceInfo.unitPrice * retQty);
                      }}
                      className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                    >
                      {selectedRetProd.variants.map((v) => (
                        <option key={v.id} value={v.id}>
                          {v.label} ({v.sku || selectedRetProd.sku}) — {currency}{' '}
                          {getVariantSellingPriceLkr(selectedRetProd, v).toLocaleString()}
                        </option>
                      ))}
                    </select>
                  </div>
                );
              })()}
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="font-bold block mb-1">Quantity</label>
                  <input
                    type="number"
                    min={1}
                    value={retQty}
                    onChange={(e) => {
                      const nextQty = Math.max(1, Number(e.target.value) || 1);
                      setRetQty(nextQty);
                      if (!refundManuallyEdited) {
                        const priceInfo = resolveReturnUnitPriceInfo(
                          retOrderId,
                          retProdId,
                          retVariantId
                        );
                        setRetRefund(priceInfo.unitPrice * nextQty);
                      }
                    }}
                    className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                  />
                </div>
                <div>
                  <label className="font-bold block mb-1">Refund Amount (LKR)</label>
                  <input
                    type="number"
                    min={0}
                    value={retRefund}
                    onChange={(e) => {
                      setRefundManuallyEdited(true);
                      setRetRefund(Math.max(0, Number(e.target.value) || 0));
                    }}
                    className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                  />
                </div>
              </div>
              {(() => {
                const info = resolveReturnUnitPriceInfo(retOrderId, retProdId, retVariantId);
                return (
                  <p className="text-[11px] text-[#4a554a]">
                    Suggested unit rate:{' '}
                    <strong className="text-[#1b5e20]">
                      {currency} {info.unitPrice.toLocaleString()}
                    </strong>{' '}
                    ({info.source === 'historical'
                      ? `from recorded order line${info.tierLabel ? ` · ${info.tierLabel}` : ''}`
                      : 'catalog retail fallback'})
                  </p>
                );
              })()}
              <div>
                <label className="font-bold block mb-1">Return Reason *</label>
                <input
                  required
                  value={retReason}
                  onChange={(e) => setRetReason(e.target.value)}
                  className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                />
              </div>
              <label className="flex items-center gap-2 font-semibold">
                <input
                  type="checkbox"
                  checked={retRestock}
                  onChange={(e) => setRetRestock(e.target.checked)}
                  className="w-4 h-4 accent-[#1b5e20]"
                />
                <span>Restock unit back to warehouse upon approval</span>
              </label>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setRetModalOpen(false)}
                className="px-4 py-2 rounded-lg border border-[#e6ebe6] text-xs font-bold"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingRet}
                className="px-5 py-2 rounded-lg bg-[#1b5e20] text-white text-xs font-bold uppercase"
              >
                {savingRet ? 'Saving...' : 'Submit Return'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Coupon Modal */}
      {cpModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="fixed inset-0 bg-black/50" onClick={() => setCpModalOpen(false)} />
          <form
            onSubmit={handleSaveCoupon}
            className="relative z-10 bg-white rounded-2xl border border-[#e6ebe6] shadow-2xl max-w-md w-full p-6 space-y-4"
          >
            <div className="flex items-center justify-between pb-2 border-b border-[#e6ebe6]">
              <h3 className="text-base font-extrabold text-[#171c18]">Create Storefront Coupon</h3>
              <button type="button" onClick={() => setCpModalOpen(false)}>
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="col-span-2">
                <label className="font-bold block mb-1">Coupon Code (Uppercase) *</label>
                <input
                  required
                  value={cpCode}
                  onChange={(e) => setCpCode(e.target.value.toUpperCase())}
                  placeholder="SEOUL10"
                  className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6] font-mono uppercase"
                />
              </div>
              <div className="col-span-2">
                <label className="font-bold block mb-1">Description *</label>
                <input
                  required
                  value={cpDesc}
                  onChange={(e) => setCpDesc(e.target.value)}
                  className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                />
              </div>
              <div>
                <label className="font-bold block mb-1">Discount Type</label>
                <select
                  value={cpType}
                  onChange={(e) => setCpType(e.target.value as 'percentage' | 'fixed')}
                  className="w-full h-9 px-2.5 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                >
                  <option value="percentage">Percentage (%)</option>
                  <option value="fixed">Fixed Amount (LKR)</option>
                </select>
              </div>
              <div>
                <label className="font-bold block mb-1">Value</label>
                <input
                  type="number"
                  min={1}
                  value={cpValue}
                  onChange={(e) => setCpValue(Number(e.target.value) || 1)}
                  className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                />
              </div>
              <div>
                <label className="font-bold block mb-1">Min Order (LKR)</label>
                <input
                  type="number"
                  min={0}
                  value={cpMinOrder}
                  onChange={(e) => setCpMinOrder(Number(e.target.value) || 0)}
                  className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                />
              </div>
              <div>
                <label className="font-bold block mb-1">Usage Limit</label>
                <input
                  type="number"
                  min={1}
                  value={cpLimit}
                  onChange={(e) => setCpLimit(Number(e.target.value) || 1)}
                  className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                />
              </div>
              <div>
                <label className="font-bold block mb-1">Valid From</label>
                <input
                  type="date"
                  value={cpFrom}
                  onChange={(e) => setCpFrom(e.target.value)}
                  className="w-full h-9 px-2.5 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                />
              </div>
              <div>
                <label className="font-bold block mb-1">Valid Until</label>
                <input
                  type="date"
                  value={cpUntil}
                  onChange={(e) => setCpUntil(e.target.value)}
                  className="w-full h-9 px-2.5 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                />
              </div>
              <label className="col-span-2 flex items-center gap-2 font-semibold">
                <input
                  type="checkbox"
                  checked={cpActive}
                  onChange={(e) => setCpActive(e.target.checked)}
                  className="w-4 h-4 accent-[#1b5e20]"
                />
                <span>Active immediately at checkout</span>
              </label>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setCpModalOpen(false)}
                className="px-4 py-2 rounded-lg border border-[#e6ebe6] text-xs font-bold"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingCp}
                className="px-5 py-2 rounded-lg bg-[#1b5e20] text-white text-xs font-bold uppercase"
              >
                {savingCp ? 'Saving...' : 'Save Coupon'}
              </button>
            </div>
          </form>
        </div>
      )}
      {/* Operational Return Inspection Modal */}
      {reviewTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="fixed inset-0 bg-black/50" onClick={() => setReviewTarget(null)} />
          <form
            onSubmit={handleSaveOperationalReview}
            className="relative z-10 bg-white rounded-2xl border border-[#e6ebe6] shadow-2xl max-w-md w-full p-6 space-y-4"
          >
            <div className="flex items-center justify-between pb-2 border-b border-[#e6ebe6]">
              <div>
                <h3 className="text-base font-extrabold text-[#171c18]">Operational Return Review</h3>
                <p className="text-xs text-[#4a554a]">
                  Order {reviewTarget.orderId} &bull; {reviewTarget.productName}
                </p>
              </div>
              <button type="button" onClick={() => setReviewTarget(null)}>
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="font-bold block mb-1">Operational Recommendation</label>
                <select
                  value={recChoice}
                  onChange={(e) =>
                    setRecChoice(e.target.value as NonNullable<ReturnRecord['operationalRecommendation']>)
                  }
                  className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                >
                  <option value="approve_return">Recommend Approve Return &amp; Refund</option>
                  <option value="restock_only">Recommend Restock / Exchange Only</option>
                  <option value="needs_inspection">Hold — Needs Physical Inspection</option>
                  <option value="reject_return">Recommend Reject Return</option>
                </select>
              </div>
              <div>
                <label className="font-bold block mb-1">Inspection &amp; Warehouse Findings *</label>
                <textarea
                  required
                  rows={3}
                  value={recOpNotes}
                  onChange={(e) => setRecOpNotes(e.target.value)}
                  placeholder="Condition of seal/packaging, courier check, expiry batch verification..."
                  className="w-full p-2.5 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                />
              </div>
              <div>
                <label className="font-bold block mb-1">Customer Resolution Note (optional)</label>
                <input
                  value={recResNotes}
                  onChange={(e) => setRecResNotes(e.target.value)}
                  placeholder="Proposed resolution for Owner refund authorization..."
                  className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setReviewTarget(null)}
                className="px-4 py-2 rounded-lg border border-[#e6ebe6] text-xs font-bold"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingReview}
                className="px-5 py-2 rounded-lg bg-[#1b5e20] hover:bg-[#388e3c] text-white text-xs font-bold uppercase disabled:opacity-60"
              >
                {savingReview ? 'Saving...' : 'Submit Review'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Confirm Financial Return Approval / Refund Decision */}
      {confirmRetAction && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
          <div className="fixed inset-0 bg-black/50" onClick={() => setConfirmRetAction(null)} />
          <div className="relative z-10 bg-white rounded-2xl border border-[#e6ebe6] shadow-2xl max-w-md w-full p-6 space-y-4">
            <h3 className="text-base font-extrabold text-[#171c18]">
              Confirm Return Decision ({confirmRetAction.nextStatus.toUpperCase()})
            </h3>
            <p className="text-xs text-[#4a554a]">
              Mark return request for order <strong className="font-mono text-[#171c18]">{confirmRetAction.ret.orderId}</strong> ({confirmRetAction.ret.productName}) as{' '}
              <strong>{confirmRetAction.nextStatus.toUpperCase()}</strong>
              {confirmRetAction.nextStatus === 'refunded'
                ? ` (${currency} ${confirmRetAction.ret.refundAmountLkr.toLocaleString()} refund)`
                : ''}
              ?
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setConfirmRetAction(null)}
                className="px-4 py-2 rounded-lg border border-[#e6ebe6] text-xs font-bold text-[#4a554a]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={updatingRetStatus}
                onClick={() =>
                  void handleUpdateReturnStatus(confirmRetAction.ret, confirmRetAction.nextStatus)
                }
                className={`px-4 py-2 rounded-lg text-white text-xs font-bold uppercase tracking-wider disabled:opacity-60 ${
                  confirmRetAction.nextStatus === 'rejected'
                    ? 'bg-[#ba1a1a] hover:bg-[#93000a]'
                    : 'bg-[#1b5e20] hover:bg-[#388e3c]'
                }`}
              >
                {updatingRetStatus ? 'Updating...' : `Confirm ${confirmRetAction.nextStatus}`}
              </button>
            </div>
          </div>
        </div>
      )}

      {archiveCouponTarget && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
          <div className="fixed inset-0 bg-black/50" onClick={() => setArchiveCouponTarget(null)} />
          <form
            onSubmit={handleArchiveCoupon}
            className="relative z-10 bg-white rounded-2xl border border-[#e6ebe6] shadow-2xl max-w-md w-full p-6 space-y-4"
          >
            <div className="flex items-center justify-between pb-2 border-b border-[#e6ebe6]">
              <h3 className="text-base font-extrabold text-[#171c18]">Archive Coupon</h3>
              <button type="button" onClick={() => setArchiveCouponTarget(null)}>
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-[#4a554a]">
              Archiving <strong className="font-mono text-[#171c18]">{archiveCouponTarget.code}</strong> deactivates it immediately and hides it from the active coupon list while preserving order history.
            </p>
            <div className="text-xs">
              <label className="font-bold block mb-1">Archive Reason *</label>
              <input
                required
                minLength={3}
                value={archiveCouponReason}
                onChange={(e) => setArchiveCouponReason(e.target.value)}
                className="w-full h-9 px-3 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6]"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setArchiveCouponTarget(null)}
                className="px-4 py-2 rounded-lg border border-[#e6ebe6] text-xs font-bold text-[#4a554a]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={archivingCoupon || archiveCouponReason.trim().length < 3}
                className="px-4 py-2 rounded-lg bg-[#1b5e20] hover:bg-[#388e3c] text-white text-xs font-bold disabled:opacity-60"
              >
                {archivingCoupon ? 'Archiving...' : 'Confirm Archive'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
