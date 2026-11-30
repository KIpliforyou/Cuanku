import {
  openDB,
  type DBSchema,
  type IDBPDatabase,
  type IDBPObjectStore,
  type IDBPTransaction,
  type StoreNames,
} from "idb";
import type {
  BackupReminderDays,
  BudgetRecord,
  Category,
  DebtPaymentRecord,
  DebtRecord,
  ExchangeRateCache,
  ExchangeRateHistoryRecord,
  InvestmentPriceRecord,
  InvestmentRecord,
  InvestmentTradeRecord,
  RecurringDraft,
  RecurringRule,
  OvertimeEntry,
  TransactionRecord,
  TransferRecord,
  WalletRecord,
} from "./models";
import { getDueRecurringDates } from "./recurring";
import { getTokyoDateString, rateFromScaled } from "./exchange-rate";
import {
  debtPaymentSchema,
  debtSchema,
  investmentPriceSchema,
  investmentSchema,
  investmentTradeSchema,
  overtimeSchema,
} from "./validation";
import { calculateInvestmentHolding } from "./investments";

export const DATABASE_SCHEMA_VERSION = 11;

export interface CuankuDB extends DBSchema {
  wallets: { key: string; value: WalletRecord };
  transactions: { key: string; value: TransactionRecord };
  debts: { key: string; value: DebtRecord };
  debtPayments: { key: string; value: DebtPaymentRecord };
  investments: { key: string; value: InvestmentRecord };
  investmentTrades: { key: string; value: InvestmentTradeRecord };
  investmentPrices: { key: string; value: InvestmentPriceRecord };
  categories: { key: string; value: Category };
  budgets: { key: string; value: BudgetRecord };
  overtime: { key: string; value: OvertimeEntry };
  exchangeRate: { key: string; value: ExchangeRateCache };
  exchangeRateHistory: { key: string; value: ExchangeRateHistoryRecord };
  transfers: { key: string; value: TransferRecord };
  recurringRules: { key: string; value: RecurringRule };
  recurringDrafts: { key: string; value: RecurringDraft };
  meta: { key: string; value: unknown };
}

function isBackupReminderDays(value: unknown): value is BackupReminderDays {
  return value === 7 || value === 14 || value === 30;
}

export function applyCuankuMigrations(
  db: IDBPDatabase<CuankuDB>,
  oldVersion: number,
  transaction: IDBPTransaction<CuankuDB, StoreNames<CuankuDB>[], "versionchange">,
) {
  if (oldVersion < 1) {
    db.createObjectStore("wallets", { keyPath: "id" });
    db.createObjectStore("transactions", { keyPath: "id" });
    db.createObjectStore("categories", { keyPath: "id" });
    db.createObjectStore("exchangeRate", { keyPath: "id" });
    db.createObjectStore("meta");
  }
  if (oldVersion < 2) {
    db.createObjectStore("budgets", { keyPath: "id" });
  }
  if (oldVersion < 4) {
    db.createObjectStore("exchangeRateHistory", { keyPath: "id" });
  }
  if (oldVersion < 5) {
    db.createObjectStore("transfers", { keyPath: "id" });
  }
  if (oldVersion < 6) {
    db.createObjectStore("recurringRules", { keyPath: "id" });
    db.createObjectStore("recurringDrafts", { keyPath: "id" });
  }
  if (oldVersion < 7) {
    const budgetStore = transaction.objectStore("budgets");
    void budgetStore.getAll().then((budgets) => {
      for (const budget of budgets) {
        if (!Array.isArray(budget.alertThresholds)) {
          void budgetStore.put({ ...budget, alertThresholds: [80, 100] });
        }
      }
    });
  }
  if (oldVersion < 8) {
    const walletStore = transaction.objectStore("wallets");
    void walletStore.getAll().then((wallets) => {
      for (const wallet of wallets) {
        if (!wallet.kind) {
          void walletStore.put({ ...wallet, kind: "cash" });
        }
      }
    });
  }
  if (oldVersion < 9) {
    db.createObjectStore("debts", { keyPath: "id" });
    db.createObjectStore("debtPayments", { keyPath: "id" });
  }
  if (oldVersion < 10) {
    db.createObjectStore("investments", { keyPath: "id" });
    db.createObjectStore("investmentTrades", { keyPath: "id" });
    db.createObjectStore("investmentPrices", { keyPath: "id" });
  }
  if (oldVersion < 11) {
    db.createObjectStore("overtime", { keyPath: "id" });
  }
  if (oldVersion < DATABASE_SCHEMA_VERSION) {
    void transaction.objectStore("meta").put(DATABASE_SCHEMA_VERSION, "schemaVersion");
  }
}

let dbPromise: Promise<IDBPDatabase<CuankuDB>> | null = null;

export function getDb() {
  if (!dbPromise) {
    let activeDb: IDBPDatabase<CuankuDB> | null = null;
    let blockedTimeout: ReturnType<typeof setTimeout> | null = null;
    let settled = false;
    const opening = new Promise<IDBPDatabase<CuankuDB>>((resolve, reject) => {
      const request = openDB<CuankuDB>("cuanku", DATABASE_SCHEMA_VERSION, {
        upgrade(db, oldVersion, _newVersion, transaction) {
          applyCuankuMigrations(db, oldVersion, transaction);
        },
        blocked() {
          if (blockedTimeout) return;
          blockedTimeout = setTimeout(() => {
            if (settled) return;
            settled = true;
            dbPromise = null;
            reject(new Error(
              "Database lokal sedang dibuka oleh tab Cuanku lain. Tutup tab Cuanku lainnya, lalu coba lagi.",
            ));
          }, 8000);
        },
        blocking() {
          activeDb?.close();
          activeDb = null;
          dbPromise = null;
        },
        terminated() {
          activeDb = null;
          dbPromise = null;
        },
      });

      request.then(
        (db) => {
          if (blockedTimeout) clearTimeout(blockedTimeout);
          if (settled) {
            db.close();
            return;
          }
          settled = true;
          activeDb = db;
          resolve(db);
        },
        (error: unknown) => {
          if (blockedTimeout) clearTimeout(blockedTimeout);
          if (settled) return;
          settled = true;
          dbPromise = null;
          reject(error);
        },
      );
    });
    dbPromise = opening;
  }
  return dbPromise;
}

export async function getWallets() {
  return (await getDb()).getAll("wallets");
}
export async function putWallet(wallet: WalletRecord) {
  return (await getDb()).put("wallets", wallet);
}
export async function deleteWallet(id: string) {
  return (await getDb()).delete("wallets", id);
}

export async function getTransactions() {
  return (await getDb()).getAll("transactions");
}
export async function putTransaction(transaction: TransactionRecord) {
  return (await getDb()).put("transactions", transaction);
}
export async function getTransfers() {
  return (await getDb()).getAll("transfers");
}
export async function getBudgets() {
  return (await getDb()).getAll("budgets");
}
export async function putBudget(budget: BudgetRecord) {
  return (await getDb()).put("budgets", budget);
}
export async function deleteBudget(id: string) {
  return (await getDb()).delete("budgets", id);
}
export async function deleteTransaction(id: string) {
  return (await getDb()).delete("transactions", id);
}

export async function getOvertimeEntries() {
  const entries = await (await getDb()).getAll("overtime");
  return entries.sort((a, b) => a.date.localeCompare(b.date));
}
export async function saveOvertimeEntry(entry: OvertimeEntry) {
  const validated = overtimeSchema.parse(entry);
  return (await getDb()).put("overtime", validated);
}
export async function deleteOvertimeEntry(id: string) {
  return (await getDb()).delete("overtime", id);
}

export async function getDebts() {
  return (await getDb()).getAll("debts");
}

export async function getDebtPayments() {
  return (await getDb()).getAll("debtPayments");
}

async function validateDebtWallet<T extends StoreNames<CuankuDB>[]>(
  walletStore: IDBPObjectStore<CuankuDB, T, "wallets", "readwrite">,
  walletId: string | undefined,
  currency: DebtRecord["currency"],
) {
  if (!walletId) return;
  const wallet = await walletStore.get(walletId);
  if (!wallet || wallet.currency !== currency || wallet.kind === "credit") {
    throw new Error("Pilih dompet tunai dengan mata uang yang sama.");
  }
}

export async function saveDebt(debt: DebtRecord) {
  const parsed = debtSchema.safeParse(debt);
  if (!parsed.success) throw new Error("Periksa data utang/piutang sebelum menyimpan.");
  if (!debt.openingBalance && !debt.walletId) {
    throw new Error("Pilih dompet untuk mencatat perubahan saldo awal.");
  }
  if (debt.openingBalance && debt.walletId) {
    throw new Error("Saldo awal tidak boleh mengubah saldo dompet.");
  }

  const db = await getDb();
  const tx = db.transaction(["debts", "debtPayments", "wallets"], "readwrite");
  const [existing, payments] = await Promise.all([
    tx.objectStore("debts").get(debt.id),
    tx.objectStore("debtPayments").getAll(),
  ]);
  const relatedPayments = payments.filter((payment) => payment.debtId === debt.id);
  const paid = relatedPayments.reduce((total, payment) => total + payment.amount, 0);
  if (paid > debt.principal) {
    throw new Error("Nominal awal tidak boleh lebih kecil dari pembayaran yang sudah tercatat.");
  }
  if (
    existing &&
    relatedPayments.length > 0 &&
    (existing.direction !== debt.direction || existing.currency !== debt.currency)
  ) {
    throw new Error("Jenis dan mata uang tidak dapat diubah setelah pembayaran dicatat.");
  }
  if (!debt.openingBalance) {
    await validateDebtWallet(tx.objectStore("wallets"), debt.walletId, debt.currency);
  }
  await tx.objectStore("debts").put(debt);
  await tx.done;
}

export async function deleteDebt(id: string) {
  const db = await getDb();
  const tx = db.transaction(["debts", "debtPayments"], "readwrite");
  const payments = await tx.objectStore("debtPayments").getAll();
  await Promise.all([
    tx.objectStore("debts").delete(id),
    ...payments
      .filter((payment) => payment.debtId === id)
      .map((payment) => tx.objectStore("debtPayments").delete(payment.id)),
  ]);
  await tx.done;
}

export async function saveDebtPayment(payment: DebtPaymentRecord) {
  const parsed = debtPaymentSchema.safeParse(payment);
  if (!parsed.success) throw new Error("Periksa data pembayaran sebelum menyimpan.");

  const db = await getDb();
  const tx = db.transaction(["debts", "debtPayments", "wallets"], "readwrite");
  const [debt, payments, existingPayment] = await Promise.all([
    tx.objectStore("debts").get(payment.debtId),
    tx.objectStore("debtPayments").getAll(),
    tx.objectStore("debtPayments").get(payment.id),
  ]);
  if (!debt) {
    throw new Error("Catatan utang/piutang tidak ditemukan.");
  }
  if (existingPayment && existingPayment.debtId !== payment.debtId) {
    throw new Error("Pembayaran tidak dapat dipindahkan ke catatan lain.");
  }
  const paid = payments
    .filter((item) => item.debtId === debt.id && item.id !== payment.id)
    .reduce((total, item) => total + item.amount, 0);
  if (paid + payment.amount > debt.principal) {
    throw new Error("Pembayaran melebihi sisa saldo.");
  }
  await validateDebtWallet(tx.objectStore("wallets"), payment.walletId, debt.currency);
  await tx.objectStore("debtPayments").put(payment);
  await tx.done;
}

export async function deleteDebtPayment(id: string) {
  return (await getDb()).delete("debtPayments", id);
}

export async function getInvestments() {
  return (await getDb()).getAll("investments");
}

export async function getInvestmentTrades() {
  return (await getDb()).getAll("investmentTrades");
}

export async function getInvestmentPrices() {
  return (await getDb()).getAll("investmentPrices");
}

export async function saveInvestment(investment: InvestmentRecord) {
  const parsed = investmentSchema.safeParse(investment);
  if (!parsed.success) throw new Error("Periksa nama, jenis, dan mata uang aset sebelum menyimpan.");

  const db = await getDb();
  const tx = db.transaction(["investments", "investmentTrades", "investmentPrices"], "readwrite");
  const [existing, trades, prices] = await Promise.all([
    tx.objectStore("investments").get(investment.id),
    tx.objectStore("investmentTrades").getAll(),
    tx.objectStore("investmentPrices").getAll(),
  ]);
  if (
    existing &&
    existing.currency !== investment.currency &&
    (trades.some((trade) => trade.investmentId === investment.id) ||
      prices.some((price) => price.investmentId === investment.id))
  ) {
    throw new Error("Mata uang aset tidak dapat diubah setelah transaksi atau harga dicatat.");
  }
  await tx.objectStore("investments").put(investment);
  await tx.done;
}

export async function deleteInvestment(id: string) {
  const db = await getDb();
  const tx = db.transaction(["investments", "investmentTrades", "investmentPrices"], "readwrite");
  const [trades, prices] = await Promise.all([
    tx.objectStore("investmentTrades").getAll(),
    tx.objectStore("investmentPrices").getAll(),
  ]);
  await Promise.all([
    tx.objectStore("investments").delete(id),
    ...trades
      .filter((trade) => trade.investmentId === id)
      .map((trade) => tx.objectStore("investmentTrades").delete(trade.id)),
    ...prices
      .filter((price) => price.investmentId === id)
      .map((price) => tx.objectStore("investmentPrices").delete(price.id)),
  ]);
  await tx.done;
}

async function validateInvestmentWallet<T extends StoreNames<CuankuDB>[]>(
  walletStore: IDBPObjectStore<CuankuDB, T, "wallets", "readwrite">,
  walletId: string | undefined,
  currency: InvestmentRecord["currency"],
) {
  if (!walletId) return;
  const wallet = await walletStore.get(walletId);
  if (!wallet || wallet.currency !== currency || wallet.kind === "credit") {
    throw new Error("Pilih dompet tunai dengan mata uang yang sama.");
  }
}

export async function saveInvestmentTrade(trade: InvestmentTradeRecord) {
  const parsed = investmentTradeSchema.safeParse(trade);
  if (!parsed.success) throw new Error("Periksa data transaksi investasi sebelum menyimpan.");

  const db = await getDb();
  const tx = db.transaction(["investments", "investmentTrades", "wallets"], "readwrite");
  const [investment, trades, existing] = await Promise.all([
    tx.objectStore("investments").get(trade.investmentId),
    tx.objectStore("investmentTrades").getAll(),
    tx.objectStore("investmentTrades").get(trade.id),
  ]);
  if (!investment) throw new Error("Aset investasi tidak ditemukan.");
  if (existing && existing.investmentId !== trade.investmentId) {
    throw new Error("Transaksi tidak dapat dipindahkan ke aset lain.");
  }
  await validateInvestmentWallet(tx.objectStore("wallets"), trade.walletId, investment.currency);
  calculateInvestmentHolding(
    investment,
    [...trades.filter((item) => item.id !== trade.id), trade],
    [],
  );
  await tx.objectStore("investmentTrades").put(trade);
  await tx.done;
}

export async function deleteInvestmentTrade(id: string) {
  const db = await getDb();
  const tx = db.transaction(["investments", "investmentTrades"], "readwrite");
  const [trades] = await Promise.all([
    tx.objectStore("investmentTrades").getAll(),
  ]);
  const trade = trades.find((item) => item.id === id);
  if (!trade) {
    await tx.done;
    return;
  }
  const investment = await tx.objectStore("investments").get(trade.investmentId);
  if (investment) {
    calculateInvestmentHolding(
      investment,
      trades.filter((item) => item.id !== id),
      [],
    );
  }
  await tx.objectStore("investmentTrades").delete(id);
  await tx.done;
}

export async function saveInvestmentPrice(price: InvestmentPriceRecord) {
  const parsed = investmentPriceSchema.safeParse(price);
  if (!parsed.success) throw new Error("Periksa tanggal, harga, dan sumber harga sebelum menyimpan.");
  const db = await getDb();
  const tx = db.transaction(["investments", "investmentPrices"], "readwrite");
  const investment = await tx.objectStore("investments").get(price.investmentId);
  if (!investment) throw new Error("Aset investasi tidak ditemukan.");
  await tx.objectStore("investmentPrices").put(price);
  await tx.done;
}

export async function deleteInvestmentPrice(id: string) {
  return (await getDb()).delete("investmentPrices", id);
}

export async function getCategories() {
  return (await getDb()).getAll("categories");
}
export async function putCategories(categories: Category[]) {
  const db = await getDb();
  const tx = db.transaction("categories", "readwrite");
  await Promise.all(categories.map((category) => tx.store.put(category)));
  await tx.done;
}
export async function deleteCategory(id: string) {
  return (await getDb()).delete("categories", id);
}

export async function saveTransfer(transfer: TransferRecord) {
  const db = await getDb();
  const tx = db.transaction(["transfers", "transactions", "categories"], "readwrite");
  const feeTransactionId = `transfer-fee-${transfer.id}`;
  const previousFee = await tx.objectStore("transactions").get(feeTransactionId);
  await tx.objectStore("transfers").put(transfer);
  if (transfer.feeAmount > 0) {
    const feeCategoryId = "expense-transfer-fee";
    const feeCategory = await tx.objectStore("categories").get(feeCategoryId);
    if (!feeCategory) {
      await tx.objectStore("categories").put({
        id: feeCategoryId,
        name: "Biaya transfer",
        type: "expense",
        icon: "receipt",
      });
    }
    await tx.objectStore("transactions").put({
      id: feeTransactionId,
      walletId: transfer.fromWalletId,
      type: "expense",
      amount: transfer.feeAmount,
      categoryId: feeCategoryId,
      date: new Date(`${transfer.date}T12:00:00.000Z`).toISOString(),
      note: `Biaya transfer${transfer.note ? ` · ${transfer.note}` : ""}`,
      transferId: transfer.id,
      createdAt: previousFee?.createdAt ?? transfer.createdAt,
      updatedAt: transfer.updatedAt,
    } satisfies TransactionRecord);
  } else {
    await tx.objectStore("transactions").delete(feeTransactionId);
  }
  await tx.done;
}

export async function deleteTransfer(id: string) {
  const db = await getDb();
  const tx = db.transaction(["transfers", "transactions"], "readwrite");
  await Promise.all([
    tx.objectStore("transfers").delete(id),
    tx.objectStore("transactions").delete(`transfer-fee-${id}`),
  ]);
  await tx.done;
}

export async function getExchangeRate() {
  return (await getDb()).get("exchangeRate", "JPY_IDR");
}
export async function getExchangeRateHistory() {
  return (await getDb()).getAll("exchangeRateHistory");
}
export async function getLatestManualExchangeRate() {
  const rates = await getExchangeRateHistory();
  return rates
    .filter((rate) => rate.source === "manual")
    .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt))[0] ?? null;
}
export async function putExchangeRate(
  rate: ExchangeRateCache,
  historyRecord?: ExchangeRateHistoryRecord,
) {
  const db = await getDb();
  const tx = db.transaction(
    historyRecord ? ["exchangeRate", "exchangeRateHistory"] : ["exchangeRate"],
    "readwrite",
  );
  await tx.objectStore("exchangeRate").put(rate);
  if (historyRecord) await tx.objectStore("exchangeRateHistory").put(historyRecord);
  await tx.done;
}

export async function getRecurringRules() {
  return (await getDb()).getAll("recurringRules");
}

export async function getRecurringDrafts() {
  return (await getDb()).getAll("recurringDrafts");
}

export async function putRecurringRule(rule: RecurringRule) {
  return (await getDb()).put("recurringRules", rule);
}

export async function generateDueRecurringDrafts(throughDate = getTokyoDateString()) {
  const db = await getDb();
  const tx = db.transaction(["recurringRules", "recurringDrafts"], "readwrite");
  const [rules, existingDrafts] = await Promise.all([
    tx.objectStore("recurringRules").getAll(),
    tx.objectStore("recurringDrafts").getAll(),
  ]);
  const draftIds = new Set(existingDrafts.map((draft) => draft.id));
  const writes: Promise<unknown>[] = [];
  for (const rule of rules) {
    if (!rule.active) continue;
    const dueDates = getDueRecurringDates(rule, throughDate);
    for (const date of dueDates) {
      const id = `${rule.id}:${date}`;
      if (draftIds.has(id)) continue;
      draftIds.add(id);
      writes.push(tx.objectStore("recurringDrafts").put({
        id,
        ruleId: rule.id,
        walletId: rule.walletId,
        type: rule.type,
        amount: rule.amount,
        categoryId: rule.categoryId,
        date,
        note: rule.note,
        createdAt: new Date().toISOString(),
      }));
    }
    const lastGeneratedDate = dueDates.at(-1);
    if (lastGeneratedDate && lastGeneratedDate !== rule.lastGeneratedDate) {
      writes.push(tx.objectStore("recurringRules").put({
        ...rule,
        lastGeneratedDate,
        updatedAt: new Date().toISOString(),
      }));
    }
  }
  await Promise.all(writes);
  await tx.done;
  return db.getAll("recurringDrafts");
}

export async function approveRecurringDraft(id: string) {
  const db = await getDb();
  const tx = db.transaction(["recurringDrafts", "transactions"], "readwrite");
  const draft = await tx.objectStore("recurringDrafts").get(id);
  if (!draft) {
    await tx.done;
    return null;
  }
  const now = new Date().toISOString();
  const transaction: TransactionRecord = {
    id: draft.id,
    walletId: draft.walletId,
    type: draft.type,
    amount: draft.amount,
    categoryId: draft.categoryId,
    date: new Date(`${draft.date}T12:00:00.000Z`).toISOString(),
    note: draft.note,
    recurringRuleId: draft.ruleId,
    createdAt: draft.createdAt,
    updatedAt: now,
  };
  await Promise.all([
    tx.objectStore("transactions").put(transaction),
    tx.objectStore("recurringDrafts").delete(id),
  ]);
  await tx.done;
  return transaction;
}

export async function discardRecurringDraft(id: string) {
  return (await getDb()).delete("recurringDrafts", id);
}

export async function deleteRecurringRule(id: string) {
  const db = await getDb();
  const tx = db.transaction(["recurringRules", "recurringDrafts"], "readwrite");
  const [drafts] = await Promise.all([
    tx.objectStore("recurringDrafts").getAll(),
    tx.objectStore("recurringRules").delete(id),
  ]);
  await Promise.all(
    drafts.filter((draft) => draft.ruleId === id)
      .map((draft) => tx.objectStore("recurringDrafts").delete(draft.id)),
  );
  await tx.done;
}

export async function claimBudgetAlert(budgetId: string, month: string, threshold: number) {
  const db = await getDb();
  const key = `budget-alert:${budgetId}:${month}:${threshold}`;
  const tx = db.transaction("meta", "readwrite");
  const existing = await tx.store.get(key);
  if (existing !== undefined) {
    await tx.done;
    return false;
  }
  await tx.store.put(new Date().toISOString(), key);
  await tx.done;
  return true;
}

export async function getLastBackupAt(): Promise<string | null> {
  const value = await (await getDb()).get("meta", "lastBackupAt");
  if (value === undefined) return null;
  if (typeof value === "string" && Number.isFinite(Date.parse(value))) return value;
  console.warn("Invalid backup timestamp found in local metadata; showing the backup reminder.");
  return null;
}

export async function getBackupReminderDays(): Promise<BackupReminderDays> {
  const value = await (await getDb()).get("meta", "backupReminderDays");
  if (value === undefined) return 14;
  if (isBackupReminderDays(value)) return value;
  console.warn("Invalid backup reminder interval found in local metadata; using 14 days.");
  return 14;
}

export async function getOvertimeReminderEnabled(): Promise<boolean> {
  const value = await (await getDb()).get("meta", "overtimeReminderEnabled");
  if (value === undefined) return true;
  if (typeof value === "boolean") return value;
  console.warn("Invalid overtime reminder flag found in local metadata; enabling it.");
  return true;
}

export async function putBackupMetadata(
  lastBackupAt: string | null,
  backupReminderDays?: BackupReminderDays,
  overtimeReminderEnabled?: boolean,
) {
  if (lastBackupAt !== null && !Number.isFinite(Date.parse(lastBackupAt))) {
    throw new Error("Backup timestamp must be a valid date");
  }
  if (backupReminderDays !== undefined && !isBackupReminderDays(backupReminderDays)) {
    throw new Error("Backup reminder interval is not supported");
  }
  const db = await getDb();
  const tx = db.transaction("meta", "readwrite");
  if (lastBackupAt === null) {
    await tx.store.delete("lastBackupAt");
  } else {
    await tx.store.put(lastBackupAt, "lastBackupAt");
  }
  if (backupReminderDays !== undefined) {
    await tx.store.put(backupReminderDays, "backupReminderDays");
  }
  if (overtimeReminderEnabled !== undefined) {
    await tx.store.put(overtimeReminderEnabled, "overtimeReminderEnabled");
  }
  await tx.done;
}

export async function replaceAllData(data: {
  wallets: WalletRecord[];
  transactions: TransactionRecord[];
  debts?: DebtRecord[];
  debtPayments?: DebtPaymentRecord[];
  investments?: InvestmentRecord[];
  investmentTrades?: InvestmentTradeRecord[];
  investmentPrices?: InvestmentPriceRecord[];
  categories: Category[];
  budgets: BudgetRecord[];
  overtime?: OvertimeEntry[];
  exchangeRateHistory?: ExchangeRateHistoryRecord[];
  transfers?: TransferRecord[];
  recurringRules?: RecurringRule[];
  recurringDrafts?: RecurringDraft[];
  lastBackupAt?: string | null;
  backupReminderDays?: BackupReminderDays;
}) {
  if (
    typeof data.lastBackupAt === "string" &&
    !Number.isFinite(Date.parse(data.lastBackupAt))
  ) {
    throw new Error("Backup timestamp must be a valid date");
  }
  if (data.backupReminderDays !== undefined && !isBackupReminderDays(data.backupReminderDays)) {
    throw new Error("Backup reminder interval is not supported");
  }
  const db = await getDb();
  const exchangeRateHistory = data.exchangeRateHistory ?? [];
  const debts = data.debts ?? [];
  const debtPayments = data.debtPayments ?? [];
  const investments = data.investments ?? [];
  const investmentTrades = data.investmentTrades ?? [];
  const investmentPrices = data.investmentPrices ?? [];
  const overtime = data.overtime ?? [];
  const tx = db.transaction([
    "wallets",
    "transactions",
    "debts",
    "debtPayments",
    "investments",
    "investmentTrades",
    "investmentPrices",
    "categories",
    "budgets",
    "overtime",
    "exchangeRate",
    "exchangeRateHistory",
    "transfers",
    "recurringRules",
    "recurringDrafts",
    "meta",
  ], "readwrite");
  await Promise.all([
    tx.objectStore("wallets").clear(),
    tx.objectStore("transactions").clear(),
    tx.objectStore("debts").clear(),
    tx.objectStore("debtPayments").clear(),
    tx.objectStore("investments").clear(),
    tx.objectStore("investmentTrades").clear(),
    tx.objectStore("investmentPrices").clear(),
    tx.objectStore("categories").clear(),
    tx.objectStore("budgets").clear(),
    tx.objectStore("overtime").clear(),
    tx.objectStore("exchangeRate").clear(),
    tx.objectStore("exchangeRateHistory").clear(),
    tx.objectStore("transfers").clear(),
    tx.objectStore("recurringRules").clear(),
    tx.objectStore("recurringDrafts").clear(),
  ]);
  await Promise.all([
    ...data.wallets.map((wallet) => tx.objectStore("wallets").put(wallet)),
    ...data.transactions.map((transaction) => tx.objectStore("transactions").put(transaction)),
    ...debts.map((debt) => tx.objectStore("debts").put(debt)),
    ...debtPayments.map((payment) => tx.objectStore("debtPayments").put(payment)),
    ...investments.map((investment) => tx.objectStore("investments").put(investment)),
    ...investmentTrades.map((trade) => tx.objectStore("investmentTrades").put(trade)),
    ...investmentPrices.map((price) => tx.objectStore("investmentPrices").put(price)),
    ...data.categories.map((category) => tx.objectStore("categories").put(category)),
    ...data.budgets.map((budget) => tx.objectStore("budgets").put(budget)),
    ...overtime.map((entry) => tx.objectStore("overtime").put(entry)),
    ...exchangeRateHistory.map((rate) => tx.objectStore("exchangeRateHistory").put(rate)),
    ...(data.transfers ?? []).map((transfer) => tx.objectStore("transfers").put(transfer)),
    ...(data.recurringRules ?? []).map((rule) => tx.objectStore("recurringRules").put(rule)),
    ...(data.recurringDrafts ?? []).map((draft) => tx.objectStore("recurringDrafts").put(draft)),
  ]);
  const latestRate = [...exchangeRateHistory].sort((a, b) =>
    b.createdAt.localeCompare(a.createdAt),
  )[0];
  if (latestRate) {
    await tx.objectStore("exchangeRate").put({
      id: "JPY_IDR",
      base: "JPY",
      quote: "IDR",
      rate: rateFromScaled(latestRate.rateScaled),
      source: latestRate.source === "api" ? latestRate.provider ?? "API" : "manual",
      fetchedAt: latestRate.createdAt,
      cachedAt: latestRate.createdAt,
    });
  }
  if (data.lastBackupAt === null) {
    await tx.objectStore("meta").delete("lastBackupAt");
  } else if (data.lastBackupAt) {
    await tx.objectStore("meta").put(data.lastBackupAt, "lastBackupAt");
  }
  if (data.backupReminderDays !== undefined) {
    await tx.objectStore("meta").put(data.backupReminderDays, "backupReminderDays");
  }
  await tx.done;
}
