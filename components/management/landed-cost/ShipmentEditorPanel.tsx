'use client';

import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  Calculator,
  CheckCircle2,
  ExternalLink,
  Link2,
  Plus,
  Save,
  Trash2,
  X,
} from 'lucide-react';
import {
  ALLOCATION_METHOD_LABELS,
  EXPENSE_GROUP_LABELS,
  formatLkr,
  mergeAvailableCategories,
  SHIPPING_METHOD_LABELS,
  SUPPORTED_SHIPMENT_CURRENCIES,
} from '@/lib/landed-cost-engine';
import {
  createShipmentApi,
  previewLandedCostApi,
  SaveShipmentPayload,
  ShipmentExpenseInput,
  updateShipmentApi,
} from '@/lib/landed-cost-service';
import {
  LandedCostAllocationMethod,
  LandedCostCalculationSnapshot,
  LandedCostCustomCategory,
  LandedCostDocumentRef,
  LandedCostExpenseGroup,
  LandedCostShipment,
  LandedCostShipmentItem,
  LandedCostShipmentStatus,
  LandedCostShippingMethod,
  Product,
  PurchaseOrder,
  SupplierRecord,
} from '@/lib/types';

function makeLocalId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

export function ShipmentEditorPanel({
  editingShipment,
  suppliers,
  purchaseOrders,
  products,
  customCategories,
  onSaved,
  onCancel,
}: {
  editingShipment: LandedCostShipment | null;
  suppliers: SupplierRecord[];
  purchaseOrders: PurchaseOrder[];
  products: Product[];
  customCategories: LandedCostCustomCategory[];
  onSaved: (shipment: LandedCostShipment) => void;
  onCancel: () => void;
}) {
  const activeSuppliers = useMemo(
    () => suppliers.filter((s) => s.archived !== true),
    [suppliers]
  );

  const availableCategories = useMemo(
    () => mergeAvailableCategories(customCategories).filter((c) => c.active),
    [customCategories]
  );

  const [requestKey] = useState<string>(() => makeLocalId('lc_req'));
  const [shipmentReference, setShipmentReference] = useState(
    editingShipment?.shipmentReference || ''
  );
  const [supplierId, setSupplierId] = useState(editingShipment?.supplierId || '');
  const [purchaseOrderId, setPurchaseOrderId] = useState(editingShipment?.purchaseOrderId || '');
  const [originCountry, setOriginCountry] = useState(editingShipment?.originCountry || 'South Korea');
  const [destinationWarehouse, setDestinationWarehouse] = useState(
    editingShipment?.destinationWarehouse || 'Matara Warehouse'
  );
  const [shippingMethod, setShippingMethod] = useState<LandedCostShippingMethod>(
    editingShipment?.shippingMethod || 'sea_freight'
  );
  const [currency, setCurrency] = useState(editingShipment?.currency || 'USD');
  const [exchangeRateToLkr, setExchangeRateToLkr] = useState<string>(
    editingShipment ? String(editingShipment.exchangeRateToLkr) : ''
  );
  const [shipmentDate, setShipmentDate] = useState(
    editingShipment?.shipmentDate || new Date().toISOString().slice(0, 10)
  );
  const [estimatedArrivalDate, setEstimatedArrivalDate] = useState(
    editingShipment?.estimatedArrivalDate || ''
  );
  const [actualArrivalDate, setActualArrivalDate] = useState(
    editingShipment?.actualArrivalDate || ''
  );
  const [status, setStatus] = useState<LandedCostShipmentStatus>(
    editingShipment?.status || 'draft'
  );
  const [notes, setNotes] = useState(editingShipment?.notes || '');
  const [documents, setDocuments] = useState<LandedCostDocumentRef[]>(
    editingShipment?.documents || []
  );
  const [docLabel, setDocLabel] = useState('');
  const [docUrl, setDocUrl] = useState('');

  const [items, setItems] = useState<LandedCostShipmentItem[]>(
    editingShipment?.items || []
  );
  const [expenses, setExpenses] = useState<ShipmentExpenseInput[]>(
    editingShipment?.expenses?.map((e) => ({
      expenseId: e.expenseId,
      group: e.group,
      categoryId: e.categoryId,
      categoryLabel: e.categoryLabel,
      description: e.description,
      currency: e.currency,
      exchangeRateToLkr: e.exchangeRateToLkr,
      amountForeign: e.amountForeign,
      allocationMethod: e.allocationMethod,
      referenceNo: e.referenceNo,
    })) || []
  );

  // Add item selector state
  const [pickerProductId, setPickerProductId] = useState('');
  const [pickerVariantId, setPickerVariantId] = useState('');

  // Add expense state
  const [expCategoryId, setExpCategoryId] = useState(availableCategories[0]?.id || 'intl_freight');

  const [previewSnapshot, setPreviewSnapshot] = useState<LandedCostCalculationSnapshot | null>(
    editingShipment?.calculationSnapshot || null
  );
  const [previewBusy, setPreviewBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const selectedSupplier = useMemo(
    () => activeSuppliers.find((s) => s.id === supplierId) || null,
    [activeSuppliers, supplierId]
  );

  const supplierPurchaseOrders = useMemo(() => {
    if (!supplierId) return purchaseOrders.filter((po) => po.status !== 'cancelled');
    return purchaseOrders.filter((po) => po.supplierId === supplierId && po.status !== 'cancelled');
  }, [purchaseOrders, supplierId]);

  const pickerProduct = useMemo(
    () => products.find((p) => p.id === pickerProductId) || null,
    [products, pickerProductId]
  );

  const handleSupplierChange = (nextSupId: string) => {
    setSupplierId(nextSupId);
    const sup = activeSuppliers.find((s) => s.id === nextSupId);
    if (sup?.country && !editingShipment) {
      setOriginCountry(sup.country);
    }
    if (purchaseOrderId) {
      const po = purchaseOrders.find((p) => p.id === purchaseOrderId);
      if (po && po.supplierId !== nextSupId) {
        setPurchaseOrderId('');
      }
    }
  };

  const handlePoImport = (poId: string) => {
    setPurchaseOrderId(poId);
    const po = purchaseOrders.find((p) => p.id === poId);
    if (!po) return;
    if (!supplierId) setSupplierId(po.supplierId);
    if (po.freightMethod === 'air_freight' || po.freightMethod === 'sea_freight' || po.freightMethod === 'local') {
      setShippingMethod(po.freightMethod);
    }
    if (po.items && po.items.length > 0 && items.length === 0) {
      const rateNum = currency === 'LKR' ? 1 : Number(exchangeRateToLkr) || 0;
      const imported: LandedCostShipmentItem[] = po.items.map((pi) => ({
        lineId: makeLocalId('ln'),
        productId: pi.productId,
        productName: pi.productName,
        sku: pi.sku || pi.productId,
        quantity: pi.quantityOrdered > 0 ? pi.quantityOrdered : 1,
        unitPriceForeign:
          currency === 'LKR'
            ? pi.unitCostLkr
            : rateNum > 0
              ? Number((pi.unitCostLkr / rateNum).toFixed(4))
              : 0,
      }));
      setItems(imported);
      setNotice(
        `Pre-filled ${imported.length} product line(s) from ${po.poNumber}. Review unit foreign prices and exchange rate carefully (PO itself is not modified).`
      );
    }
  };

  const handleAddProduct = () => {
    setError(null);
    if (!pickerProduct) {
      setError('Select a product from the existing catalog first.');
      return;
    }
    const variant = pickerProduct.variants?.find((v) => v.id === pickerVariantId);
    const pvKey = `${pickerProduct.id}::${variant?.id || 'default'}`;
    if (items.some((it) => `${it.productId}::${it.variantId || 'default'}` === pvKey)) {
      setError('That product / variation is already added to this shipment. Edit its quantity instead.');
      return;
    }
    setItems((prev) => [
      ...prev,
      {
        lineId: makeLocalId('ln'),
        productId: pickerProduct.id,
        productName: pickerProduct.name,
        sku: variant?.sku || pickerProduct.sku || pickerProduct.id,
        ...(variant ? { variantId: variant.id, variantLabel: variant.label } : {}),
        quantity: 1,
        unitPriceForeign: 0,
      },
    ]);
    setPickerProductId('');
    setPickerVariantId('');
    setPreviewSnapshot(null);
  };

  const updateItemField = (
    lineId: string,
    field: 'quantity' | 'unitPriceForeign' | 'unitWeightKg' | 'unitVolumeCbm',
    raw: string
  ) => {
    setItems((prev) =>
      prev.map((it) => {
        if (it.lineId !== lineId) return it;
        if (raw === '' && (field === 'unitWeightKg' || field === 'unitVolumeCbm')) {
          const copy = { ...it };
          delete copy[field];
          return copy;
        }
        return { ...it, [field]: raw === '' ? 0 : Number(raw) };
      })
    );
    setPreviewSnapshot(null);
  };

  const removeItem = (lineId: string) => {
    setItems((prev) => prev.filter((it) => it.lineId !== lineId));
    setPreviewSnapshot(null);
  };

  const handleAddExpense = () => {
    const cat = availableCategories.find((c) => c.id === expCategoryId) || availableCategories[0];
    if (!cat) return;
    const rate = currency === 'LKR' ? 1 : Number(exchangeRateToLkr) || 0;
    setExpenses((prev) => [
      ...prev,
      {
        expenseId: makeLocalId('exp'),
        group: cat.group,
        categoryId: cat.id,
        categoryLabel: cat.label,
        description: '',
        currency,
        exchangeRateToLkr: rate,
        amountForeign: 0,
        allocationMethod: cat.defaultAllocationMethod,
      },
    ]);
    setPreviewSnapshot(null);
  };

  const updateExpense = (expenseId: string, patch: Partial<ShipmentExpenseInput>) => {
    setExpenses((prev) =>
      prev.map((exp) => (exp.expenseId === expenseId ? { ...exp, ...patch } : exp))
    );
    setPreviewSnapshot(null);
  };

  const removeExpense = (expenseId: string) => {
    setExpenses((prev) => prev.filter((exp) => exp.expenseId !== expenseId));
    setPreviewSnapshot(null);
  };

  const handleAddDocument = () => {
    setError(null);
    const label = docLabel.trim();
    const url = docUrl.trim();
    if (!label || !url) {
      setError('Enter both a document label and an https:// URL.');
      return;
    }
    try {
      const parsed = new URL(url);
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
        throw new Error('Invalid protocol');
      }
    } catch {
      setError('Supporting document links must start with https:// or http://.');
      return;
    }
    setDocuments((prev) => [...prev, { id: makeLocalId('doc'), label, url }]);
    setDocLabel('');
    setDocUrl('');
  };

  const effectiveRate = currency === 'LKR' ? 1 : Number(exchangeRateToLkr);

  const buildPayload = (): SaveShipmentPayload => {
    const linkedPo = purchaseOrders.find((p) => p.id === purchaseOrderId);
    const resolvedSupName = selectedSupplier?.companyName || editingShipment?.supplierName || '';
    return {
      ...(editingShipment
        ? { shipmentId: editingShipment.id, expectedRevision: editingShipment.revision }
        : { requestKey }),
      shipmentReference: shipmentReference.trim(),
      supplierId,
      supplierName: resolvedSupName,
      ...(purchaseOrderId
        ? {
            purchaseOrderId,
            purchaseOrderNumber: linkedPo?.poNumber || editingShipment?.purchaseOrderNumber,
          }
        : {}),
      originCountry: originCountry.trim(),
      destinationWarehouse: destinationWarehouse.trim() || 'Matara Warehouse',
      shippingMethod,
      currency,
      exchangeRateToLkr: effectiveRate,
      shipmentDate,
      ...(estimatedArrivalDate ? { estimatedArrivalDate } : {}),
      ...(actualArrivalDate ? { actualArrivalDate } : {}),
      status,
      ...(notes.trim() ? { notes: notes.trim() } : {}),
      documents,
      items,
      expenses: expenses.map((e) => ({
        ...e,
        exchangeRateToLkr:
          e.currency === 'LKR'
            ? 1
            : e.exchangeRateToLkr > 0
              ? e.exchangeRateToLkr
              : e.currency === currency
                ? effectiveRate
                : 0,
      })),
    };
  };

  const handleServerPreview = async () => {
    setError(null);
    setNotice(null);
    if (!Number.isFinite(effectiveRate) || effectiveRate <= 0) {
      setError(`Enter a valid exchange rate to LKR for ${currency}.`);
      return;
    }
    setPreviewBusy(true);
    try {
      const payload = buildPayload();
      const res = await previewLandedCostApi({
        currency: payload.currency,
        exchangeRateToLkr: payload.exchangeRateToLkr,
        items: payload.items,
        expenses: payload.expenses,
      });
      setPreviewSnapshot(res.snapshot);
      setNotice('Calculated and reconciled on the server with exact-cent rounding.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Preview calculation failed.');
    } finally {
      setPreviewBusy(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    if (!supplierId) {
      setError('Select an existing supplier.');
      return;
    }
    if (!Number.isFinite(effectiveRate) || effectiveRate <= 0) {
      setError(`Enter a valid exchange rate to LKR for ${currency}.`);
      return;
    }
    setSaving(true);
    try {
      const payload = buildPayload();
      const res = editingShipment
        ? await updateShipmentApi(payload)
        : await createShipmentApi(payload);
      onSaved(res.shipment);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save shipment.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={(e) => void handleSave(e)} className="space-y-5">
      <div className="bg-white rounded-2xl border border-[#e6ebe6] p-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-extrabold text-[#171c18]">
            {editingShipment
              ? `Edit Shipment: ${editingShipment.shipmentReference} (Rev ${editingShipment.revision})`
              : 'Create New Import Shipment'}
          </h3>
          <p className="text-xs text-[#4a554a] mt-0.5">
            All rates, duties, and expenses must be explicitly entered by an authorized user. Saving does not modify product prices or warehouse stock.
          </p>
        </div>
        <button
          type="button"
          onClick={onCancel}
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#e6ebe6] text-xs font-bold text-[#4a554a] hover:bg-[#f5f7f5]"
        >
          <X className="w-4 h-4" /> Cancel
        </button>
      </div>

      {error && (
        <div className="rounded-xl bg-[#ffdad6]/50 border border-[#ba1a1a]/30 px-4 py-3 text-xs font-semibold text-[#ba1a1a] flex items-start gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}
      {notice && (
        <div className="rounded-xl bg-[#e8f5e9] border border-[#a5d6a7] px-4 py-3 text-xs font-semibold text-[#1b5e20] flex items-start gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{notice}</span>
        </div>
      )}

      {/* Shipment Details */}
      <div className="bg-white rounded-2xl border border-[#e6ebe6] p-5 space-y-4">
        <h4 className="text-xs font-extrabold uppercase tracking-wider text-[#1b5e20]">
          1. Shipment Details & Exchange Rate
        </h4>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
          <div>
            <label className="block font-bold text-[#4a554a] mb-1">Shipment Reference *</label>
            <input
              type="text"
              required
              disabled={Boolean(editingShipment)}
              value={shipmentReference}
              onChange={(e) => setShipmentReference(e.target.value)}
              placeholder="e.g. SHP-2026-KR-014"
              className="w-full rounded-lg border border-[#e6ebe6] bg-[#f5f7f5] px-3 py-2 font-mono disabled:opacity-70"
            />
          </div>
          <div>
            <label className="block font-bold text-[#4a554a] mb-1">Supplier (Existing ERP) *</label>
            <select
              required
              value={supplierId}
              onChange={(e) => handleSupplierChange(e.target.value)}
              className="w-full rounded-lg border border-[#e6ebe6] bg-[#f5f7f5] px-3 py-2"
            >
              <option value="">Select supplier…</option>
              {activeSuppliers.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.companyName} ({s.country})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block font-bold text-[#4a554a] mb-1">
              Linked Purchase Order (Optional)
            </label>
            <select
              value={purchaseOrderId}
              onChange={(e) => handlePoImport(e.target.value)}
              className="w-full rounded-lg border border-[#e6ebe6] bg-[#f5f7f5] px-3 py-2"
            >
              <option value="">No linked PO</option>
              {supplierPurchaseOrders.map((po) => (
                <option key={po.id} value={po.id}>
                  {po.poNumber} — {po.supplierName} ({po.status})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block font-bold text-[#4a554a] mb-1">Origin Country *</label>
            <input
              type="text"
              required
              value={originCountry}
              onChange={(e) => setOriginCountry(e.target.value)}
              placeholder="South Korea"
              className="w-full rounded-lg border border-[#e6ebe6] bg-[#f5f7f5] px-3 py-2"
            />
          </div>
          <div>
            <label className="block font-bold text-[#4a554a] mb-1">Destination Warehouse</label>
            <input
              type="text"
              value={destinationWarehouse}
              onChange={(e) => setDestinationWarehouse(e.target.value)}
              className="w-full rounded-lg border border-[#e6ebe6] bg-[#f5f7f5] px-3 py-2"
            />
          </div>
          <div>
            <label className="block font-bold text-[#4a554a] mb-1">Shipping Method</label>
            <select
              value={shippingMethod}
              onChange={(e) => setShippingMethod(e.target.value as LandedCostShippingMethod)}
              className="w-full rounded-lg border border-[#e6ebe6] bg-[#f5f7f5] px-3 py-2"
            >
              {Object.entries(SHIPPING_METHOD_LABELS).map(([k, label]) => (
                <option key={k} value={k}>
                  {label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block font-bold text-[#4a554a] mb-1">Base Currency *</label>
            <select
              value={currency}
              onChange={(e) => {
                const next = e.target.value;
                setCurrency(next);
                if (next === 'LKR') setExchangeRateToLkr('1');
                setPreviewSnapshot(null);
              }}
              className="w-full rounded-lg border border-[#e6ebe6] bg-[#f5f7f5] px-3 py-2 font-mono"
            >
              {SUPPORTED_SHIPMENT_CURRENCIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block font-bold text-[#4a554a] mb-1">
              Exchange Rate (1 {currency} → LKR) *
            </label>
            <input
              type="number"
              step="any"
              min="0.0001"
              required
              disabled={currency === 'LKR'}
              value={currency === 'LKR' ? '1' : exchangeRateToLkr}
              onChange={(e) => {
                setExchangeRateToLkr(e.target.value);
                setPreviewSnapshot(null);
              }}
              placeholder={currency === 'KRW' ? 'e.g. 0.22' : 'e.g. 305.50'}
              className="w-full rounded-lg border border-[#e6ebe6] bg-[#f5f7f5] px-3 py-2 font-mono disabled:opacity-70"
            />
          </div>
          <div>
            <label className="block font-bold text-[#4a554a] mb-1">Shipment Status</label>
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value as LandedCostShipmentStatus)}
              className="w-full rounded-lg border border-[#e6ebe6] bg-[#f5f7f5] px-3 py-2"
            >
              <option value="draft">Draft</option>
              <option value="in_transit">In Transit</option>
              <option value="customs_clearance">Customs Clearance</option>
              <option value="received">Received</option>
            </select>
          </div>

          <div>
            <label className="block font-bold text-[#4a554a] mb-1">Shipment Date *</label>
            <input
              type="date"
              required
              value={shipmentDate}
              onChange={(e) => setShipmentDate(e.target.value)}
              className="w-full rounded-lg border border-[#e6ebe6] bg-[#f5f7f5] px-3 py-2"
            />
          </div>
          <div>
            <label className="block font-bold text-[#4a554a] mb-1">Estimated Arrival</label>
            <input
              type="date"
              value={estimatedArrivalDate}
              onChange={(e) => setEstimatedArrivalDate(e.target.value)}
              className="w-full rounded-lg border border-[#e6ebe6] bg-[#f5f7f5] px-3 py-2"
            />
          </div>
          <div>
            <label className="block font-bold text-[#4a554a] mb-1">Actual Arrival</label>
            <input
              type="date"
              value={actualArrivalDate}
              onChange={(e) => setActualArrivalDate(e.target.value)}
              className="w-full rounded-lg border border-[#e6ebe6] bg-[#f5f7f5] px-3 py-2"
            />
          </div>
        </div>
      </div>

      {/* Product Lines */}
      <div className="bg-white rounded-2xl border border-[#e6ebe6] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="text-xs font-extrabold uppercase tracking-wider text-[#1b5e20]">
            2. Shipment Products ({items.length})
          </h4>
          <span className="text-[11px] text-[#717a6d]">
            Add weight (kg) and volume (CBM) per unit to enable weight/volume allocation.
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 items-end bg-[#f5f7f5] p-3 rounded-xl border border-[#e6ebe6]">
          <div className="md:col-span-5">
            <label className="block text-[10px] font-bold uppercase text-[#4a554a] mb-1">
              Select Existing Product
            </label>
            <select
              value={pickerProductId}
              onChange={(e) => {
                setPickerProductId(e.target.value);
                setPickerVariantId('');
              }}
              className="w-full rounded-lg border border-[#e6ebe6] bg-white px-3 py-2 text-xs"
            >
              <option value="">Choose product…</option>
              {products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.sku} — {p.name}
                </option>
              ))}
            </select>
          </div>
          <div className="md:col-span-4">
            <label className="block text-[10px] font-bold uppercase text-[#4a554a] mb-1">
              Variation (Optional)
            </label>
            <select
              value={pickerVariantId}
              disabled={!pickerProduct || !pickerProduct.variants?.length}
              onChange={(e) => setPickerVariantId(e.target.value)}
              className="w-full rounded-lg border border-[#e6ebe6] bg-white px-3 py-2 text-xs disabled:opacity-50"
            >
              <option value="">Default / Standard</option>
              {(pickerProduct?.variants || []).map((v) => (
                <option key={v.id} value={v.id}>
                  {v.label} {v.sku ? `(${v.sku})` : ''}
                </option>
              ))}
            </select>
          </div>
          <div className="md:col-span-3">
            <button
              type="button"
              onClick={handleAddProduct}
              className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-[#1b5e20] hover:bg-[#388e3c] text-white text-xs font-bold"
            >
              <Plus className="w-4 h-4" /> Add Product
            </button>
          </div>
        </div>

        {items.length === 0 ? (
          <p className="text-xs text-[#717a6d] text-center py-6 border border-dashed border-[#e6ebe6] rounded-xl">
            No products added yet. Select products above or link a Purchase Order to pre-fill lines.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="bg-[#f5f7f5] text-[#4a554a] text-[10px] uppercase tracking-wider">
                  <th className="text-left p-2.5 border-b border-[#e6ebe6]">Product / SKU</th>
                  <th className="text-right p-2.5 border-b border-[#e6ebe6] w-24">Qty *</th>
                  <th className="text-right p-2.5 border-b border-[#e6ebe6] w-32">
                    Unit Price ({currency}) *
                  </th>
                  <th className="text-right p-2.5 border-b border-[#e6ebe6] w-28">
                    Weight/Unit (kg)
                  </th>
                  <th className="text-right p-2.5 border-b border-[#e6ebe6] w-28">
                    Volume/Unit (CBM)
                  </th>
                  <th className="text-right p-2.5 border-b border-[#e6ebe6] w-32">
                    Line Total (LKR)
                  </th>
                  <th className="p-2.5 border-b border-[#e6ebe6] w-10" />
                </tr>
              </thead>
              <tbody className="divide-y divide-[#e6ebe6]">
                {items.map((item) => {
                  const lineLkr =
                    Number.isFinite(effectiveRate) && effectiveRate > 0
                      ? item.quantity * item.unitPriceForeign * effectiveRate
                      : 0;
                  return (
                    <tr key={item.lineId}>
                      <td className="p-2.5">
                        <div className="font-bold text-[#171c18]">{item.productName}</div>
                        <div className="text-[10px] text-[#717a6d] font-mono">
                          {item.sku}
                          {item.variantLabel ? ` · ${item.variantLabel}` : ''}
                        </div>
                      </td>
                      <td className="p-2.5">
                        <input
                          type="number"
                          min="0.01"
                          step="any"
                          value={item.quantity}
                          onChange={(e) => updateItemField(item.lineId, 'quantity', e.target.value)}
                          className="w-full text-right rounded border border-[#e6ebe6] px-2 py-1 font-mono"
                        />
                      </td>
                      <td className="p-2.5">
                        <input
                          type="number"
                          min="0"
                          step="any"
                          value={item.unitPriceForeign}
                          onChange={(e) =>
                            updateItemField(item.lineId, 'unitPriceForeign', e.target.value)
                          }
                          className="w-full text-right rounded border border-[#e6ebe6] px-2 py-1 font-mono"
                        />
                      </td>
                      <td className="p-2.5">
                        <input
                          type="number"
                          min="0"
                          step="any"
                          placeholder="—"
                          value={item.unitWeightKg ?? ''}
                          onChange={(e) =>
                            updateItemField(item.lineId, 'unitWeightKg', e.target.value)
                          }
                          className="w-full text-right rounded border border-[#e6ebe6] px-2 py-1 font-mono"
                        />
                      </td>
                      <td className="p-2.5">
                        <input
                          type="number"
                          min="0"
                          step="any"
                          placeholder="—"
                          value={item.unitVolumeCbm ?? ''}
                          onChange={(e) =>
                            updateItemField(item.lineId, 'unitVolumeCbm', e.target.value)
                          }
                          className="w-full text-right rounded border border-[#e6ebe6] px-2 py-1 font-mono"
                        />
                      </td>
                      <td className="p-2.5 text-right font-mono font-semibold text-[#171c18]">
                        {formatLkr(lineLkr)}
                      </td>
                      <td className="p-2.5 text-center">
                        <button
                          type="button"
                          onClick={() => removeItem(item.lineId)}
                          className="p-1 rounded text-[#717a6d] hover:text-[#ba1a1a] hover:bg-[#ffdad6]/40"
                          aria-label="Remove product line"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Expense Lines */}
      <div className="bg-white rounded-2xl border border-[#e6ebe6] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="text-xs font-extrabold uppercase tracking-wider text-[#1b5e20]">
            3. Shipment Expenses & Allocation Rules ({expenses.length})
          </h4>
          <div className="flex items-center gap-2">
            <select
              value={expCategoryId}
              onChange={(e) => setExpCategoryId(e.target.value)}
              className="rounded-lg border border-[#e6ebe6] bg-[#f5f7f5] px-3 py-1.5 text-xs"
            >
              {(['international', 'import', 'local', 'custom'] as LandedCostExpenseGroup[]).map(
                (grp) => {
                  const groupCats = availableCategories.filter((c) => c.group === grp);
                  if (groupCats.length === 0) return null;
                  return (
                    <optgroup key={grp} label={EXPENSE_GROUP_LABELS[grp]}>
                      {groupCats.map((cat) => (
                        <option key={cat.id} value={cat.id}>
                          {cat.label}
                        </option>
                      ))}
                    </optgroup>
                  );
                }
              )}
            </select>
            <button
              type="button"
              onClick={handleAddExpense}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#1b5e20] hover:bg-[#388e3c] text-white text-xs font-bold"
            >
              <Plus className="w-3.5 h-3.5" /> Add Cost
            </button>
          </div>
        </div>

        {expenses.length === 0 ? (
          <p className="text-xs text-[#717a6d] text-center py-5 border border-dashed border-[#e6ebe6] rounded-xl">
            No freight, duty, tax, or local charges added yet. Select a category above to enter verified amounts.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="bg-[#f5f7f5] text-[#4a554a] text-[10px] uppercase tracking-wider">
                  <th className="text-left p-2.5 border-b border-[#e6ebe6]">Category / Group</th>
                  <th className="text-left p-2.5 border-b border-[#e6ebe6]">Description / Ref</th>
                  <th className="text-left p-2.5 border-b border-[#e6ebe6] w-24">Currency</th>
                  <th className="text-right p-2.5 border-b border-[#e6ebe6] w-24">Rate</th>
                  <th className="text-right p-2.5 border-b border-[#e6ebe6] w-28">Amount</th>
                  <th className="text-left p-2.5 border-b border-[#e6ebe6] w-44">Allocation Method</th>
                  <th className="text-right p-2.5 border-b border-[#e6ebe6] w-28">LKR Value</th>
                  <th className="p-2.5 border-b border-[#e6ebe6] w-10" />
                </tr>
              </thead>
              <tbody className="divide-y divide-[#e6ebe6]">
                {expenses.map((exp) => {
                  const rate =
                    exp.currency === 'LKR'
                      ? 1
                      : exp.exchangeRateToLkr > 0
                        ? exp.exchangeRateToLkr
                        : exp.currency === currency
                          ? effectiveRate
                          : 0;
                  const amountLkr =
                    Number.isFinite(rate) && rate > 0 ? exp.amountForeign * rate : 0;
                  return (
                    <tr key={exp.expenseId}>
                      <td className="p-2.5">
                        <div className="font-bold text-[#171c18]">{exp.categoryLabel}</div>
                        <div className="text-[10px] text-[#717a6d]">
                          {EXPENSE_GROUP_LABELS[exp.group]}
                        </div>
                      </td>
                      <td className="p-2.5 space-y-1">
                        <input
                          type="text"
                          value={exp.description}
                          placeholder="Invoice/note…"
                          onChange={(e) =>
                            updateExpense(exp.expenseId, { description: e.target.value })
                          }
                          className="w-full rounded border border-[#e6ebe6] px-2 py-1 text-[11px]"
                        />
                        <input
                          type="text"
                          value={exp.referenceNo || ''}
                          placeholder="Ref # (optional)"
                          onChange={(e) =>
                            updateExpense(exp.expenseId, { referenceNo: e.target.value })
                          }
                          className="w-full rounded border border-[#e6ebe6] px-2 py-1 text-[10px] font-mono"
                        />
                      </td>
                      <td className="p-2.5">
                        <select
                          value={exp.currency}
                          onChange={(e) => {
                            const nextCurr = e.target.value;
                            updateExpense(exp.expenseId, {
                              currency: nextCurr,
                              exchangeRateToLkr:
                                nextCurr === 'LKR'
                                  ? 1
                                  : nextCurr === currency
                                    ? effectiveRate
                                    : 0,
                            });
                          }}
                          className="w-full rounded border border-[#e6ebe6] px-1.5 py-1 font-mono text-[11px]"
                        >
                          {SUPPORTED_SHIPMENT_CURRENCIES.map((c) => (
                            <option key={c} value={c}>
                              {c}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="p-2.5">
                        <input
                          type="number"
                          step="any"
                          min="0"
                          disabled={exp.currency === 'LKR'}
                          value={exp.currency === 'LKR' ? 1 : exp.exchangeRateToLkr}
                          onChange={(e) =>
                            updateExpense(exp.expenseId, {
                              exchangeRateToLkr: Number(e.target.value),
                            })
                          }
                          className="w-full text-right rounded border border-[#e6ebe6] px-2 py-1 font-mono disabled:opacity-60"
                        />
                      </td>
                      <td className="p-2.5">
                        <input
                          type="number"
                          step="any"
                          min="0"
                          value={exp.amountForeign}
                          onChange={(e) =>
                            updateExpense(exp.expenseId, {
                              amountForeign: Number(e.target.value),
                            })
                          }
                          className="w-full text-right rounded border border-[#e6ebe6] px-2 py-1 font-mono"
                        />
                      </td>
                      <td className="p-2.5">
                        <select
                          value={exp.allocationMethod}
                          onChange={(e) =>
                            updateExpense(exp.expenseId, {
                              allocationMethod: e.target.value as LandedCostAllocationMethod,
                            })
                          }
                          className="w-full rounded border border-[#e6ebe6] px-2 py-1 text-[11px]"
                        >
                          {Object.entries(ALLOCATION_METHOD_LABELS).map(([k, lbl]) => (
                            <option key={k} value={k}>
                              {lbl}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="p-2.5 text-right font-mono font-semibold text-[#171c18]">
                        {formatLkr(amountLkr)}
                      </td>
                      <td className="p-2.5 text-center">
                        <button
                          type="button"
                          onClick={() => removeExpense(exp.expenseId)}
                          className="p-1 rounded text-[#717a6d] hover:text-[#ba1a1a] hover:bg-[#ffdad6]/40"
                          aria-label="Remove expense line"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Notes & Supporting Documents */}
      <div className="bg-white rounded-2xl border border-[#e6ebe6] p-5 grid grid-cols-1 md:grid-cols-2 gap-5">
        <div className="space-y-2">
          <h4 className="text-xs font-extrabold uppercase tracking-wider text-[#1b5e20]">
            4. Notes
          </h4>
          <textarea
            rows={4}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Record CusDec reference, BL/AWB details, forwarder remarks, or exchange rate verification notes…"
            className="w-full rounded-lg border border-[#e6ebe6] bg-[#f5f7f5] px-3 py-2 text-xs"
          />
        </div>
        <div className="space-y-2">
          <h4 className="text-xs font-extrabold uppercase tracking-wider text-[#1b5e20]">
            Supporting Document Links
          </h4>
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              value={docLabel}
              onChange={(e) => setDocLabel(e.target.value)}
              placeholder="Label (e.g. Bill of Lading)"
              className="flex-1 rounded-lg border border-[#e6ebe6] bg-[#f5f7f5] px-2.5 py-1.5 text-xs"
            />
            <input
              type="url"
              value={docUrl}
              onChange={(e) => setDocUrl(e.target.value)}
              placeholder="https://…"
              className="flex-1 rounded-lg border border-[#e6ebe6] bg-[#f5f7f5] px-2.5 py-1.5 text-xs"
            />
            <button
              type="button"
              onClick={handleAddDocument}
              className="inline-flex items-center justify-center gap-1 px-3 py-1.5 rounded-lg border border-[#1b5e20] text-[#1b5e20] text-xs font-bold hover:bg-[#e8f5e9]"
            >
              <Link2 className="w-3.5 h-3.5" /> Add
            </button>
          </div>
          {documents.length > 0 && (
            <ul className="space-y-1.5 pt-1">
              {documents.map((doc) => (
                <li
                  key={doc.id}
                  className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-lg bg-[#f5f7f5] border border-[#e6ebe6] text-xs"
                >
                  <a
                    href={doc.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 text-[#1b5e20] font-semibold hover:underline truncate"
                  >
                    <ExternalLink className="w-3 h-3 shrink-0" />
                    <span className="truncate">{doc.label}</span>
                  </a>
                  <button
                    type="button"
                    onClick={() => setDocuments((prev) => prev.filter((d) => d.id !== doc.id))}
                    className="text-[#717a6d] hover:text-[#ba1a1a]"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {/* Server Calculation Preview */}
      {previewSnapshot && (
        <div className="bg-[#e8f5e9]/60 rounded-2xl border border-[#a5d6a7] p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-xs font-extrabold uppercase tracking-wider text-[#1b5e20]">
              Server-Verified Landed Cost Preview
            </h4>
            <span className="text-[11px] font-semibold text-[#1b5e20]">
              Overhead Ratio: +{previewSnapshot.overheadRatioPercent.toFixed(2)}%
            </span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
            <div className="bg-white rounded-xl p-3 border border-[#e6ebe6]">
              <div className="text-[10px] uppercase font-bold text-[#717a6d]">Product Cost</div>
              <div className="font-mono font-extrabold text-[#171c18] mt-0.5">
                {formatLkr(previewSnapshot.totalProductPurchaseLkr)}
              </div>
            </div>
            <div className="bg-white rounded-xl p-3 border border-[#e6ebe6]">
              <div className="text-[10px] uppercase font-bold text-[#717a6d]">Intl + Import</div>
              <div className="font-mono font-extrabold text-[#171c18] mt-0.5">
                {formatLkr(
                  previewSnapshot.totalInternationalLkr + previewSnapshot.totalImportLkr
                )}
              </div>
            </div>
            <div className="bg-white rounded-xl p-3 border border-[#e6ebe6]">
              <div className="text-[10px] uppercase font-bold text-[#717a6d]">Local + Custom</div>
              <div className="font-mono font-extrabold text-[#171c18] mt-0.5">
                {formatLkr(previewSnapshot.totalLocalLkr + previewSnapshot.totalCustomLkr)}
              </div>
            </div>
            <div className="bg-[#1b5e20] rounded-xl p-3 text-white">
              <div className="text-[10px] uppercase font-bold text-[#a5d6a7]">Total Landed</div>
              <div className="font-mono font-extrabold mt-0.5">
                {formatLkr(previewSnapshot.totalLandedCostLkr)}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Actions */}
      <div className="flex flex-wrap justify-end gap-3">
        <button
          type="button"
          onClick={() => void handleServerPreview()}
          disabled={previewBusy || items.length === 0}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-[#1b5e20] bg-white text-[#1b5e20] hover:bg-[#e8f5e9] text-xs font-bold disabled:opacity-50"
        >
          <Calculator className="w-4 h-4" />
          {previewBusy ? 'Calculating…' : 'Calculate on Server (Preview)'}
        </button>
        <button
          type="submit"
          disabled={saving || items.length === 0}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#1b5e20] hover:bg-[#388e3c] text-white text-xs font-bold disabled:opacity-50 shadow-xs"
        >
          <Save className="w-4 h-4" />
          {saving ? 'Saving…' : editingShipment ? 'Save Shipment Changes' : 'Save Shipment'}
        </button>
      </div>
    </form>
  );
}
