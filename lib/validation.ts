import { z } from "zod";
import { CATEGORY_ICON_IDS } from "./models";
import type {
  BackupEnvelope,
  BudgetRecord,
  BudgetAlertThreshold,
  DebtPaymentRecord,
  DebtRecord,
  InvestmentPriceRecord,
  InvestmentRecord,
  InvestmentTradeRecord,
  OvertimeEntry,
  Preferences,
} from "./models";
import { convertAmount } from "./exchange-rate";
import {
  calculateInvestmentHolding,
  getInvestmentTradeCashAmount,
  roundInvestmentQuantity,
} from "./investments";

export const walletSchema = z.object({
  id: z.string().min(1),
  name: z.string().trim().min(1).max(80),
  currency: z.enum(["JPY", "IDR"]),
  openingBalance: z.number().safe().int().nonnegative(),
  kind: z.enum(["cash", "credit"]).optional().default("cash"),
  creditLimit: z.number().safe().int().positive().optional(),
  statementClosingDay: z.number().int().min(1).max(31).optional(),
  paymentDueDay: z.number().int().min(1).max(31).optional(),
  createdAt: z.iso.datetime({ offset: true }),
  updatedAt: z.iso.datetime({ offset: true }),
});

export const transactionSchema = z.object({
  id: z.string().min(1),
  walletId: z.string().min(1),
  type: z.enum(["income", "expense"]),
  amount: z.number().safe().int().positive(),
  categoryId: z.string().min(1),
  date: z.iso.datetime({ offset: true }),
  note: z.string().max(500).optional(),
  transferId: z.string().min(1).optional(),
  recurringRuleId: z.string().min(1).optional(),
  createdAt: z.iso.datetime({ offset: true }),
  updatedAt: z.iso.datetime({ offset: true }),
});

export const categorySchema = z.object({
  id: z.string().min(1),
  name: z.string().trim().min(1).max(40),
  type: z.enum(["income", "expense"]),
  icon: z.enum(CATEGORY_ICON_IDS).optional(),
});

export const budgetSchema = z.object({
  id: z.string().min(1),
  walletId: z.string().min(1),
  categoryId: z.string().min(1),
  month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/),
  amount: z.number().safe().int().positive(),
  alertThresholds: z.array(z.union([z.literal(80), z.literal(100)])).optional(),
  createdAt: z.iso.datetime({ offset: true }),
  updatedAt: z.iso.datetime({ offset: true }),
});

const dateOnlySchema = z.string()
  .regex(/^\d{4}-(0[1-9]|1[0-2])-([0-2]\d|3[01])$/)
  .refine((value) => {
    const timestamp = Date.parse(`${value}T00:00:00.000Z`);
    return Number.isFinite(timestamp) && new Date(timestamp).toISOString().slice(0, 10) === value;
  });

export const debtSchema = z.object({
  id: z.string().min(1),
  direction: z.enum(["payable", "receivable"]),
  counterparty: z.string().trim().min(1).max(100),
  description: z.string().trim().max(200).optional(),
  currency: z.enum(["JPY", "IDR"]),
  principal: z.number().safe().int().positive(),
  date: dateOnlySchema,
  dueDate: dateOnlySchema.optional(),
  openingBalance: z.boolean(),
  walletId: z.string().min(1).optional(),
  createdAt: z.iso.datetime({ offset: true }),
  updatedAt: z.iso.datetime({ offset: true }),
}).superRefine((debt, context) => {
  if (debt.openingBalance && debt.walletId) {
    context.addIssue({ code: "custom", path: ["walletId"], message: "Saldo awal tidak boleh mengubah saldo dompet." });
  }
  if (!debt.openingBalance && !debt.walletId) {
    context.addIssue({ code: "custom", path: ["walletId"], message: "Pilih dompet untuk mencatat perubahan saldo." });
  }
});

export const debtPaymentSchema = z.object({
  id: z.string().min(1),
  debtId: z.string().min(1),
  amount: z.number().safe().int().positive(),
  date: dateOnlySchema,
  walletId: z.string().min(1).optional(),
  note: z.string().trim().max(500).optional(),
  createdAt: z.iso.datetime({ offset: true }),
  updatedAt: z.iso.datetime({ offset: true }),
});

export const investmentSchema = z.object({
  id: z.string().min(1),
  name: z.string().trim().min(1).max(100),
  assetType: z.enum(["stock", "mutual_fund", "etf", "gold", "bond", "crypto", "other"]),
  currency: z.enum(["JPY", "IDR"]),
  createdAt: z.iso.datetime({ offset: true }),
  updatedAt: z.iso.datetime({ offset: true }),
});

const investmentTradeBaseSchema = z.object({
  id: z.string().min(1),
  investmentId: z.string().min(1),
  date: dateOnlySchema,
  walletId: z.string().min(1).optional(),
  note: z.string().trim().max(500).optional(),
  createdAt: z.iso.datetime({ offset: true }),
  updatedAt: z.iso.datetime({ offset: true }),
});

const investmentQuantitySchema = z.number()
  .finite()
  .positive()
  .max(Number.MAX_SAFE_INTEGER)
  .refine((quantity) => roundInvestmentQuantity(quantity) === quantity);

export const investmentTradeSchema = z.discriminatedUnion("type", [
  investmentTradeBaseSchema.extend({
    type: z.literal("buy"),
    quantity: investmentQuantitySchema,
    unitPrice: z.number().safe().int().positive(),
    fee: z.number().safe().int().nonnegative(),
  }),
  investmentTradeBaseSchema.extend({
    type: z.literal("sell"),
    quantity: investmentQuantitySchema,
    unitPrice: z.number().safe().int().positive(),
    fee: z.number().safe().int().nonnegative(),
  }),
  investmentTradeBaseSchema.extend({
    type: z.literal("dividend"),
    amount: z.number().safe().int().positive(),
  }),
]).superRefine((trade, context) => {
  try {
    getInvestmentTradeCashAmount(trade);
  } catch (error) {
    context.addIssue({
      code: "custom",
      path: ["fee"],
      message: error instanceof Error ? error.message : "Nominal transaksi investasi tidak valid.",
    });
  }
});

export const investmentPriceSchema = z.object({
  id: z.string().min(1),
  investmentId: z.string().min(1),
  unitPrice: z.number().safe().int().positive(),
  date: dateOnlySchema,
  source: z.string().trim().min(1).max(100),
  createdAt: z.iso.datetime({ offset: true }),
});

export const exchangeRateCacheSchema = z.object({
  id: z.literal("JPY_IDR"),
  base: z.literal("JPY"),
  quote: z.literal("IDR"),
  rate: z.number().finite().positive(),
  source: z.string().min(1).max(200),
  fetchedAt: z.iso.datetime({ offset: true }),
  cachedAt: z.iso.datetime({ offset: true }),
});

const backupContents = {
  exportedAt: z.iso.datetime({ offset: true }),
  app: z.literal("Cuanku"),
  wallets: z.array(walletSchema),
  transactions: z.array(transactionSchema),
  categories: z.array(categorySchema),
  budgets: z.array(budgetSchema).optional(),
};

const preferenceV1Schema = z.object({
  theme: z.enum(["light", "dark", "system", "cat"])
    .transform((theme) => theme === "dark" ? "dark" : "light"),
});

const preferenceV2Schema = preferenceV1Schema.extend({
  backupReminderDays: z.union([z.literal(7), z.literal(14), z.literal(30)]).optional(),
});

const preferenceV6Schema = preferenceV2Schema.extend({
  displayCurrency: z.enum(["JPY", "IDR"]).optional(),
  showEquivalentInReports: z.boolean().optional(),
});

export const overtimeSchema = z.object({
  id: z.string().min(1),
  date: dateOnlySchema,
  minutes: z.number().safe().int().min(1).max(1440),
  createdAt: z.iso.datetime({ offset: true }),
  updatedAt: z.iso.datetime({ offset: true }),
}).refine((entry) => entry.id === entry.date, {
  message: "Catatan lembur harus memakai tanggal sebagai identikator.",
});

const preferenceV11Schema = preferenceV6Schema.extend({
  overtimeReminderEnabled: z.boolean().optional(),
});

const rateHistorySchema = z.object({
  id: z.string().min(1),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  rateScaled: z.number().safe().int().positive(),
  source: z.enum(["manual", "api"]),
  provider: z.string().max(200).optional(),
  createdAt: z.iso.datetime({ offset: true }),
});

const rateSnapshotSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  rateScaled: z.number().safe().int().positive(),
  source: z.enum(["manual", "api"]),
});

const transferSchema = z.object({
  id: z.string().min(1),
  kind: z.enum(["transfer", "conversion"]),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  fromWalletId: z.string().min(1),
  toWalletId: z.string().min(1),
  fromAmount: z.number().safe().int().positive(),
  toAmount: z.number().safe().int().positive(),
  feeAmount: z.number().safe().int().nonnegative(),
  rate: rateSnapshotSchema.optional(),
  note: z.string().max(500).optional(),
  createdAt: z.iso.datetime({ offset: true }),
  updatedAt: z.iso.datetime({ offset: true }),
});

const legacyTransferSchema = transferSchema.omit({ kind: true }).transform((transfer) => ({
  ...transfer,
  kind: transfer.rate ? "conversion" as const : "transfer" as const,
}));

const recurringRuleSchema = z.object({
  id: z.string().min(1),
  walletId: z.string().min(1),
  type: z.enum(["income", "expense"]),
  amount: z.number().safe().int().positive(),
  categoryId: z.string().min(1),
  note: z.string().max(500).optional(),
  frequency: z.enum(["weekly", "monthly", "yearly"]),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  dayOfMonth: z.number().int().min(1).max(31).optional(),
  active: z.boolean(),
  lastGeneratedDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  createdAt: z.iso.datetime({ offset: true }),
  updatedAt: z.iso.datetime({ offset: true }),
});

const recurringDraftSchema = z.object({
  id: z.string().min(1),
  ruleId: z.string().min(1),
  walletId: z.string().min(1),
  type: z.enum(["income", "expense"]),
  amount: z.number().safe().int().positive(),
  categoryId: z.string().min(1),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  note: z.string().max(500).optional(),
  createdAt: z.iso.datetime({ offset: true }),
});

const backupV1Schema = z.object({
  ...backupContents,
  schemaVersion: z.literal(1),
  preferences: preferenceV1Schema.optional(),
});

const backupV2Schema = z.object({
  ...backupContents,
  schemaVersion: z.literal(2),
  preferences: preferenceV2Schema.optional(),
});

const backupV3Schema = z.object({
  ...backupContents,
  schemaVersion: z.literal(3),
  exchangeRateHistory: z.array(rateHistorySchema),
  preferences: preferenceV2Schema.optional(),
});

const backupV4Schema = backupV3Schema.extend({
  schemaVersion: z.literal(4),
  transfers: z.array(legacyTransferSchema),
});

const backupV5Schema = backupV4Schema.extend({
  schemaVersion: z.literal(5),
  recurringRules: z.array(recurringRuleSchema),
  recurringDrafts: z.array(recurringDraftSchema),
});

const backupV6Schema = backupV5Schema.extend({
  schemaVersion: z.literal(6),
  budgets: z.array(budgetSchema),
  preferences: preferenceV6Schema.optional(),
});

const backupV7Schema = backupV6Schema.extend({
  schemaVersion: z.literal(7),
  transfers: z.array(transferSchema),
});

const backupV8Schema = backupV7Schema.extend({
  schemaVersion: z.literal(8),
});

export const backupV9Schema = backupV8Schema.extend({
  schemaVersion: z.literal(9),
  debts: z.array(debtSchema),
  debtPayments: z.array(debtPaymentSchema),
});

export const backupV10Schema = backupV9Schema.extend({
  schemaVersion: z.literal(10),
  investments: z.array(investmentSchema),
  investmentTrades: z.array(investmentTradeSchema),
  investmentPrices: z.array(investmentPriceSchema),
});

export const backupSchema = backupV10Schema.extend({
  schemaVersion: z.literal(11),
  overtime: z.array(overtimeSchema),
  preferences: preferenceV11Schema.optional(),
});

type ParsedBackup = {
  exportedAt: string;
  app: "Cuanku";
  wallets: z.infer<typeof walletSchema>[];
  transactions: z.infer<typeof transactionSchema>[];
  debts?: DebtRecord[];
  debtPayments?: DebtPaymentRecord[];
  investments?: InvestmentRecord[];
  investmentTrades?: InvestmentTradeRecord[];
  investmentPrices?: InvestmentPriceRecord[];
  categories: z.infer<typeof categorySchema>[];
  budgets?: z.infer<typeof budgetSchema>[];
  overtime?: OvertimeEntry[];
  exchangeRateHistory?: z.infer<typeof rateHistorySchema>[];
  transfers?: z.infer<typeof transferSchema>[];
  recurringRules?: z.infer<typeof recurringRuleSchema>[];
  recurringDrafts?: z.infer<typeof recurringDraftSchema>[];
  preferences?: Preferences;
};

function normalizeBackup(parsed: ParsedBackup): BackupEnvelope {
  return {
    schemaVersion: 11,
    exportedAt: parsed.exportedAt,
    app: parsed.app,
    wallets: parsed.wallets,
    transactions: parsed.transactions,
    debts: parsed.debts ?? [],
    debtPayments: parsed.debtPayments ?? [],
    investments: parsed.investments ?? [],
    investmentTrades: parsed.investmentTrades ?? [],
    investmentPrices: parsed.investmentPrices ?? [],
    categories: parsed.categories,
    budgets: (parsed.budgets ?? []).map((budget) => ({
      ...budget,
      alertThresholds: budget.alertThresholds ?? [80, 100],
    })),
    overtime: parsed.overtime ?? [],
    exchangeRateHistory: parsed.exchangeRateHistory ?? [],
    transfers: parsed.transfers ?? [],
    recurringRules: parsed.recurringRules ?? [],
    recurringDrafts: parsed.recurringDrafts ?? [],
    preferences: parsed.preferences
      ? {
          theme: parsed.preferences.theme,
          backupReminderDays: parsed.preferences.backupReminderDays ?? 14,
          displayCurrency: parsed.preferences.displayCurrency ?? "IDR",
          showEquivalentInReports: parsed.preferences.showEquivalentInReports ?? false,
          overtimeReminderEnabled: parsed.preferences.overtimeReminderEnabled ?? true,
        }
      : undefined,
  };
}

function parseBackupVersion(value: unknown): BackupEnvelope {
  const version = z.object({ schemaVersion: z.number().int() }).safeParse(value);
  if (!version.success) throw new Error("File backup rusak atau tidak memiliki versi skema.");

  const failures: Record<number, string> = {
    1: "Struktur backup versi lama tidak valid. Data lokal tidak diubah.",
    2: "Struktur backup versi 2 tidak valid. Data lokal tidak diubah.",
    3: "Struktur backup versi 3 tidak valid. Data lokal tidak diubah.",
    4: "Struktur backup versi 4 tidak valid. Data lokal tidak diubah.",
    5: "Struktur backup versi 5 tidak valid. Data lokal tidak diubah.",
    6: "Struktur backup versi 6 tidak valid. Data lokal tidak diubah.",
    7: "Struktur backup versi 7 tidak valid. Data lokal tidak diubah.",
    8: "Struktur file backup tidak valid. Data lokal tidak diubah.",
    9: "Struktur file backup versi 9 tidak valid. Data lokal tidak diubah.",
    10: "Struktur file backup versi 10 tidak valid. Data lokal tidak diubah.",
    11: "Struktur file backup versi 11 tidak valid. Data lokal tidak diubah.",
  };
  const schemas = {
    1: backupV1Schema,
    2: backupV2Schema,
    3: backupV3Schema,
    4: backupV4Schema,
    5: backupV5Schema,
    6: backupV6Schema,
    7: backupV7Schema,
    8: backupV8Schema,
    9: backupV9Schema,
    10: backupV10Schema,
    11: backupSchema,
  } as const;
  const schema = schemas[version.data.schemaVersion as keyof typeof schemas];
  if (!schema) throw new Error(`Versi backup ${version.data.schemaVersion} tidak didukung.`);
  const result = schema.safeParse(value);
  if (!result.success) throw new Error(failures[version.data.schemaVersion] ?? "Struktur file backup tidak valid.");
  return normalizeBackup(result.data);
}

export function validateBackup(value: unknown) {
  const parsed = parseBackupVersion(value);
  const budgets: BudgetRecord[] = parsed.budgets;
  const walletIds = new Set(parsed.wallets.map((wallet) => wallet.id));
  const categoryIds = new Set(parsed.categories.map((category) => category.id));
  if (new Set(parsed.wallets.map((wallet) => wallet.id)).size !== parsed.wallets.length) {
    throw new Error("Backup contains duplicate wallet IDs");
  }
  if (new Set(parsed.transactions.map((transaction) => transaction.id)).size !== parsed.transactions.length) {
    throw new Error("Backup contains duplicate transaction IDs");
  }
  if (new Set(parsed.categories.map((category) => category.id)).size !== parsed.categories.length) {
    throw new Error("Backup contains duplicate category IDs");
  }
  if ([...parsed.transactions].some((transaction) => !walletIds.has(transaction.walletId))) {
    throw new Error("A transaction refers to a wallet that does not exist");
  }
  if ([...parsed.transactions].some((transaction) => !categoryIds.has(transaction.categoryId))) {
    throw new Error("A transaction refers to a category that does not exist");
  }
  const categoriesById = new Map(parsed.categories.map((category) => [category.id, category]));
  if (parsed.transactions.some((transaction) => categoriesById.get(transaction.categoryId)?.type !== transaction.type)) {
    throw new Error("A transaction category does not match its type");
  }
  if (new Set(budgets.map((budget) => budget.id)).size !== budgets.length) {
    throw new Error("Backup contains duplicate budget IDs");
  }
  const categoryIdsByType = new Map(parsed.categories.map((category) => [category.id, category.type]));
  if (budgets.some((budget) => !walletIds.has(budget.walletId))) {
    throw new Error("A budget refers to a wallet that does not exist");
  }
  if (budgets.some((budget) => categoryIdsByType.get(budget.categoryId) !== "expense")) {
    throw new Error("A budget must refer to an expense category");
  }
  const budgetKeys = budgets.map((budget) => `${budget.walletId}:${budget.categoryId}:${budget.month}`);
  if (new Set(budgetKeys).size !== budgetKeys.length) {
    throw new Error("Backup contains duplicate budgets for the same month and category");
  }
  if (parsed.exchangeRateHistory.some((rate) => rate.id !== `${rate.date}:${rate.source}`)) {
    throw new Error("Exchange rate history contains an invalid ID");
  }
  if (new Set(parsed.exchangeRateHistory.map((rate) => rate.id)).size !== parsed.exchangeRateHistory.length) {
    throw new Error("Backup contains duplicate exchange rate history entries");
  }
  const walletsById = new Map(parsed.wallets.map((wallet) => [wallet.id, wallet]));
  const debtIds = new Set(parsed.debts.map((debt) => debt.id));
  if (debtIds.size !== parsed.debts.length) {
    throw new Error("Backup contains duplicate debt IDs");
  }
  if (new Set(parsed.debtPayments.map((payment) => payment.id)).size !== parsed.debtPayments.length) {
    throw new Error("Backup contains duplicate debt payment IDs");
  }
  for (const debt of parsed.debts) {
    if (debt.walletId) {
      const wallet = walletsById.get(debt.walletId);
      if (!wallet || wallet.currency !== debt.currency || wallet.kind === "credit") {
        throw new Error("A debt refers to a missing, mismatched, or credit wallet");
      }
    }
  }
  const paidByDebt = new Map<string, number>();
  for (const payment of parsed.debtPayments) {
    const debt = parsed.debts.find((item) => item.id === payment.debtId);
    if (!debt) throw new Error("A debt payment refers to a missing debt");
    if (payment.walletId) {
      const wallet = walletsById.get(payment.walletId);
      if (!wallet || wallet.currency !== debt.currency || wallet.kind === "credit") {
        throw new Error("A debt payment refers to a missing, mismatched, or credit wallet");
      }
    }
    paidByDebt.set(payment.debtId, (paidByDebt.get(payment.debtId) ?? 0) + payment.amount);
  }
  if (parsed.debts.some((debt) => (paidByDebt.get(debt.id) ?? 0) > debt.principal)) {
    throw new Error("Debt payments exceed the original amount");
  }
  const investmentIds = new Set(parsed.investments.map((investment) => investment.id));
  if (investmentIds.size !== parsed.investments.length) {
    throw new Error("Backup contains duplicate investment IDs");
  }
  if (new Set(parsed.investmentTrades.map((trade) => trade.id)).size !== parsed.investmentTrades.length) {
    throw new Error("Backup contains duplicate investment trade IDs");
  }
  if (new Set(parsed.investmentPrices.map((price) => price.id)).size !== parsed.investmentPrices.length) {
    throw new Error("Backup contains duplicate investment price IDs");
  }
  for (const trade of parsed.investmentTrades) {
    const investment = parsed.investments.find((item) => item.id === trade.investmentId);
    if (!investment) throw new Error("An investment trade refers to a missing investment");
    if (trade.walletId) {
      const wallet = walletsById.get(trade.walletId);
      if (!wallet || wallet.currency !== investment.currency || wallet.kind === "credit") {
        throw new Error("An investment trade refers to a missing, mismatched, or credit wallet");
      }
    }
  }
  for (const price of parsed.investmentPrices) {
    if (!investmentIds.has(price.investmentId)) {
      throw new Error("An investment price refers to a missing investment");
    }
  }
  for (const investment of parsed.investments) {
    calculateInvestmentHolding(investment, parsed.investmentTrades, parsed.investmentPrices);
  }
  if (new Set(parsed.transfers.map((transfer) => transfer.id)).size !== parsed.transfers.length) {
    throw new Error("Backup contains duplicate transfer IDs");
  }
  for (const transfer of parsed.transfers) {
    const from = walletsById.get(transfer.fromWalletId);
    const to = walletsById.get(transfer.toWalletId);
    if (!from || !to) throw new Error("A transfer refers to a wallet that does not exist");
    if (from.id === to.id) throw new Error("A transfer cannot use the same wallet as its source and destination");
    if (transfer.kind === "transfer") {
      if (from.currency !== to.currency) {
        throw new Error("Transfers must use wallets with the same currency; use a conversion instead");
      }
      if (transfer.rate || transfer.fromAmount !== transfer.toAmount) {
        throw new Error("Same-currency transfers must use equal amounts and no exchange rate");
      }
    } else {
      if (from.currency === to.currency) {
        throw new Error("Currency conversions must use wallets with different currencies");
      }
      if (!transfer.rate) throw new Error("Cross-currency transfers require an exchange rate snapshot");
      const expected = convertAmount(
        transfer.fromAmount,
        from.currency,
        to.currency,
        transfer.rate.rateScaled,
      );
      if (expected !== transfer.toAmount) {
        throw new Error("Transfer destination amount does not match its saved exchange rate");
      }
    }
  }
  const transferIds = new Set(parsed.transfers.map((transfer) => transfer.id));
  const feeTransactions = parsed.transactions.filter((transaction) => transaction.transferId);
  if (feeTransactions.some((transaction) => !transferIds.has(transaction.transferId!))) {
    throw new Error("A transfer fee transaction refers to a missing transfer");
  }
  if (new Set(feeTransactions.map((transaction) => transaction.transferId)).size !== feeTransactions.length) {
    throw new Error("A transfer cannot have duplicate fee transactions");
  }
  for (const transfer of parsed.transfers) {
    const fee = feeTransactions.find((transaction) => transaction.transferId === transfer.id);
    if (transfer.feeAmount > 0) {
      if (
        !fee ||
        fee.walletId !== transfer.fromWalletId ||
        fee.type !== "expense" ||
        fee.amount !== transfer.feeAmount
      ) throw new Error("A transfer must have one matching fee expense");
    } else if (fee) {
      throw new Error("A transfer without a fee cannot have a fee expense");
    }
  }
  const recurringRuleIds = new Set(parsed.recurringRules.map((rule) => rule.id));
  if (recurringRuleIds.size !== parsed.recurringRules.length) {
    throw new Error("Backup contains duplicate recurring rule IDs");
  }
  if (parsed.recurringRules.some((rule) =>
    !walletIds.has(rule.walletId) || categoryIdsByType.get(rule.categoryId) !== rule.type,
  )) throw new Error("A recurring rule refers to an invalid wallet or category");
  if (new Set(parsed.recurringDrafts.map((draft) => draft.id)).size !== parsed.recurringDrafts.length) {
    throw new Error("Backup contains duplicate recurring draft IDs");
  }
  if (parsed.recurringDrafts.some((draft) =>
    !recurringRuleIds.has(draft.ruleId) ||
    !walletIds.has(draft.walletId) ||
    categoryIdsByType.get(draft.categoryId) !== draft.type,
  )) throw new Error("A recurring draft refers to an invalid rule, wallet, or category");
  const allowedThresholds = new Set<BudgetAlertThreshold>([80, 100]);
  if (budgets.some((budget) => {
    const thresholds = budget.alertThresholds ?? [];
    return thresholds.some((threshold) => !allowedThresholds.has(threshold)) ||
      new Set(thresholds).size !== thresholds.length;
  })) throw new Error("A budget has invalid or duplicate alert thresholds");
  if (new Set(parsed.overtime.map((entry) => entry.id)).size !== parsed.overtime.length) {
    throw new Error("Backup contains duplicate overtime entries for the same date");
  }
  return parsed;
}
