import { describe, expect, it } from "vitest";
import { validateBackup } from "./validation";

const backup = {
  schemaVersion: 1,
  exportedAt: "2026-11-27T00:00:00.000Z",
  app: "Cuanku",
  wallets: [{
    id: "wallet-1",
    name: "Dompet",
    currency: "JPY",
    openingBalance: 1000,
    createdAt: "2026-11-27T00:00:00.000Z",
    updatedAt: "2026-11-27T00:00:00.000Z",
  }],
  transactions: [{
    id: "transaction-1",
    walletId: "wallet-1",
    type: "expense",
    amount: 100,
    categoryId: "expense-food",
    date: "2026-11-27T12:00:00.000Z",
    createdAt: "2026-11-27T12:00:00.000Z",
    updatedAt: "2026-11-27T12:00:00.000Z",
  }],
  categories: [{ id: "expense-food", name: "Makan", type: "expense" }],
};

describe("backup validation", () => {
  it("migrates a valid version 1 backup without losing transactions", () => {
    const migrated = validateBackup(backup);
    expect(migrated.schemaVersion).toBe(11);
    expect(migrated.transactions).toEqual(backup.transactions);
    expect(migrated.debts).toEqual([]);
    expect(migrated.debtPayments).toEqual([]);
    expect(migrated.investments).toEqual([]);
    expect(migrated.investmentTrades).toEqual([]);
    expect(migrated.investmentPrices).toEqual([]);
    expect(migrated.budgets).toEqual([]);
    expect(migrated.overtime).toEqual([]);
    expect(migrated.exchangeRateHistory).toEqual([]);
    expect(migrated.transfers).toEqual([]);
    expect(migrated.recurringRules).toEqual([]);
  });

  it("adds the default reminder interval when migrating legacy preferences", () => {
    const migrated = validateBackup({ ...backup, preferences: { theme: "dark" } });
    expect(migrated.preferences).toEqual({
      theme: "dark",
      backupReminderDays: 14,
      displayCurrency: "IDR",
      showEquivalentInReports: false,
      overtimeReminderEnabled: true,
    });
  });

  it("migrates removed theme preferences to light mode", () => {
    for (const theme of ["cat", "system"] as const) {
      const migrated = validateBackup({
        ...backup,
        preferences: { theme },
      });
      expect(migrated.preferences?.theme).toBe("light");
    }
  });

  it("accepts older categories without icons and rejects unknown icons", () => {
    expect(validateBackup(backup).categories[0]).not.toHaveProperty("icon");
    const invalid = {
      ...backup,
      categories: [{ ...backup.categories[0], icon: "unknown-icon" }],
    };

    expect(() => validateBackup(invalid)).toThrow();
  });

  it("preserves current backup preferences and budgets", () => {
    const current = validateBackup({
      ...backup,
      schemaVersion: 8,
      budgets: [{
        id: "budget-1",
        walletId: "wallet-1",
        categoryId: "expense-food",
        month: "2026-11",
        amount: 5000,
        createdAt: "2026-11-01T00:00:00.000Z",
        updatedAt: "2026-11-01T00:00:00.000Z",
      }],
      exchangeRateHistory: [],
      transfers: [],
      recurringRules: [],
      recurringDrafts: [],
      preferences: {
        theme: "dark",
        backupReminderDays: 30,
        displayCurrency: "JPY",
        showEquivalentInReports: true,
      },
    });

    expect(current.preferences).toEqual({
      theme: "dark",
      backupReminderDays: 30,
      displayCurrency: "JPY",
      showEquivalentInReports: true,
      overtimeReminderEnabled: true,
    });
    expect(current.budgets).toHaveLength(1);
    expect(current.debts).toEqual([]);
    expect(current.debtPayments).toEqual([]);
    expect(current.investments).toEqual([]);
  });

  it("preserves debt records and payments in version 9 backups", () => {
    const debt = {
      id: "debt-1",
      direction: "payable",
      counterparty: "Rina",
      description: "Pinjam untuk tiket",
      currency: "JPY",
      principal: 10000,
      date: "2026-11-20",
      dueDate: "2026-12-20",
      openingBalance: false,
      walletId: "wallet-1",
      createdAt: "2026-11-20T00:00:00.000Z",
      updatedAt: "2026-11-20T00:00:00.000Z",
    };
    const payment = {
      id: "payment-1",
      debtId: "debt-1",
      amount: 2500,
      date: "2026-11-25",
      walletId: "wallet-1",
      note: "Pembayaran sebagian",
      createdAt: "2026-11-25T00:00:00.000Z",
      updatedAt: "2026-11-25T00:00:00.000Z",
    };
    const migrated = validateBackup({
      ...backup,
      schemaVersion: 9,
      budgets: [],
      exchangeRateHistory: [],
      transfers: [],
      recurringRules: [],
      recurringDrafts: [],
      debts: [debt],
      debtPayments: [payment],
    });

    expect(migrated.debts).toEqual([debt]);
    expect(migrated.debtPayments).toEqual([payment]);
    expect(migrated.investments).toEqual([]);
  });

  it("preserves investment positions, trades, and manual prices in version 10 backups", () => {
    const investment = {
      id: "asset-1",
      name: "Bitcoin",
      assetType: "crypto",
      currency: "JPY",
      createdAt: "2026-11-20T00:00:00.000Z",
      updatedAt: "2026-11-20T00:00:00.000Z",
    };
    const trade = {
      id: "trade-1",
      investmentId: "asset-1",
      type: "buy",
      quantity: 0.001,
      unitPrice: 100000,
      fee: 100,
      date: "2026-11-20",
      walletId: "wallet-1",
      createdAt: "2026-11-20T00:00:00.000Z",
      updatedAt: "2026-11-20T00:00:00.000Z",
    };
    const price = {
      id: "price-1",
      investmentId: "asset-1",
      unitPrice: 120000,
      date: "2026-11-21",
      source: "Manual",
      createdAt: "2026-11-21T00:00:00.000Z",
    };
    const migrated = validateBackup({
      ...backup,
      schemaVersion: 10,
      budgets: [],
      exchangeRateHistory: [],
      transfers: [],
      recurringRules: [],
      recurringDrafts: [],
      debts: [],
      debtPayments: [],
      investments: [investment],
      investmentTrades: [trade],
      investmentPrices: [price],
    });

    expect(migrated.investments).toEqual([investment]);
    expect(migrated.investmentTrades).toEqual([trade]);
    expect(migrated.investmentPrices).toEqual([price]);
  });

  it("rejects orphaned investment records, mismatched wallets, and overselling", () => {
    const investment = {
      id: "asset-1",
      name: "Aset",
      assetType: "stock",
      currency: "JPY",
      createdAt: "2026-11-20T00:00:00.000Z",
      updatedAt: "2026-11-20T00:00:00.000Z",
    };
    const buy = {
      id: "buy-1",
      investmentId: "asset-1",
      type: "buy",
      quantity: 1,
      unitPrice: 100,
      fee: 0,
      date: "2026-11-20",
      createdAt: "2026-11-20T00:00:00.000Z",
      updatedAt: "2026-11-20T00:00:00.000Z",
    };
    const base = {
      ...backup,
      schemaVersion: 10,
      budgets: [],
      exchangeRateHistory: [],
      transfers: [],
      recurringRules: [],
      recurringDrafts: [],
      debts: [],
      debtPayments: [],
      investments: [investment],
      investmentPrices: [],
    };

    expect(() => validateBackup({
      ...base,
      investmentTrades: [{ ...buy, investmentId: "missing" }],
    })).toThrow(/missing investment/i);
    expect(() => validateBackup({
      ...base,
      investmentTrades: [
        buy,
        { ...buy, id: "sell-1", type: "sell", quantity: 2, date: "2026-11-21" },
      ],
    })).toThrow(/melebihi unit/i);
    const idrWallet = { ...backup.wallets[0], id: "idr-wallet", currency: "IDR" as const };
    expect(() => validateBackup({
      ...base,
      wallets: [...backup.wallets, idrWallet],
      investmentTrades: [{ ...buy, walletId: idrWallet.id }],
    })).toThrow(/mismatched/i);
  });

  it("rejects orphaned debt payments, mismatched wallets, and overpayments", () => {
    const debt = {
      id: "debt-1",
      direction: "receivable",
      counterparty: "Rina",
      currency: "JPY",
      principal: 1000,
      date: "2026-11-20",
      openingBalance: true,
      createdAt: "2026-11-20T00:00:00.000Z",
      updatedAt: "2026-11-20T00:00:00.000Z",
    };
    const base = {
      ...backup,
      schemaVersion: 9,
      budgets: [],
      exchangeRateHistory: [],
      transfers: [],
      recurringRules: [],
      recurringDrafts: [],
      debts: [debt],
      debtPayments: [],
    };
    const payment = {
      id: "payment-1",
      debtId: "debt-1",
      amount: 100,
      date: "2026-11-25",
      createdAt: "2026-11-25T00:00:00.000Z",
      updatedAt: "2026-11-25T00:00:00.000Z",
    };

    expect(() => validateBackup({
      ...base,
      debtPayments: [{ ...payment, debtId: "missing-debt" }],
    })).toThrow(/missing debt/i);
    expect(() => validateBackup({
      ...base,
      debtPayments: [{ ...payment, amount: 1001 }],
    })).toThrow(/exceed/i);
    expect(() => validateBackup({
      ...base,
      debts: [{ ...debt, date: "2026-02-31" }],
    })).toThrow(/versi 9 tidak valid/i);
    const idrWallet = { ...backup.wallets[0], id: "idr-wallet", currency: "IDR" as const };
    expect(() => validateBackup({
      ...base,
      wallets: [...backup.wallets, idrWallet],
      debts: [{ ...debt, openingBalance: false, walletId: idrWallet.id }],
    })).toThrow(/mismatched/i);
  });

  it("migrates version 6 transfers to same-currency transfers", () => {
    const migrated = validateBackup({
      ...backup,
      schemaVersion: 6,
      budgets: [],
      exchangeRateHistory: [],
      transfers: [{
        id: "transfer-1",
        date: "2026-11-27",
        fromWalletId: "wallet-1",
        toWalletId: "wallet-3",
        fromAmount: 100,
        toAmount: 100,
        feeAmount: 0,
        createdAt: "2026-11-27T00:00:00.000Z",
        updatedAt: "2026-11-27T00:00:00.000Z",
      }, {
        id: "conversion-1",
        date: "2026-11-27",
        fromWalletId: "wallet-1",
        toWalletId: "wallet-2",
        fromAmount: 1000,
        toAmount: 150000,
        feeAmount: 0,
        rate: { date: "2026-11-27", rateScaled: 1_500_000, source: "manual" },
        createdAt: "2026-11-27T00:00:00.000Z",
        updatedAt: "2026-11-27T00:00:00.000Z",
      }],
      recurringRules: [],
      recurringDrafts: [],
      wallets: [
        backup.wallets[0],
        { ...backup.wallets[0], id: "wallet-2", currency: "IDR" as const },
        { ...backup.wallets[0], id: "wallet-3" },
      ],
    });

    expect(migrated.transfers.map((transfer) => transfer.kind)).toEqual(["transfer", "conversion"]);
  });

  it("migrates legacy wallets as cash and accepts credit wallet settings", () => {
    const migrated = validateBackup({
      ...backup,
      schemaVersion: 7,
      budgets: [],
      exchangeRateHistory: [],
      transfers: [],
      recurringRules: [],
      recurringDrafts: [],
    });
    expect(migrated.wallets[0].kind).toBe("cash");

    const credit = validateBackup({
      ...backup,
      schemaVersion: 8,
      budgets: [],
      exchangeRateHistory: [],
      transfers: [],
      recurringRules: [],
      recurringDrafts: [],
      wallets: [{
        ...backup.wallets[0],
        kind: "credit",
        creditLimit: 5000000,
        statementClosingDay: 20,
        paymentDueDay: 5,
      }],
    });
    expect(credit.wallets[0]).toMatchObject({
      kind: "credit",
      creditLimit: 5000000,
      statementClosingDay: 20,
      paymentDueDay: 5,
    });
  });

  it("requires matching currencies for transfers and an accurate snapshot for conversions", () => {
    const wallets = [
      backup.wallets[0],
      { ...backup.wallets[0], id: "idr-wallet", currency: "IDR" as const },
    ];
    const base = {
      ...backup,
      schemaVersion: 7,
      wallets,
      transactions: [],
      budgets: [],
      exchangeRateHistory: [],
      recurringRules: [],
      recurringDrafts: [],
    };
    const conversion = {
      id: "conversion-1",
      kind: "conversion",
      date: "2026-11-27",
      fromWalletId: "wallet-1",
      toWalletId: "idr-wallet",
      fromAmount: 1000,
      toAmount: 150000,
      feeAmount: 0,
      rate: { date: "2026-11-27", rateScaled: 1_500_000, source: "manual" },
      createdAt: "2026-11-27T00:00:00.000Z",
      updatedAt: "2026-11-27T00:00:00.000Z",
    };

    expect(validateBackup({ ...base, transfers: [conversion] }).transfers[0].kind).toBe("conversion");
    expect(() => validateBackup({
      ...base,
      transfers: [{ ...conversion, kind: "transfer", rate: undefined }],
    })).toThrow(/same currency/i);
    expect(() => validateBackup({
      ...base,
      transfers: [{ ...conversion, toAmount: 149999 }],
    })).toThrow(/saved exchange rate/i);
  });

  it("rejects unsupported backup versions with a clear error", () => {
    expect(() => validateBackup({ ...backup, schemaVersion: 99 })).toThrow(/tidak didukung/i);
  });

  it("rejects orphaned transactions without changing input", () => {
    const invalid = {
      ...backup,
      transactions: [{ ...backup.transactions[0], walletId: "missing-wallet" }],
    };

    expect(() => validateBackup(invalid)).toThrow(/wallet that does not exist/i);
    expect(invalid.transactions[0].walletId).toBe("missing-wallet");
  });

  it("rejects transactions whose category has the wrong type", () => {
    const invalid = {
      ...backup,
      categories: [{ id: "expense-food", name: "Makan", type: "income" }],
    };

    expect(() => validateBackup(invalid)).toThrow(/category does not match/i);
  });

  it("rejects duplicate category IDs", () => {
    const invalid = {
      ...backup,
      categories: [
        { id: "expense-food", name: "Makan", type: "expense" },
        { id: "expense-food", name: "Duplikat", type: "expense" },
      ],
    };

    expect(() => validateBackup(invalid)).toThrow(/duplicate category IDs/i);
  });

  it("accepts a monthly budget linked to a wallet and expense category", () => {
    const valid = {
      ...backup,
      budgets: [{
        id: "budget-1",
        walletId: "wallet-1",
        categoryId: "expense-food",
        month: "2026-11",
        amount: 5000,
        createdAt: "2026-11-01T00:00:00.000Z",
        updatedAt: "2026-11-01T00:00:00.000Z",
      }],
    };

    expect(validateBackup(valid).budgets).toMatchObject([
      { ...valid.budgets[0], alertThresholds: [80, 100] },
    ]);
  });

  it("rejects a budget linked to a missing wallet", () => {
    const invalid = {
      ...backup,
      budgets: [{
        id: "budget-1",
        walletId: "missing-wallet",
        categoryId: "expense-food",
        month: "2026-11",
        amount: 5000,
        createdAt: "2026-11-01T00:00:00.000Z",
        updatedAt: "2026-11-01T00:00:00.000Z",
      }],
    };

    expect(() => validateBackup(invalid)).toThrow(/budget refers to a wallet/i);
  });

  it("rejects budgets for income categories and duplicate monthly categories", () => {
    const budget = {
      id: "budget-1",
      walletId: "wallet-1",
      categoryId: "expense-food",
      month: "2026-11",
      amount: 5000,
      createdAt: "2026-11-01T00:00:00.000Z",
      updatedAt: "2026-11-01T00:00:00.000Z",
    };
    const incomeCategoryBackup = {
      ...backup,
      categories: [{ id: "expense-food", name: "Gaji", type: "income" }],
      transactions: [],
      budgets: [budget],
    };
    const duplicateBudgetBackup = {
      ...backup,
      transactions: [],
      budgets: [budget, { ...budget, id: "budget-2" }],
    };

    expect(() => validateBackup(incomeCategoryBackup)).toThrow(/expense category/i);
    expect(() => validateBackup(duplicateBudgetBackup)).toThrow(/duplicate budgets/i);
  });

  it("accepts version 11 backups with overtime entries", () => {
    const overtime = {
      id: "2026-11-28",
      date: "2026-11-28",
      minutes: 90,
      createdAt: "2026-11-28T00:00:00.000Z",
      updatedAt: "2026-11-28T00:00:00.000Z",
    };
    const migrated = validateBackup({
      ...backup,
      schemaVersion: 11,
      budgets: [],
      exchangeRateHistory: [],
      transfers: [],
      recurringRules: [],
      recurringDrafts: [],
      debts: [],
      debtPayments: [],
      investments: [],
      investmentTrades: [],
      investmentPrices: [],
      overtime: [overtime],
      preferences: { theme: "dark", overtimeReminderEnabled: false },
    });
    expect(migrated.schemaVersion).toBe(11);
    expect(migrated.overtime).toEqual([overtime]);
    expect(migrated.preferences?.overtimeReminderEnabled).toBe(false);
  });

  it("fills missing overtime and reminder settings when importing version 10 backups", () => {
    const migrated = validateBackup({
      ...backup,
      schemaVersion: 10,
      budgets: [],
      exchangeRateHistory: [],
      transfers: [],
      recurringRules: [],
      recurringDrafts: [],
      debts: [],
      debtPayments: [],
      investments: [],
      investmentTrades: [],
      investmentPrices: [],
      preferences: { theme: "dark" },
    });
    expect(migrated.schemaVersion).toBe(11);
    expect(migrated.overtime).toEqual([]);
    expect(migrated.preferences?.overtimeReminderEnabled).toBe(true);
  });

  it("rejects overtime entries with invalid minutes or duplicate dates", () => {
    const base = {
      ...backup,
      schemaVersion: 11,
      budgets: [],
      exchangeRateHistory: [],
      transfers: [],
      recurringRules: [],
      recurringDrafts: [],
      debts: [],
      debtPayments: [],
      investments: [],
      investmentTrades: [],
      investmentPrices: [],
      transactions: [],
    };
    const entry = {
      id: "2026-11-28",
      date: "2026-11-28",
      minutes: 90,
      createdAt: "2026-11-28T00:00:00.000Z",
      updatedAt: "2026-11-28T00:00:00.000Z",
    };

    expect(() => validateBackup({ ...base, overtime: [{ ...entry, minutes: 0 }] })).toThrow(
      /versi 11 tidak valid/i,
    );
    expect(() => validateBackup({ ...base, overtime: [{ ...entry, minutes: 1441 }] })).toThrow(
      /versi 11 tidak valid/i,
    );
    expect(() => validateBackup({ ...base, overtime: [entry, { ...entry, id: "2026-11-28" }] })).toThrow(
      /duplicate overtime/i,
    );
  });
});
