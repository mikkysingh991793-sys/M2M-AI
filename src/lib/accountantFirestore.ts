import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  STANDARD_INDIAN_COA_TEMPLATE,
  buildSampleCompanyPack,
  getFinancialYearBounds,
  type AccountantAuditLog,
  type AccountantCompany,
  type AccountantUserRole,
  type BankStatementRecord,
  type BudgetLine,
  type FinancialYearRecord,
  type FixedAssetRecord,
  type InventoryItem,
  type LedgerAccount,
  type PartyRecord,
  type StockMovement,
  type VoucherRecord,
} from '../../shared/accountingCatalog';
import { db } from './firebase';
import { OperationType, handleFirestoreError } from './firestoreErrors';

const COL = {
  companies: 'acct_companies',
  financialYears: 'acct_financial_years',
  ledgers: 'acct_ledgers',
  vouchers: 'acct_vouchers',
  fixedAssets: 'acct_fixed_assets',
  bankStatements: 'acct_bank_statements',
  budgets: 'acct_budgets',
  auditLogs: 'acct_audit_logs',
  inventoryItems: 'acct_inventory_items',
  stockMovements: 'acct_stock_movements',
  parties: 'acct_parties',
} as const;

export function makeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now().toString(36)}_${rand}`;
}

export async function listUserCompanies(uid: string): Promise<AccountantCompany[]> {
  try {
    const q = query(collection(db, COL.companies), where('ownerUid', '==', uid), limit(50));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as AccountantCompany)
      .sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, COL.companies);
    return [];
  }
}

export async function loadCompanyData(uid: string, companyId: string): Promise<{
  financialYears: FinancialYearRecord[];
  ledgers: LedgerAccount[];
  vouchers: VoucherRecord[];
  fixedAssets: FixedAssetRecord[];
  bankStatements: BankStatementRecord[];
  budgets: BudgetLine[];
  auditLogs: AccountantAuditLog[];
  inventoryItems: InventoryItem[];
  stockMovements: StockMovement[];
  parties: PartyRecord[];
}> {
  const byOwnerAndCompany = (colName: string, maxRows: number) =>
    query(
      collection(db, colName),
      where('ownerUid', '==', uid),
      where('companyId', '==', companyId),
      limit(maxRows)
    );

  const safeList = async <T>(colName: string, maxRows: number): Promise<T[]> => {
    try {
      const snap = await getDocs(byOwnerAndCompany(colName, maxRows));
      return snap.docs.map((d) => d.data() as T);
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, colName);
      return [];
    }
  };

  const [
    financialYears,
    ledgers,
    vouchers,
    fixedAssets,
    bankStatements,
    budgets,
    auditLogs,
    inventoryItems,
    stockMovements,
    parties,
  ] = await Promise.all([
    safeList<FinancialYearRecord>(COL.financialYears, 100),
    safeList<LedgerAccount>(COL.ledgers, 500),
    safeList<VoucherRecord>(COL.vouchers, 500),
    safeList<FixedAssetRecord>(COL.fixedAssets, 200),
    safeList<BankStatementRecord>(COL.bankStatements, 100),
    safeList<BudgetLine>(COL.budgets, 100),
    safeList<AccountantAuditLog>(COL.auditLogs, 500),
    safeList<InventoryItem>(COL.inventoryItems, 500),
    safeList<StockMovement>(COL.stockMovements, 500),
    safeList<PartyRecord>(COL.parties, 500),
  ]);

  return {
    financialYears: financialYears.sort((a, b) => b.startDate.localeCompare(a.startDate)),
    ledgers: ledgers.sort((a, b) => a.code.localeCompare(b.code)),
    vouchers: vouchers.sort(
      (a, b) => b.date.localeCompare(a.date) || b.voucherNumber.localeCompare(a.voucherNumber)
    ),
    fixedAssets: fixedAssets.sort((a, b) => a.assetCode.localeCompare(b.assetCode)),
    bankStatements: bankStatements.sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    budgets,
    auditLogs: auditLogs.sort((a, b) => b.timestamp.localeCompare(a.timestamp)),
    inventoryItems: inventoryItems.sort((a, b) => a.sku.localeCompare(b.sku)),
    stockMovements: stockMovements.sort((a, b) => b.date.localeCompare(a.date)),
    parties: parties.sort((a, b) => a.name.localeCompare(b.name)),
  };
}

export async function writeAuditLog(params: {
  companyId: string;
  ownerUid: string;
  actorUid: string;
  actorEmail: string;
  actorRole?: AccountantUserRole;
  action: AccountantAuditLog['action'];
  entityType: string;
  entityId: string;
  summary: string;
  previousValue?: string;
  newValue?: string;
  approvalStatus?: string;
}): Promise<AccountantAuditLog> {
  const entry: AccountantAuditLog = {
    id: makeId('aud'),
    companyId: params.companyId,
    ownerUid: params.ownerUid,
    actorUid: params.actorUid,
    actorEmail: params.actorEmail,
    actorRole: params.actorRole || 'owner',
    action: params.action,
    entityType: params.entityType,
    entityId: params.entityId,
    summary: params.summary.slice(0, 950),
    previousValue: params.previousValue?.slice(0, 500),
    newValue: params.newValue?.slice(0, 500),
    approvalStatus: params.approvalStatus,
    timestamp: new Date().toISOString(),
  };
  try {
    await setDoc(doc(db, COL.auditLogs, entry.id), entry);
    return entry;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `${COL.auditLogs}/${entry.id}`);
  }
}

export async function createNewCompanyWithCoa(params: {
  ownerUid: string;
  ownerEmail: string;
  name: string;
  legalName?: string;
  gstin?: string;
  pan?: string;
  stateCode?: string;
  stateName?: string;
  currency?: AccountantCompany['currency'];
  framework?: AccountantCompany['framework'];
  fyStartMonth?: number;
}): Promise<AccountantCompany> {
  const now = new Date().toISOString();
  const id = makeId('acct_co');
  const fyStartMonth = params.fyStartMonth ?? 4;
  const nowDate = new Date();
  const startYear =
    fyStartMonth === 1
      ? nowDate.getUTCFullYear()
      : nowDate.getUTCMonth() + 1 >= fyStartMonth
      ? nowDate.getUTCFullYear()
      : nowDate.getUTCFullYear() - 1;
  const bounds = getFinancialYearBounds(startYear, fyStartMonth);

  const company: AccountantCompany = {
    id,
    ownerUid: params.ownerUid,
    memberUids: [params.ownerUid],
    rolesByUid: { [params.ownerUid]: 'owner' },
    name: params.name.trim(),
    legalName: (params.legalName || params.name).trim(),
    branchName: 'Head Office',
    gstin: (params.gstin || '').trim().toUpperCase(),
    pan: (params.pan || '').trim().toUpperCase(),
    cin: '',
    stateCode: (params.stateCode || '27').trim(),
    stateName: (params.stateName || 'Maharashtra').trim(),
    address: '',
    currency: params.currency || 'INR',
    framework: params.framework || 'IND_AS',
    fyStartMonth,
    fiscalYearLabel: bounds.label,
    isSample: false,
    materialityThresholdMinor: 5000000,
    createdAt: now,
    updatedAt: now,
  };

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, COL.companies, company.id), company);

    const fyDoc: FinancialYearRecord = {
      id: `${id}_fy_${startYear}`,
      companyId: id,
      ownerUid: params.ownerUid,
      label: bounds.label,
      startDate: bounds.startDate,
      endDate: bounds.endDate,
      locked: false,
      closed: false,
      createdAt: now,
      updatedAt: now,
    };
    batch.set(doc(db, COL.financialYears, fyDoc.id), fyDoc);

    for (const tpl of STANDARD_INDIAN_COA_TEMPLATE) {
      const led: LedgerAccount = {
        ...tpl,
        id: `${id}_led_${tpl.code}`,
        companyId: id,
        ownerUid: params.ownerUid,
        openingBalanceMinor: 0,
        createdAt: now,
        updatedAt: now,
      };
      batch.set(doc(db, COL.ledgers, led.id), led);
    }

    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `${COL.companies}/${company.id}`);
  }

  await writeAuditLog({
    companyId: company.id,
    ownerUid: params.ownerUid,
    actorUid: params.ownerUid,
    actorEmail: params.ownerEmail,
    action: 'company_created',
    entityType: 'company',
    entityId: company.id,
    summary: `Created company "${company.name}" with ${STANDARD_INDIAN_COA_TEMPLATE.length} standard Indian Chart of Accounts ledgers.`,
  });

  return company;
}

export async function seedSampleCompany(
  ownerUid: string,
  ownerEmail: string
): Promise<AccountantCompany> {
  const pack = buildSampleCompanyPack(ownerUid, ownerEmail);
  const companyRef = doc(db, COL.companies, pack.company.id);

  // Guard against overwriting an existing sample company (which would violate
  // createdAt immutability on acct_companies and posted voucher immutability on acct_vouchers).
  try {
    const existing = await getDoc(companyRef);
    if (existing.exists()) {
      return existing.data() as AccountantCompany;
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `${COL.companies}/${pack.company.id}`);
  }

  try {
    const batch = writeBatch(db);
    batch.set(companyRef, pack.company);
    for (const fy of pack.financialYears) {
      batch.set(doc(db, COL.financialYears, fy.id), fy);
    }
    for (const led of pack.ledgers) {
      batch.set(doc(db, COL.ledgers, led.id), led);
    }
    for (const v of pack.vouchers) {
      batch.set(doc(db, COL.vouchers, v.id), v);
    }
    for (const fa of pack.fixedAssets) {
      batch.set(doc(db, COL.fixedAssets, fa.id), fa);
    }
    for (const bs of pack.bankStatements) {
      batch.set(doc(db, COL.bankStatements, bs.id), bs);
    }
    for (const b of pack.budgets) {
      batch.set(doc(db, COL.budgets, b.id), b);
    }
    for (const inv of pack.inventoryItems) {
      batch.set(doc(db, COL.inventoryItems, inv.id), inv);
    }
    for (const sm of pack.stockMovements) {
      batch.set(doc(db, COL.stockMovements, sm.id), sm);
    }
    for (const pty of pack.parties) {
      batch.set(doc(db, COL.parties, pty.id), pty);
    }
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `${COL.companies}/${pack.company.id}`);
  }

  await writeAuditLog({
    companyId: pack.company.id,
    ownerUid,
    actorUid: ownerUid,
    actorEmail: ownerEmail,
    action: 'sample_loaded',
    entityType: 'company',
    entityId: pack.company.id,
    summary: 'Loaded clearly labeled sample company "Bharat Precision Engineering (Sample)" for exploration.',
  });
  return pack.company;
}

export async function saveCompany(company: AccountantCompany, actorEmail: string): Promise<void> {
  const updated = { ...company, updatedAt: new Date().toISOString() };
  try {
    await setDoc(doc(db, COL.companies, updated.id), updated);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `${COL.companies}/${updated.id}`);
  }
  await writeAuditLog({
    companyId: company.id,
    ownerUid: company.ownerUid,
    actorUid: company.ownerUid,
    actorEmail,
    action: 'company_updated',
    entityType: 'company',
    entityId: company.id,
    summary: `Updated settings for "${company.name}" (${company.framework}, ${company.currency}).`,
  });
}

export async function saveLedger(ledger: LedgerAccount, actorEmail: string, isNew: boolean): Promise<void> {
  const now = new Date().toISOString();
  const payload = { ...ledger, updatedAt: now, createdAt: ledger.createdAt || now };
  try {
    await setDoc(doc(db, COL.ledgers, payload.id), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `${COL.ledgers}/${payload.id}`);
  }
  await writeAuditLog({
    companyId: ledger.companyId,
    ownerUid: ledger.ownerUid,
    actorUid: ledger.ownerUid,
    actorEmail,
    action: isNew ? 'ledger_created' : 'ledger_updated',
    entityType: 'ledger',
    entityId: ledger.id,
    summary: `${isNew ? 'Created' : 'Updated'} ledger ${ledger.code} — ${ledger.name}.`,
  });
}

export async function saveVoucher(voucher: VoucherRecord, actorEmail: string, action: AccountantAuditLog['action']): Promise<void> {
  const now = new Date().toISOString();
  const payload = { ...voucher, updatedAt: now, createdAt: voucher.createdAt || now };
  try {
    await setDoc(doc(db, COL.vouchers, payload.id), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `${COL.vouchers}/${payload.id}`);
  }
  await writeAuditLog({
    companyId: voucher.companyId,
    ownerUid: voucher.ownerUid,
    actorUid: voucher.ownerUid,
    actorEmail,
    action,
    entityType: 'voucher',
    entityId: voucher.id,
    summary: `${voucher.voucherNumber} (${voucher.voucherType}) — ${voucher.narration.slice(0, 120)}`,
    approvalStatus: voucher.status,
  });
}

export async function deleteDraftVoucher(voucher: VoucherRecord): Promise<void> {
  if (voucher.status !== 'draft' && voucher.status !== 'rejected') {
    throw new Error('Only draft or rejected vouchers can be deleted. Posted vouchers require a reversal entry.');
  }
  try {
    await deleteDoc(doc(db, COL.vouchers, voucher.id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `${COL.vouchers}/${voucher.id}`);
  }
}

export async function reversePostedVoucher(
  original: VoucherRecord,
  actorUid: string,
  actorEmail: string,
  reason: string
): Promise<VoucherRecord> {
  const now = new Date().toISOString();
  const revId = makeId('v_rev');
  const revLines = original.lines.map((l, idx) => ({
    ...l,
    id: `${revId}_l_${idx}`,
    side: l.side === 'debit' ? ('credit' as const) : ('debit' as const),
  }));
  const reversal: VoucherRecord = {
    id: revId,
    companyId: original.companyId,
    ownerUid: original.ownerUid,
    voucherNumber: `REV-${original.voucherNumber}`,
    voucherType: 'reversal',
    date: now.slice(0, 10),
    fyLabel: original.fyLabel,
    partyName: original.partyName,
    gstTreatment: 'none',
    narration: `Reversal of ${original.voucherNumber}: ${reason || 'Authorized reversal entry'}`,
    lines: revLines,
    totalDebitMinor: original.totalCreditMinor,
    totalCreditMinor: original.totalDebitMinor,
    status: 'posted',
    source: 'reversal',
    reversalOfVoucherId: original.id,
    createdByUid: actorUid,
    createdByEmail: actorEmail,
    approvedByUid: actorUid,
    approvedByEmail: actorEmail,
    approvedAt: now,
    postedAt: now,
    isSample: original.isSample,
    createdAt: now,
    updatedAt: now,
  };

  try {
    await setDoc(doc(db, COL.vouchers, reversal.id), reversal);
    await updateDoc(doc(db, COL.vouchers, original.id), {
      status: 'reversed',
      reversedByVoucherId: reversal.id,
      updatedAt: now,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `${COL.vouchers}/${original.id}`);
  }

  await writeAuditLog({
    companyId: original.companyId,
    ownerUid: original.ownerUid,
    actorUid,
    actorEmail,
    action: 'voucher_reversed',
    entityType: 'voucher',
    entityId: original.id,
    summary: `Reversed posted voucher ${original.voucherNumber} via ${reversal.voucherNumber}. Reason: ${reason}`,
    previousValue: 'posted',
    newValue: 'reversed',
  });
  return reversal;
}

export async function saveFixedAsset(asset: FixedAssetRecord, actorEmail: string): Promise<void> {
  const now = new Date().toISOString();
  const payload = { ...asset, updatedAt: now, createdAt: asset.createdAt || now };
  try {
    await setDoc(doc(db, COL.fixedAssets, payload.id), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `${COL.fixedAssets}/${payload.id}`);
  }
  await writeAuditLog({
    companyId: asset.companyId,
    ownerUid: asset.ownerUid,
    actorUid: asset.ownerUid,
    actorEmail,
    action: asset.status === 'active' ? 'asset_created' : 'asset_disposed',
    entityType: 'fixed_asset',
    entityId: asset.id,
    summary: `${asset.assetCode} — ${asset.name} (${asset.status}).`,
  });
}

export async function saveBankStatement(stmt: BankStatementRecord, actorEmail: string, action: AccountantAuditLog['action']): Promise<void> {
  const now = new Date().toISOString();
  const payload = { ...stmt, updatedAt: now, createdAt: stmt.createdAt || now };
  try {
    await setDoc(doc(db, COL.bankStatements, payload.id), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `${COL.bankStatements}/${payload.id}`);
  }
  await writeAuditLog({
    companyId: stmt.companyId,
    ownerUid: stmt.ownerUid,
    actorUid: stmt.ownerUid,
    actorEmail,
    action,
    entityType: 'bank_statement',
    entityId: stmt.id,
    summary: `Bank statement "${stmt.fileName}" (${stmt.lines.length} lines).`,
  });
}

export async function saveFinancialYear(
  fy: FinancialYearRecord,
  actorEmail: string,
  action: AccountantAuditLog['action']
): Promise<void> {
  const now = new Date().toISOString();
  const payload = { ...fy, updatedAt: now, createdAt: fy.createdAt || now };
  try {
    await setDoc(doc(db, COL.financialYears, payload.id), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `${COL.financialYears}/${payload.id}`);
  }
  await writeAuditLog({
    companyId: fy.companyId,
    ownerUid: fy.ownerUid,
    actorUid: fy.ownerUid,
    actorEmail,
    action,
    entityType: 'financial_year',
    entityId: fy.id,
    summary: `Financial year ${fy.label} (${action}).`,
  });
}

export async function saveInventoryItem(
  item: InventoryItem,
  actorEmail: string,
  isNew: boolean
): Promise<void> {
  const now = new Date().toISOString();
  const payload: InventoryItem = { ...item, updatedAt: now, createdAt: item.createdAt || now };
  try {
    await setDoc(doc(db, COL.inventoryItems, payload.id), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `${COL.inventoryItems}/${payload.id}`);
  }
  await writeAuditLog({
    companyId: item.companyId,
    ownerUid: item.ownerUid,
    actorUid: item.ownerUid,
    actorEmail,
    action: isNew ? 'inventory_created' : 'inventory_updated',
    entityType: 'inventory_item',
    entityId: item.id,
    summary: `${isNew ? 'Created' : 'Updated'} SKU ${item.sku} — ${item.name} (${item.valuationMethod}).`,
  });
}

export async function recordStockMovement(
  movement: StockMovement,
  actorEmail: string
): Promise<void> {
  const now = new Date().toISOString();
  const payload: StockMovement = { ...movement, updatedAt: now, createdAt: movement.createdAt || now };
  try {
    await setDoc(doc(db, COL.stockMovements, payload.id), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `${COL.stockMovements}/${payload.id}`);
  }
  await writeAuditLog({
    companyId: movement.companyId,
    ownerUid: movement.ownerUid,
    actorUid: movement.ownerUid,
    actorEmail,
    action: 'stock_movement_recorded',
    entityType: 'stock_movement',
    entityId: movement.id,
    summary: `Stock ${movement.movementType.replace(/_/g, ' ')}: ${movement.quantity} × ${movement.sku} (${movement.warehouse}).`,
  });
}

export async function saveParty(
  party: PartyRecord,
  actorEmail: string,
  isNew: boolean
): Promise<void> {
  const now = new Date().toISOString();
  const payload: PartyRecord = { ...party, updatedAt: now, createdAt: party.createdAt || now };
  try {
    await setDoc(doc(db, COL.parties, payload.id), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `${COL.parties}/${payload.id}`);
  }
  await writeAuditLog({
    companyId: party.companyId,
    ownerUid: party.ownerUid,
    actorUid: party.ownerUid,
    actorEmail,
    action: isNew ? 'party_created' : 'party_updated',
    entityType: party.partyType,
    entityId: party.id,
    summary: `${isNew ? 'Added' : 'Updated'} ${party.partyType} "${party.name}".`,
  });
}
