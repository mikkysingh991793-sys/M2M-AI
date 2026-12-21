import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  BookMarked,
  Check,
  Copy,
  Download,
  Package,
  Plus,
  Users,
} from 'lucide-react';
import {
  type AccountantCompany,
  type FixedAssetRecord,
  type InventoryItem,
  type LedgerAccount,
  type PartyRecord,
  type StockMovement,
  type StockMovementType,
  type ValuationMethod,
  type VoucherRecord,
} from '../../../shared/accountingCatalog';
import {
  ACCOUNTING_BOOKS_META,
  computeAgeing,
  computeBreakEvenAnalysis,
  computeChangesInEquity,
  computeDepreciationSchedule,
  computeFundFlowStatement,
  computeInventoryValuation,
  computePartyStatements,
  formatMoney,
  fromMinor,
  toMinor,
  type AccountingBookId,
  type BalanceSheetReport,
  type CashFlowReport,
  type TradingAndPnLReport,
} from '../../../shared/accountingEngine';
import { exportRowsToCsv } from '../../lib/accountantExports';
import { makeId } from '../../lib/accountantFirestore';
import { LedgerView } from './AccountantReports';
import { MoneyText, SectionHeader, StatCell } from './AccountantShared';

const MOVEMENT_LABELS: Record<StockMovementType, string> = {
  in_purchase: 'Stock In — Purchase',
  out_sale: 'Stock Out — Sale / Dispatch',
  damaged: 'Damaged / Write-off',
  adjustment_in: 'Adjustment In',
  adjustment_out: 'Adjustment Out',
  bom_consume: 'Manufacturing Consume (BOM)',
  bom_produce: 'Manufacturing Output (BOM)',
};

export function InventoryView({
  company,
  fyLabel,
  items,
  movements,
  onSaveItem,
  onRecordMovement,
}: {
  company: AccountantCompany;
  fyLabel: string;
  items: InventoryItem[];
  movements: StockMovement[];
  onSaveItem: (item: InventoryItem, isNew: boolean) => Promise<void>;
  onRecordMovement: (movement: StockMovement) => Promise<void>;
}) {
  const valuation = useMemo(() => computeInventoryValuation(items, movements), [items, movements]);
  const [showAddItem, setShowAddItem] = useState(false);
  const [showAddMove, setShowAddMove] = useState(false);
  const [search, setSearch] = useState('');

  // New SKU state
  const [sku, setSku] = useState('');
  const [barcode, setBarcode] = useState('');
  const [name, setName] = useState('');
  const [category, setCategory] = useState('Raw Material');
  const [warehouse, setWarehouse] = useState('Main Warehouse');
  const [unit, setUnit] = useState('PCS');
  const [hsnSac, setHsnSac] = useState('');
  const [gstRate, setGstRate] = useState('18');
  const [valMethod, setValMethod] = useState<ValuationMethod>('FIFO');
  const [openingQty, setOpeningQty] = useState('0');
  const [openingCost, setOpeningCost] = useState('0');
  const [sellingPrice, setSellingPrice] = useState('0');
  const [reorderLevel, setReorderLevel] = useState('10');
  const [batchNumber, setBatchNumber] = useState('');
  const [expiryDate, setExpiryDate] = useState('');

  // New movement state
  const [moveItemId, setMoveItemId] = useState(items[0]?.id || '');
  const [moveType, setMoveType] = useState<StockMovementType>('in_purchase');
  const [moveQty, setMoveQty] = useState('1');
  const [moveCost, setMoveCost] = useState('');
  const [moveRef, setMoveRef] = useState('');
  const [moveParty, setMoveParty] = useState('');
  const [moveDate, setMoveDate] = useState(new Date().toISOString().slice(0, 10));
  const [moveNotes, setMoveNotes] = useState('');

  const filteredRows = valuation.rows.filter(
    (r) =>
      !search.trim() ||
      r.name.toLowerCase().includes(search.toLowerCase()) ||
      r.sku.toLowerCase().includes(search.toLowerCase()) ||
      r.warehouse.toLowerCase().includes(search.toLowerCase())
  );

  const handleCreateItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sku.trim() || !name.trim()) return;
    const now = new Date().toISOString();
    await onSaveItem(
      {
        id: makeId('inv'),
        companyId: company.id,
        ownerUid: company.ownerUid,
        sku: sku.trim().toUpperCase(),
        barcode: barcode.trim() || undefined,
        name: name.trim(),
        category: category.trim() || 'General',
        warehouse: warehouse.trim() || 'Main Warehouse',
        unit: unit.trim().toUpperCase() || 'PCS',
        hsnSac: hsnSac.trim() || undefined,
        gstRate: Number(gstRate) || 18,
        valuationMethod: valMethod,
        openingQty: Math.max(0, Number(openingQty) || 0),
        openingUnitCostMinor: Math.max(0, toMinor(openingCost)),
        sellingPriceMinor: Math.max(0, toMinor(sellingPrice)),
        reorderLevel: Math.max(0, Number(reorderLevel) || 0),
        batchNumber: batchNumber.trim() || undefined,
        expiryDate: expiryDate || undefined,
        active: true,
        createdAt: now,
        updatedAt: now,
      },
      true
    );
    setSku('');
    setBarcode('');
    setName('');
    setOpeningQty('0');
    setOpeningCost('0');
    setSellingPrice('0');
    setShowAddItem(false);
  };

  const handleCreateMovement = async (e: React.FormEvent) => {
    e.preventDefault();
    const target = items.find((i) => i.id === moveItemId) || items[0];
    const qty = Number(moveQty);
    if (!target || !Number.isFinite(qty) || qty <= 0) return;
    const now = new Date().toISOString();
    await onRecordMovement({
      id: makeId('sm'),
      companyId: company.id,
      ownerUid: company.ownerUid,
      itemId: target.id,
      sku: target.sku,
      itemName: target.name,
      date: moveDate,
      fyLabel,
      movementType: moveType,
      quantity: qty,
      unitCostMinor: moveCost ? Math.max(0, toMinor(moveCost)) : target.openingUnitCostMinor,
      warehouse: target.warehouse,
      referenceNumber: moveRef.trim() || undefined,
      partyName: moveParty.trim() || undefined,
      notes: moveNotes.trim() || undefined,
      createdAt: now,
      updatedAt: now,
    });
    setMoveQty('1');
    setMoveRef('');
    setMoveParty('');
    setMoveNotes('');
    setShowAddMove(false);
  };

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Inventory & Stock Accounting"
        subtitle="Multi-warehouse SKUs, FIFO & Weighted Average Cost (WAC) valuation, batch/expiry tracking, BOM & reorder alerts"
        actions={
          <>
            <button
              type="button"
              onClick={() =>
                exportRowsToCsv(
                  `Stock_Register_${fyLabel}.csv`,
                  ['SKU', 'Item', 'Category', 'Warehouse', 'Method', 'Qty', 'Unit', 'Unit Cost', 'FIFO Value', 'WAC Value', 'Book Value', 'Below Reorder'],
                  valuation.rows.map((r) => [
                    r.sku,
                    r.name,
                    r.category,
                    r.warehouse,
                    r.valuationMethod,
                    r.qtyOnHand,
                    r.unit,
                    fromMinor(r.effectiveUnitCostMinor),
                    fromMinor(r.fifoValueMinor),
                    fromMinor(r.wacValueMinor),
                    fromMinor(r.bookValueMinor),
                    r.belowReorder ? 'YES' : 'NO',
                  ])
                )
              }
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <Download className="h-3.5 w-3.5" /> Export CSV
            </button>
            <button
              type="button"
              disabled={items.length === 0}
              onClick={() => {
                setMoveItemId(items[0]?.id || '');
                setShowAddMove((s) => !s);
                setShowAddItem(false);
              }}
              className="inline-flex items-center gap-1.5 rounded-md border border-cyan-600/50 bg-cyan-50 dark:bg-cyan-950/40 px-3 py-1.5 text-xs font-medium text-cyan-800 dark:text-cyan-300 hover:bg-cyan-100 dark:hover:bg-cyan-900/50 disabled:opacity-50"
            >
              <ArrowUpRight className="h-3.5 w-3.5" /> Record Stock Move
            </button>
            <button
              type="button"
              onClick={() => {
                setShowAddItem((s) => !s);
                setShowAddMove(false);
              }}
              className="inline-flex items-center gap-1.5 rounded-md bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-500"
            >
              <Plus className="h-3.5 w-3.5" /> Add SKU
            </button>
          </>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCell
          label="Closing Stock (Selected Method)"
          value={<MoneyText minor={valuation.totalBookValueMinor} currency={company.currency} compact />}
          meta={`${items.length} active SKUs`}
        />
        <StatCell
          label="FIFO Valuation"
          value={<MoneyText minor={valuation.totalFifoValueMinor} currency={company.currency} compact />}
          meta="First-In, First-Out layers"
        />
        <StatCell
          label="WAC Valuation"
          value={<MoneyText minor={valuation.totalWacValueMinor} currency={company.currency} compact />}
          meta="Weighted Average Cost"
        />
        <StatCell
          label="Stock Alerts"
          value={`${valuation.reorderAlertCount + valuation.expiringSoonCount}`}
          meta={`${valuation.reorderAlertCount} low stock · ${valuation.expiringSoonCount} expiring ≤60d · ${valuation.totalDamagedUnits} damaged`}
        />
      </div>

      {showAddItem && (
        <form onSubmit={handleCreateItem} className="rounded-lg border border-indigo-200 dark:border-indigo-900/60 bg-white dark:bg-slate-900/80 p-4 grid gap-3 sm:grid-cols-3 text-xs">
          <input required placeholder="SKU Code (e.g. RM-SS304)" value={sku} onChange={(e) => setSku(e.target.value)} className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 text-sm font-mono" />
          <input required placeholder="Product / Material Name" value={name} onChange={(e) => setName(e.target.value)} className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 text-sm" />
          <input placeholder="Barcode (optional)" value={barcode} onChange={(e) => setBarcode(e.target.value)} className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 text-sm font-mono" />
          <input placeholder="Category" value={category} onChange={(e) => setCategory(e.target.value)} className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 text-sm" />
          <input placeholder="Warehouse" value={warehouse} onChange={(e) => setWarehouse(e.target.value)} className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 text-sm" />
          <div className="flex gap-2">
            <input placeholder="Unit (KG/PCS)" value={unit} onChange={(e) => setUnit(e.target.value)} className="w-1/2 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 text-sm" />
            <select value={valMethod} onChange={(e) => setValMethod(e.target.value as ValuationMethod)} className="w-1/2 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-2 text-sm">
              <option value="FIFO">FIFO</option>
              <option value="WAC">WAC</option>
            </select>
          </div>
          <input type="number" step="any" placeholder="Opening Qty" value={openingQty} onChange={(e) => setOpeningQty(e.target.value)} className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 text-sm font-mono" />
          <input type="number" step="0.01" placeholder="Opening Unit Cost" value={openingCost} onChange={(e) => setOpeningCost(e.target.value)} className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 text-sm font-mono" />
          <input type="number" step="0.01" placeholder="Selling Price / Unit" value={sellingPrice} onChange={(e) => setSellingPrice(e.target.value)} className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 text-sm font-mono" />
          <input type="number" placeholder="Reorder Level" value={reorderLevel} onChange={(e) => setReorderLevel(e.target.value)} className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 text-sm font-mono" />
          <input placeholder="HSN/SAC & Batch (opt)" value={batchNumber} onChange={(e) => setBatchNumber(e.target.value)} className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 text-sm" />
          <div className="flex gap-2">
            <input placeholder="HSN/SAC" value={hsnSac} onChange={(e) => setHsnSac(e.target.value)} className="w-1/2 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-2 text-sm" />
            <input type="number" placeholder="GST %" value={gstRate} onChange={(e) => setGstRate(e.target.value)} className="w-1/2 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-2 text-sm" />
          </div>
          <label className="space-y-0.5 text-[11px] text-slate-500">
            Expiry Date (optional)
            <input type="date" value={expiryDate} onChange={(e) => setExpiryDate(e.target.value)} className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-sm text-slate-900 dark:text-slate-100" />
          </label>
          <div className="sm:col-span-2 flex items-end justify-end gap-2">
            <button type="button" onClick={() => setShowAddItem(false)} className="px-3 py-2 text-xs rounded border border-slate-300 dark:border-slate-700">Cancel</button>
            <button type="submit" className="px-4 py-2 text-xs rounded bg-indigo-600 text-white font-medium">Save SKU</button>
          </div>
        </form>
      )}

      {showAddMove && (
        <form onSubmit={handleCreateMovement} className="rounded-lg border border-cyan-200 dark:border-cyan-900/60 bg-white dark:bg-slate-900/80 p-4 grid gap-3 sm:grid-cols-3 text-xs">
          <select value={moveItemId} onChange={(e) => setMoveItemId(e.target.value)} className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 text-sm">
            {items.map((i) => <option key={i.id} value={i.id}>{i.sku} — {i.name}</option>)}
          </select>
          <select value={moveType} onChange={(e) => setMoveType(e.target.value as StockMovementType)} className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 text-sm">
            {Object.entries(MOVEMENT_LABELS).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
          </select>
          <input type="date" value={moveDate} onChange={(e) => setMoveDate(e.target.value)} className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 text-sm" />
          <input required type="number" step="any" min="0.01" placeholder="Quantity" value={moveQty} onChange={(e) => setMoveQty(e.target.value)} className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 text-sm font-mono" />
          <input type="number" step="0.01" placeholder="Unit Cost (for Inflow)" value={moveCost} onChange={(e) => setMoveCost(e.target.value)} className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 text-sm font-mono" />
          <input placeholder="Ref / Invoice No." value={moveRef} onChange={(e) => setMoveRef(e.target.value)} className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 text-sm" />
          <input placeholder="Party Name (optional)" value={moveParty} onChange={(e) => setMoveParty(e.target.value)} className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 text-sm" />
          <input placeholder="Notes" value={moveNotes} onChange={(e) => setMoveNotes(e.target.value)} className="sm:col-span-2 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 text-sm" />
          <div className="sm:col-span-3 flex justify-end gap-2">
            <button type="button" onClick={() => setShowAddMove(false)} className="px-3 py-2 text-xs rounded border border-slate-300 dark:border-slate-700">Cancel</button>
            <button type="submit" className="px-4 py-2 text-xs rounded bg-cyan-600 text-white font-medium">Post Movement</button>
          </div>
        </form>
      )}

      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 overflow-hidden">
        <div className="p-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-800 dark:text-slate-200">
            <Package className="h-4 w-4 text-indigo-500" /> Stock Valuation Register
          </div>
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search SKU, item, or warehouse..."
            className="w-56 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1 text-xs"
          />
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-slate-500">
                <th className="py-2.5 px-3 text-left font-medium">SKU / Item</th>
                <th className="py-2.5 px-3 text-left font-medium">Warehouse</th>
                <th className="py-2.5 px-3 text-left font-medium">Method</th>
                <th className="py-2.5 px-3 text-right font-medium">Qty On Hand</th>
                <th className="py-2.5 px-3 text-right font-medium">Unit Cost</th>
                <th className="py-2.5 px-3 text-right font-medium">FIFO Value</th>
                <th className="py-2.5 px-3 text-right font-medium">WAC Value</th>
                <th className="py-2.5 px-3 text-right font-medium">Book Value</th>
                <th className="py-2.5 px-3 text-left font-medium">Alerts</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
              {filteredRows.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-8 text-center text-slate-500">
                    No inventory items yet. Click <strong>Add SKU</strong> to begin FIFO/WAC stock accounting.
                  </td>
                </tr>
              ) : (
                filteredRows.map((r) => (
                  <tr key={r.itemId} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="py-2.5 px-3">
                      <div className="font-medium text-slate-900 dark:text-slate-100">{r.name}</div>
                      <div className="font-mono text-[11px] text-slate-500">{r.sku} · {r.category}</div>
                    </td>
                    <td className="py-2.5 px-3 text-slate-600 dark:text-slate-300">{r.warehouse}</td>
                    <td className="py-2.5 px-3 font-mono text-[11px]">{r.valuationMethod}</td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                      {r.qtyOnHand.toLocaleString()} {r.unit}
                    </td>
                    <td className="py-2.5 px-3 text-right"><MoneyText minor={r.effectiveUnitCostMinor} currency={company.currency} /></td>
                    <td className="py-2.5 px-3 text-right"><MoneyText minor={r.fifoValueMinor} currency={company.currency} /></td>
                    <td className="py-2.5 px-3 text-right"><MoneyText minor={r.wacValueMinor} currency={company.currency} /></td>
                    <td className="py-2.5 px-3 text-right font-semibold"><MoneyText minor={r.bookValueMinor} currency={company.currency} /></td>
                    <td className="py-2.5 px-3 text-[11px]">
                      {r.belowReorder && <span className="text-amber-600 dark:text-amber-400 font-medium inline-flex items-center gap-1"><AlertTriangle className="h-3 w-3" /> Low Stock</span>}
                      {!r.belowReorder && r.expirySoon && <span className="text-rose-600 dark:text-rose-400 font-medium">Exp: {r.expiryDate}</span>}
                      {!r.belowReorder && !r.expirySoon && <span className="text-emerald-600 dark:text-emerald-400">Healthy</span>}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 p-4 space-y-2">
        <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Immutable Stock Movement Log ({movements.length})</h3>
        {movements.length === 0 ? (
          <div className="text-xs text-slate-500 py-2">No stock movements recorded yet.</div>
        ) : (
          <div className="max-h-60 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 text-xs">
            {movements.map((m) => {
              const isIn = m.movementType === 'in_purchase' || m.movementType === 'adjustment_in' || m.movementType === 'bom_produce';
              return (
                <div key={m.id} className="py-2 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    {isIn ? (
                      <ArrowDownLeft className="h-3.5 w-3.5 text-emerald-500 shrink-0" />
                    ) : (
                      <ArrowUpRight className="h-3.5 w-3.5 text-amber-500 shrink-0" />
                    )}
                    <span className="font-mono font-medium">{m.sku}</span>
                    <span className="text-slate-700 dark:text-slate-300">{MOVEMENT_LABELS[m.movementType]}</span>
                    {m.referenceNumber && <span className="text-slate-500">· Ref {m.referenceNumber}</span>}
                  </div>
                  <div className="font-mono tabular-nums text-[11px] text-slate-600 dark:text-slate-400">
                    {isIn ? '+' : '-'}{m.quantity} @ {formatMoney(m.unitCostMinor, company.currency)} · {m.date}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

export function PartiesView({
  company,
  fyLabel,
  partyType,
  parties,
  vouchers,
  onSaveParty,
}: {
  company: AccountantCompany;
  fyLabel: string;
  partyType: 'customer' | 'supplier';
  parties: PartyRecord[];
  vouchers: VoucherRecord[];
  onSaveParty: (party: PartyRecord, isNew: boolean) => Promise<void>;
}) {
  const isCust = partyType === 'customer';
  const statements = useMemo(
    () => computePartyStatements(parties, vouchers, partyType),
    [parties, vouchers, partyType]
  );
  const ageing = useMemo(
    () => computeAgeing(vouchers, isCust ? 'receivables' : 'payables', new Date().toISOString().slice(0, 10)),
    [vouchers, isCust]
  );

  const [showAdd, setShowAdd] = useState(false);
  const [name, setName] = useState('');
  const [gstin, setGstin] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [creditLimit, setCreditLimit] = useState('500000');
  const [terms, setTerms] = useState('30');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const totals = statements.reduce(
    (acc, r) => ({
      invoiced: acc.invoiced + r.invoicedMinor,
      settled: acc.settled + r.settledMinor,
      outstanding: acc.outstanding + r.outstandingMinor,
      overdue: acc.overdue + r.overdueMinor,
    }),
    { invoiced: 0, settled: 0, outstanding: 0, overdue: 0 }
  );

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    const now = new Date().toISOString();
    await onSaveParty(
      {
        id: makeId(isCust ? 'cust' : 'supp'),
        companyId: company.id,
        ownerUid: company.ownerUid,
        partyType,
        name: name.trim(),
        gstin: gstin.trim().toUpperCase() || undefined,
        email: email.trim() || undefined,
        phone: phone.trim() || undefined,
        creditLimitMinor: Math.max(0, toMinor(creditLimit)),
        paymentTermsDays: Math.min(365, Math.max(0, Number(terms) || 30)),
        openingBalanceMinor: 0,
        openingBalanceSide: isCust ? 'debit' : 'credit',
        active: true,
        createdAt: now,
        updatedAt: now,
      },
      true
    );
    setName('');
    setGstin('');
    setEmail('');
    setPhone('');
    setShowAdd(false);
  };

  const copyReminder = async (rowName: string, amountMinor: number, partyId: string) => {
    const msg = isCust
      ? `Friendly payment reminder from ${company.legalName || company.name}: Outstanding balance of ${formatMoney(amountMinor, company.currency)} is due. Kindly share payment confirmation at your convenience.`
      : `Payment schedule note to ${rowName} from ${company.legalName || company.name}: Tracked payable balance is ${formatMoney(amountMinor, company.currency)}.`;
    try {
      await navigator.clipboard.writeText(msg);
      setCopiedId(partyId);
      setTimeout(() => setCopiedId(null), 2000);
    } catch {
      // Ignore clipboard permission denials
    }
  };

  return (
    <div className="space-y-5">
      <SectionHeader
        title={isCust ? 'Customers & Accounts Receivable' : 'Suppliers & Accounts Payable'}
        subtitle={
          isCust
            ? 'Credit limits, invoice ageing, overdue alerts, collection tracking & payment reminders'
            : 'Vendor GSTINs, payment terms, payable ageing, credit limits & vendor payment planning'
        }
        actions={
          <>
            <button
              type="button"
              onClick={() =>
                exportRowsToCsv(
                  `${isCust ? 'Customers_AR' : 'Suppliers_AP'}_${fyLabel}.csv`,
                  ['Name', 'GSTIN', 'Terms (Days)', 'Credit Limit', 'Invoiced', 'Settled', 'Outstanding', 'Overdue'],
                  statements.map((r) => [
                    r.name,
                    r.gstin,
                    r.paymentTermsDays,
                    fromMinor(r.creditLimitMinor),
                    fromMinor(r.invoicedMinor),
                    fromMinor(r.settledMinor),
                    fromMinor(r.outstandingMinor),
                    fromMinor(r.overdueMinor),
                  ])
                )
              }
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <Download className="h-3.5 w-3.5" /> Export CSV
            </button>
            <button
              type="button"
              onClick={() => setShowAdd((s) => !s)}
              className="inline-flex items-center gap-1.5 rounded-md bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-500"
            >
              <Plus className="h-3.5 w-3.5" /> Add {isCust ? 'Customer' : 'Supplier'}
            </button>
          </>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCell label={`Active ${isCust ? 'Customers' : 'Suppliers'}`} value={statements.length} />
        <StatCell label="Total Invoiced" value={<MoneyText minor={totals.invoiced} currency={company.currency} compact />} />
        <StatCell label="Total Outstanding" value={<MoneyText minor={totals.outstanding} currency={company.currency} compact />} />
        <StatCell
          label="Overdue Balance"
          value={<MoneyText minor={totals.overdue} currency={company.currency} compact className={totals.overdue > 0 ? 'text-rose-600 dark:text-rose-400' : ''} />}
          meta={totals.overdue > 0 ? 'Action recommended' : 'All current'}
        />
      </div>

      {showAdd && (
        <form onSubmit={handleAdd} className="rounded-lg border border-indigo-200 dark:border-indigo-900/60 bg-white dark:bg-slate-900/80 p-4 grid gap-3 sm:grid-cols-3 text-xs">
          <input required placeholder={`${isCust ? 'Customer' : 'Supplier'} Legal Name`} value={name} onChange={(e) => setName(e.target.value)} className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 text-sm" />
          <input placeholder="GSTIN / Tax ID" value={gstin} onChange={(e) => setGstin(e.target.value.toUpperCase())} className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 text-sm font-mono" />
          <input type="email" placeholder="Email" value={email} onChange={(e) => setEmail(e.target.value)} className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 text-sm" />
          <input placeholder="Phone" value={phone} onChange={(e) => setPhone(e.target.value)} className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 text-sm" />
          <input type="number" step="0.01" placeholder="Credit Limit" value={creditLimit} onChange={(e) => setCreditLimit(e.target.value)} className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 text-sm font-mono" />
          <input type="number" placeholder="Payment Terms (Days)" value={terms} onChange={(e) => setTerms(e.target.value)} className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 text-sm font-mono" />
          <div className="sm:col-span-3 flex justify-end gap-2">
            <button type="button" onClick={() => setShowAdd(false)} className="px-3 py-2 text-xs rounded border border-slate-300 dark:border-slate-700">Cancel</button>
            <button type="submit" className="px-4 py-2 text-xs rounded bg-indigo-600 text-white font-medium">Save {isCust ? 'Customer' : 'Supplier'}</button>
          </div>
        </form>
      )}

      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 overflow-x-auto">
        <div className="p-3 border-b border-slate-200 dark:border-slate-800 flex items-center gap-2 text-xs font-semibold">
          <Users className="h-4 w-4 text-violet-500" /> {isCust ? 'Customer Accounts' : 'Supplier Accounts'}
        </div>
        <table className="w-full text-xs">
          <thead>
            <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-slate-500">
              <th className="py-2.5 px-3 text-left font-medium">Party / GSTIN</th>
              <th className="py-2.5 px-3 text-right font-medium">Terms</th>
              <th className="py-2.5 px-3 text-right font-medium">Credit Limit</th>
              <th className="py-2.5 px-3 text-right font-medium">Invoiced</th>
              <th className="py-2.5 px-3 text-right font-medium">Settled</th>
              <th className="py-2.5 px-3 text-right font-medium">Outstanding</th>
              <th className="py-2.5 px-3 text-right font-medium">Overdue</th>
              <th className="py-2.5 px-3 text-right font-medium">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
            {statements.length === 0 ? (
              <tr>
                <td colSpan={8} className="py-8 text-center text-slate-500">
                  No {isCust ? 'customers' : 'suppliers'} configured yet. Click <strong>Add {isCust ? 'Customer' : 'Supplier'}</strong> to track balances and credit limits.
                </td>
              </tr>
            ) : (
              statements.map((r) => (
                <tr key={r.partyId} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                  <td className="py-2.5 px-3">
                    <div className="font-medium text-slate-900 dark:text-slate-100">{r.name}</div>
                    <div className="font-mono text-[11px] text-slate-500">{r.gstin} {r.email ? `· ${r.email}` : ''}</div>
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono">{r.paymentTermsDays}d</td>
                  <td className="py-2.5 px-3 text-right">
                    <MoneyText minor={r.creditLimitMinor} currency={company.currency} />
                    {r.isOverCreditLimit && <div className="text-[10px] text-rose-600 font-medium">Limit exceeded</div>}
                  </td>
                  <td className="py-2.5 px-3 text-right"><MoneyText minor={r.invoicedMinor} currency={company.currency} /></td>
                  <td className="py-2.5 px-3 text-right"><MoneyText minor={r.settledMinor} currency={company.currency} /></td>
                  <td className="py-2.5 px-3 text-right font-semibold"><MoneyText minor={r.outstandingMinor} currency={company.currency} /></td>
                  <td className="py-2.5 px-3 text-right">
                    <MoneyText minor={r.overdueMinor} currency={company.currency} className={r.overdueMinor > 0 ? 'text-rose-600 dark:text-rose-400 font-semibold' : ''} />
                  </td>
                  <td className="py-2.5 px-3 text-right">
                    <button
                      type="button"
                      onClick={() => void copyReminder(r.name, r.outstandingMinor, r.partyId)}
                      className="inline-flex items-center gap-1 rounded border border-slate-300 dark:border-slate-700 px-2 py-1 text-[11px] hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      {copiedId === r.partyId ? <><Check className="h-3 w-3 text-emerald-500" /> Copied</> : <><Copy className="h-3 w-3" /> Reminder</>}
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 overflow-x-auto">
        <div className="p-3 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold">
          {isCust ? 'Receivables Ageing Schedule' : 'Payables Ageing Schedule'} (0–30 / 31–60 / 61–90 / 90+ Days)
        </div>
        <table className="w-full text-xs">
          <thead>
            <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-slate-500">
              <th className="py-2 px-3 text-left font-medium">Party</th>
              <th className="py-2 px-3 text-right font-medium">Invoices</th>
              <th className="py-2 px-3 text-right font-medium">0–30d</th>
              <th className="py-2 px-3 text-right font-medium">31–60d</th>
              <th className="py-2 px-3 text-right font-medium">61–90d</th>
              <th className="py-2 px-3 text-right font-medium">90+d</th>
              <th className="py-2 px-3 text-right font-medium">Total</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
            {ageing.map((a) => (
              <tr key={a.partyName}>
                <td className="py-2 px-3 font-medium">{a.partyName}</td>
                <td className="py-2 px-3 text-right font-mono">{a.invoiceCount}</td>
                <td className="py-2 px-3 text-right"><MoneyText minor={a.current0To30Minor} currency={company.currency} /></td>
                <td className="py-2 px-3 text-right"><MoneyText minor={a.days31To60Minor} currency={company.currency} /></td>
                <td className="py-2 px-3 text-right"><MoneyText minor={a.days61To90Minor} currency={company.currency} /></td>
                <td className="py-2 px-3 text-right"><MoneyText minor={a.days90PlusMinor} currency={company.currency} className={a.days90PlusMinor > 0 ? 'text-rose-600' : ''} /></td>
                <td className="py-2 px-3 text-right font-semibold"><MoneyText minor={a.totalMinor} currency={company.currency} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function AccountingBooksHubView({
  company,
  fyLabel,
  ledgers,
  vouchers,
  assets,
  inventoryItems,
  stockMovements,
}: {
  company: AccountantCompany;
  fyLabel: string;
  ledgers: LedgerAccount[];
  vouchers: VoucherRecord[];
  assets: FixedAssetRecord[];
  inventoryItems: InventoryItem[];
  stockMovements: StockMovement[];
}) {
  const [activeBook, setActiveBook] = useState<AccountingBookId>('general_ledger');
  const fyPosted = useMemo(
    () => vouchers.filter((v) => v.status === 'posted' && v.fyLabel === fyLabel),
    [vouchers, fyLabel]
  );

  const ledgerRows = useMemo(() => {
    const depRows = computeDepreciationSchedule(assets, fyLabel, company.fyStartMonth);
    const invRows = computeInventoryValuation(inventoryItems, stockMovements).rows;
    const cashLedgerIds = new Set(ledgers.filter((l) => l.code === '1001' || l.name.toLowerCase().includes('cash')).map((l) => l.id));
    const bankLedgerIds = new Set(ledgers.filter((l) => l.group === 'asset_cash_bank' && !cashLedgerIds.has(l.id)).map((l) => l.id));

    if (activeBook === 'fixed_asset_register') {
      return {
        headers: ['Code', 'Asset', 'Method', 'Cost', 'Annual Dep', 'Book NBV', 'IT WDV'],
        rows: depRows.map((d) => [d.assetCode, d.name, d.companiesActMethod, fromMinor(d.costMinor), fromMinor(d.companiesActAnnualDepMinor), fromMinor(d.companiesActNetBookMinor), fromMinor(d.incomeTaxWdvMinor)]),
      };
    }
    if (activeBook === 'stock_register') {
      return {
        headers: ['SKU', 'Item', 'Warehouse', 'Method', 'Qty', 'Unit Cost', 'Book Value'],
        rows: invRows.map((i) => [i.sku, i.name, i.warehouse, i.valuationMethod, `${i.qtyOnHand} ${i.unit}`, fromMinor(i.effectiveUnitCostMinor), fromMinor(i.bookValueMinor)]),
      };
    }

    const filtered = fyPosted.filter((v) => {
      switch (activeBook) {
        case 'cash_book': return v.voucherType === 'cash' || v.lines.some((l) => cashLedgerIds.has(l.ledgerId));
        case 'bank_book': return v.voucherType === 'bank' || v.lines.some((l) => bankLedgerIds.has(l.ledgerId));
        case 'purchase_book': return v.voucherType === 'purchase';
        case 'sales_book': return v.voucherType === 'sales';
        case 'purchase_return_book': return v.voucherType === 'purchase_return' || v.voucherType === 'debit_note';
        case 'sales_return_book': return v.voucherType === 'sales_return' || v.voucherType === 'credit_note';
        case 'bills_receivable': return v.voucherType === 'sales';
        case 'bills_payable': return v.voucherType === 'purchase';
        case 'debtors_ledger': return v.voucherType === 'sales' || v.voucherType === 'receipt';
        case 'creditors_ledger': return v.voucherType === 'purchase' || v.voucherType === 'payment';
        case 'expense_register': return v.lines.some((l) => {
          const led = ledgers.find((x) => x.id === l.ledgerId);
          return led?.group === 'expense_direct' || led?.group === 'expense_indirect' || led?.group === 'expense_tax';
        });
        case 'income_register': return v.lines.some((l) => {
          const led = ledgers.find((x) => x.id === l.ledgerId);
          return led?.group === 'income_revenue' || led?.group === 'income_other';
        });
        default: return true;
      }
    });

    return {
      headers: ['Date', 'Voucher #', 'Type', 'Party', 'Invoice / Ref', 'Narration', 'Amount'],
      rows: filtered.map((v) => [
        v.date,
        v.voucherNumber,
        v.voucherType.replace(/_/g, ' '),
        v.partyName || '—',
        v.invoiceNumber || '—',
        v.narration.slice(0, 70),
        fromMinor(v.totalDebitMinor),
      ]),
    };
  }, [activeBook, fyPosted, ledgers, assets, inventoryItems, stockMovements, fyLabel, company.fyStartMonth]);

  const activeMeta = ACCOUNTING_BOOKS_META.find((b) => b.id === activeBook)!;

  return (
    <div className="space-y-5">
      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 p-3 space-y-2">
        <div className="flex items-center justify-between gap-2 px-1">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-800 dark:text-slate-200">
            <BookMarked className="h-4 w-4 text-cyan-500" /> Complete 17 Accounting Books &amp; Registers
          </div>
          {activeBook !== 'general_ledger' && (
            <button
              type="button"
              onClick={() => exportRowsToCsv(`${activeBook}_${fyLabel}.csv`, ledgerRows.headers, ledgerRows.rows)}
              className="inline-flex items-center gap-1 rounded border border-slate-300 dark:border-slate-700 px-2.5 py-1 text-[11px] font-medium hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <Download className="h-3 w-3" /> Export CSV
            </button>
          )}
        </div>
        <div className="flex flex-wrap gap-1.5">
          {ACCOUNTING_BOOKS_META.map((b) => (
            <button
              key={b.id}
              type="button"
              onClick={() => setActiveBook(b.id)}
              className={`rounded-md px-2.5 py-1.5 text-[11px] font-medium transition-colors border ${
                activeBook === b.id
                  ? 'border-indigo-500 bg-indigo-600 text-white'
                  : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950/60 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              {b.label}
            </button>
          ))}
        </div>
      </div>

      {activeBook === 'general_ledger' ? (
        <LedgerView company={company} fyLabel={fyLabel} ledgers={ledgers} vouchers={vouchers} />
      ) : (
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800">
            <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">{activeMeta.label}</div>
            <div className="text-xs text-slate-500">{activeMeta.description} · {fyLabel} · {ledgerRows.rows.length} entries</div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-slate-500">
                  {ledgerRows.headers.map((h) => (
                    <th key={h} className="py-2 px-3 text-left font-medium">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                {ledgerRows.rows.length === 0 ? (
                  <tr>
                    <td colSpan={ledgerRows.headers.length} className="py-8 text-center text-slate-500">
                      No posted entries in {activeMeta.label} for {fyLabel}.
                    </td>
                  </tr>
                ) : (
                  ledgerRows.rows.map((r, i) => (
                    <tr key={i} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      {r.map((cell, ci) => (
                        <td key={ci} className={`py-2 px-3 ${typeof cell === 'number' ? 'font-mono tabular-nums' : 'text-slate-700 dark:text-slate-300'}`}>
                          {typeof cell === 'number' ? cell.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : cell}
                        </td>
                      ))}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

export function ExtendedStatementsPanel({
  company,
  fyLabel,
  pnl,
  bs,
  cf,
}: {
  company: AccountantCompany;
  fyLabel: string;
  pnl: TradingAndPnLReport;
  bs: BalanceSheetReport;
  cf: CashFlowReport;
}) {
  const fundFlow = useMemo(() => computeFundFlowStatement(pnl, bs, cf, fyLabel), [pnl, bs, cf, fyLabel]);
  const equity = useMemo(() => computeChangesInEquity(bs, pnl, cf, fyLabel), [bs, pnl, cf, fyLabel]);
  const breakEven = useMemo(() => computeBreakEvenAnalysis(pnl), [pnl]);

  return (
    <div className="grid gap-5 lg:grid-cols-3">
      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 p-4 space-y-3 text-xs">
        <div className="font-semibold text-sm text-slate-900 dark:text-slate-100">Fund Flow Statement ({fyLabel})</div>
        <div className="space-y-1.5">
          <div className="font-medium text-emerald-700 dark:text-emerald-400">Sources of Funds</div>
          {fundFlow.sources.map((s, i) => (
            <div key={i} className="flex justify-between gap-2">
              <span className="text-slate-600 dark:text-slate-400">{s.label}</span>
              <MoneyText minor={s.amountMinor} currency={company.currency} />
            </div>
          ))}
          <div className="flex justify-between font-semibold border-t border-slate-200 dark:border-slate-800 pt-1">
            <span>Total Sources</span>
            <MoneyText minor={fundFlow.totalSourcesMinor} currency={company.currency} />
          </div>
        </div>
        <div className="space-y-1.5 pt-1">
          <div className="font-medium text-rose-700 dark:text-rose-400">Applications / Uses</div>
          {fundFlow.uses.map((u, i) => (
            <div key={i} className="flex justify-between gap-2">
              <span className="text-slate-600 dark:text-slate-400">{u.label}</span>
              <MoneyText minor={u.amountMinor} currency={company.currency} />
            </div>
          ))}
          <div className="flex justify-between font-semibold border-t border-slate-200 dark:border-slate-800 pt-1">
            <span>Net Working Capital Change</span>
            <MoneyText minor={fundFlow.netWorkingCapitalChangeMinor} currency={company.currency} colorize />
          </div>
        </div>
      </div>

      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 p-4 space-y-2.5 text-xs">
        <div className="font-semibold text-sm text-slate-900 dark:text-slate-100">Statement of Changes in Equity</div>
        <div className="flex justify-between"><span className="text-slate-500">Opening Share Capital</span><MoneyText minor={equity.openingShareCapitalMinor} currency={company.currency} /></div>
        <div className="flex justify-between"><span className="text-slate-500">Opening Reserves &amp; Surplus</span><MoneyText minor={equity.openingReservesMinor} currency={company.currency} /></div>
        <div className="flex justify-between"><span className="text-slate-500">Opening Retained Earnings</span><MoneyText minor={equity.openingRetainedEarningsMinor} currency={company.currency} /></div>
        <div className="flex justify-between font-medium border-t border-slate-200 dark:border-slate-800 pt-1.5"><span>Opening Total Equity</span><MoneyText minor={equity.openingTotalEquityMinor} currency={company.currency} /></div>
        <div className="flex justify-between"><span className="text-slate-500">Capital Infusions / Drawings</span><MoneyText minor={equity.capitalInfusionsMinor} currency={company.currency} colorize /></div>
        <div className="flex justify-between"><span className="text-slate-500">Current Period Profit (PAT)</span><MoneyText minor={equity.currentPeriodProfitMinor} currency={company.currency} colorize /></div>
        <div className="flex justify-between font-semibold border-t border-slate-200 dark:border-slate-800 pt-1.5"><span>Closing Total Equity</span><MoneyText minor={equity.closingTotalEquityMinor} currency={company.currency} /></div>
      </div>

      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 p-4 space-y-2.5 text-xs">
        <div className="font-semibold text-sm text-slate-900 dark:text-slate-100">Break-Even Analysis</div>
        <div className="flex justify-between"><span className="text-slate-500">Net Revenue (Actual)</span><MoneyText minor={breakEven.revenueNetMinor} currency={company.currency} /></div>
        <div className="flex justify-between"><span className="text-slate-500">Variable Costs (COGS)</span><MoneyText minor={breakEven.variableCostsMinor} currency={company.currency} /></div>
        <div className="flex justify-between"><span className="text-slate-500">Fixed Operating Costs</span><MoneyText minor={breakEven.fixedCostsMinor} currency={company.currency} /></div>
        <div className="flex justify-between"><span className="text-slate-500">Contribution Margin %</span><span className="font-mono font-medium">{breakEven.contributionMarginPct.toFixed(1)}%</span></div>
        <div className="flex justify-between font-semibold border-t border-slate-200 dark:border-slate-800 pt-1.5"><span>Break-Even Revenue</span><MoneyText minor={breakEven.breakEvenRevenueMinor} currency={company.currency} /></div>
        <div className="flex justify-between"><span className="text-slate-500">Margin of Safety</span><MoneyText minor={breakEven.marginOfSafetyMinor} currency={company.currency} colorize /></div>
        <div className={`text-[11px] font-medium pt-1 ${breakEven.isProfitable ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'}`}>
          {breakEven.isProfitable ? 'Operating above break-even point.' : 'Below break-even or insufficient revenue data.'}
        </div>
      </div>
    </div>
  );
}
