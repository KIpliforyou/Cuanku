import "fake-indexeddb/auto";
import { deleteDB, openDB } from "idb";
import { afterEach, describe, expect, it } from "vitest";
import {
  applyCuankuMigrations,
  DATABASE_SCHEMA_VERSION,
  deleteOvertimeEntry,
  getInvestmentTrades,
  getOvertimeEntries,
  getOvertimeReminderEnabled,
  putBackupMetadata,
  replaceAllData,
  saveInvestment,
  saveInvestmentTrade,
  saveOvertimeEntry,
} from "./storage";
import type { CuankuDB } from "./storage";
import type { IDBPDatabase } from "idb";
import type {
  DebtRecord,
  InvestmentRecord,
  InvestmentTradeRecord,
  OvertimeEntry,
  TransactionRecord,
  WalletRecord,
} from "./models";

const databaseNames: string[] = [];

afterEach(async () => {
  await Promise.all(databaseNames.splice(0).map((name) => deleteDB(name)));
});

describe("IndexedDB schema migrations", () => {
  it("updates the stored schema marker when migrating from version 6", async () => {
    const name = `cuanku-migration-${crypto.randomUUID()}`;
    databaseNames.push(name);
    let legacy: IDBPDatabase<CuankuDB> | undefined;
    let upgraded: IDBPDatabase<CuankuDB> | undefined;
    try {
      legacy = await openDB<CuankuDB>(name, 6, {
        upgrade(db) {
          db.createObjectStore("wallets", { keyPath: "id" });
          db.createObjectStore("transactions", { keyPath: "id" });
          db.createObjectStore("categories", { keyPath: "id" });
          db.createObjectStore("budgets", { keyPath: "id" });
          db.createObjectStore("exchangeRate", { keyPath: "id" });
          db.createObjectStore("exchangeRateHistory", { keyPath: "id" });
          db.createObjectStore("transfers", { keyPath: "id" });
          db.createObjectStore("recurringRules", { keyPath: "id" });
          db.createObjectStore("recurringDrafts", { keyPath: "id" });
          db.createObjectStore("meta");
        },
      });
      await legacy.put("meta", 3, "schemaVersion");
      legacy.close();
      legacy = undefined;

      upgraded = await openDB<CuankuDB>(name, DATABASE_SCHEMA_VERSION, {
        upgrade(db, oldVersion, _newVersion, transaction) {
          applyCuankuMigrations(db, oldVersion, transaction);
        },
      });

      expect(await upgraded.get("meta", "schemaVersion")).toBe(DATABASE_SCHEMA_VERSION);
    } finally {
      legacy?.close();
      upgraded?.close();
    }
  });

  it("preserves existing transactions and records the current schema version", async () => {
    const name = `cuanku-migration-${crypto.randomUUID()}`;
    databaseNames.push(name);
    const transaction: TransactionRecord = {
      id: "transaction-1",
      walletId: "wallet-1",
      type: "expense",
      amount: 1250,
      categoryId: "expense-food",
      date: "2026-11-27T12:00:00.000Z",
      createdAt: "2026-11-27T12:00:00.000Z",
      updatedAt: "2026-11-27T12:00:00.000Z",
    };
    const budget = {
      id: "budget-1",
      walletId: "wallet-1",
      categoryId: "expense-food",
      month: "2026-11",
      amount: 5000,
      createdAt: "2026-11-01T00:00:00.000Z",
      updatedAt: "2026-11-01T00:00:00.000Z",
    };

    let legacy: IDBPDatabase<CuankuDB> | undefined;
    let upgraded: IDBPDatabase<CuankuDB> | undefined;
    try {
      legacy = await openDB<CuankuDB>(name, 2, {
        upgrade(db, oldVersion) {
          if (oldVersion < 1) {
            db.createObjectStore("wallets", { keyPath: "id" });
            db.createObjectStore("transactions", { keyPath: "id" });
            db.createObjectStore("categories", { keyPath: "id" });
            db.createObjectStore("exchangeRate", { keyPath: "id" });
            db.createObjectStore("meta");
          }
          if (oldVersion < 2) db.createObjectStore("budgets", { keyPath: "id" });
        },
      });
      await legacy.put("transactions", transaction);
      await legacy.put("budgets", budget);
      legacy.close();
      legacy = undefined;

      upgraded = await openDB<CuankuDB>(name, DATABASE_SCHEMA_VERSION, {
        upgrade(db, oldVersion, _newVersion, upgradeTransaction) {
          applyCuankuMigrations(db, oldVersion, upgradeTransaction);
        },
      });

      expect(await upgraded.get("transactions", transaction.id)).toEqual(transaction);
      expect(await upgraded.get("budgets", budget.id)).toMatchObject({
        ...budget,
        alertThresholds: [80, 100],
      });
      expect(await upgraded.get("meta", "schemaVersion")).toBe(DATABASE_SCHEMA_VERSION);
      expect(upgraded.objectStoreNames.contains("exchangeRateHistory")).toBe(true);
      expect(upgraded.objectStoreNames.contains("transfers")).toBe(true);
      expect(upgraded.objectStoreNames.contains("recurringRules")).toBe(true);
      expect(upgraded.objectStoreNames.contains("recurringDrafts")).toBe(true);
      expect(upgraded.objectStoreNames.contains("debts")).toBe(true);
      expect(upgraded.objectStoreNames.contains("debtPayments")).toBe(true);
      expect(upgraded.objectStoreNames.contains("investments")).toBe(true);
      expect(upgraded.objectStoreNames.contains("investmentTrades")).toBe(true);
      expect(upgraded.objectStoreNames.contains("investmentPrices")).toBe(true);
    } finally {
      legacy?.close();
      upgraded?.close();
    }
  });

  it("adds investment stores to version 9 without changing existing debt data", async () => {
    const name = `cuanku-migration-${crypto.randomUUID()}`;
    databaseNames.push(name);
    const debt: DebtRecord = {
      id: "debt-1",
      direction: "payable",
      counterparty: "Rina",
      currency: "IDR",
      principal: 1000,
      date: "2026-11-20",
      openingBalance: true,
      createdAt: "2026-11-20T00:00:00.000Z",
      updatedAt: "2026-11-20T00:00:00.000Z",
    };
    let legacy: IDBPDatabase<CuankuDB> | undefined;
    let upgraded: IDBPDatabase<CuankuDB> | undefined;
    try {
      legacy = await openDB<CuankuDB>(name, 9, {
        upgrade(db) {
          for (const store of [
            "wallets",
            "transactions",
            "debts",
            "debtPayments",
            "categories",
            "budgets",
            "exchangeRate",
            "exchangeRateHistory",
            "transfers",
            "recurringRules",
            "recurringDrafts",
            "meta",
          ] as const) {
            db.createObjectStore(store, store === "meta" ? undefined : { keyPath: "id" });
          }
        },
      });
      await legacy.put("debts", debt);
      legacy.close();
      legacy = undefined;

      upgraded = await openDB<CuankuDB>(name, DATABASE_SCHEMA_VERSION, {
        upgrade(db, oldVersion, _newVersion, transaction) {
          applyCuankuMigrations(db, oldVersion, transaction);
        },
      });

      expect(await upgraded.get("debts", debt.id)).toEqual(debt);
      expect(upgraded.objectStoreNames.contains("investments")).toBe(true);
      expect(upgraded.objectStoreNames.contains("investmentTrades")).toBe(true);
      expect(upgraded.objectStoreNames.contains("investmentPrices")).toBe(true);
      expect(upgraded.objectStoreNames.contains("overtime")).toBe(true);
      expect(await upgraded.get("meta", "schemaVersion")).toBe(DATABASE_SCHEMA_VERSION);
    } finally {
      legacy?.close();
      upgraded?.close();
    }
  });

  it("does not save a sale that exceeds the position's remaining units", async () => {
    const now = "2026-11-20T00:00:00.000Z";
    const wallet: WalletRecord = {
      id: "wallet-investment-test",
      name: "Tunai",
      currency: "JPY",
      openingBalance: 100000,
      kind: "cash",
      createdAt: now,
      updatedAt: now,
    };
    const investment: InvestmentRecord = {
      id: "investment-test",
      name: "Aset",
      assetType: "stock",
      currency: "JPY",
      createdAt: now,
      updatedAt: now,
    };
    const buy: InvestmentTradeRecord = {
      id: "investment-buy",
      investmentId: investment.id,
      type: "buy",
      quantity: 1,
      unitPrice: 1000,
      fee: 0,
      date: "2026-11-20",
      walletId: wallet.id,
      createdAt: now,
      updatedAt: now,
    };
    const oversell: InvestmentTradeRecord = {
      ...buy,
      id: "investment-oversell",
      type: "sell",
      quantity: 2,
      date: "2026-11-21",
    };

    await replaceAllData({
      wallets: [wallet],
      transactions: [],
      debts: [],
      debtPayments: [],
      investments: [],
      investmentTrades: [],
      investmentPrices: [],
      categories: [],
      budgets: [],
    });
    await saveInvestment(investment);
    await saveInvestmentTrade(buy);

    const updatedBuy: InvestmentTradeRecord = {
      ...buy,
      quantity: 1.5,
      unitPrice: 1200,
      fee: 10,
      note: "Diperbarui",
      updatedAt: "2026-11-21T00:00:00.000Z",
    };
    await saveInvestmentTrade(updatedBuy);
    expect(await getInvestmentTrades()).toEqual([updatedBuy]);

    await expect(saveInvestmentTrade(oversell)).rejects.toThrow(/melebihi unit/i);
    expect(await getInvestmentTrades()).toEqual([updatedBuy]);
  });
});

describe("overtime entries", () => {
  const now = "2026-11-30T00:00:00.000Z";

  function makeEntry(date: string, minutes: number, id = date): OvertimeEntry {
    return { id, date, minutes, createdAt: now, updatedAt: now };
  }

  it("round-trips save, update, and delete with date ordering", async () => {
    await saveOvertimeEntry(makeEntry("2026-11-03", 45));
    await saveOvertimeEntry(makeEntry("2026-11-02", 90));
    expect((await getOvertimeEntries()).map((entry) => entry.date)).toEqual([
      "2026-11-02",
      "2026-11-03",
    ]);

    await saveOvertimeEntry({ ...makeEntry("2026-11-02", 150), updatedAt: "2026-11-30T06:00:00.000Z" });
    const updated = await getOvertimeEntries();
    expect(updated.map((entry) => entry.date)).toEqual(["2026-11-02", "2026-11-03"]);
    expect(updated[0].minutes).toBe(150);

    await deleteOvertimeEntry("2026-11-02");
    expect((await getOvertimeEntries()).map((entry) => entry.date)).toEqual(["2026-11-03"]);
  });

  it("rejects entries that violate the invariants", async () => {
    await expect(saveOvertimeEntry(makeEntry("2026-11-02", 0))).rejects.toThrow();
    await expect(saveOvertimeEntry(makeEntry("2026-11-02", 1441))).rejects.toThrow();
    await expect(saveOvertimeEntry(makeEntry("2026-11-02", 90, "other-id"))).rejects.toThrow();
  });

  it("keeps the reminder enabled by default and persists explicit changes", async () => {
    expect(await getOvertimeReminderEnabled()).toBe(true);
    await putBackupMetadata(null, undefined, false);
    expect(await getOvertimeReminderEnabled()).toBe(false);
    await putBackupMetadata(null, undefined, true);
    expect(await getOvertimeReminderEnabled()).toBe(true);
  });

  it("adds the overtime store when migrating from version 10", async () => {
    const name = `cuanku-migration-${crypto.randomUUID()}`;
    databaseNames.push(name);
    let legacy: IDBPDatabase<CuankuDB> | undefined;
    let upgraded: IDBPDatabase<CuankuDB> | undefined;
    try {
      legacy = await openDB<CuankuDB>(name, 10, {
        upgrade(db) {
          db.createObjectStore("wallets", { keyPath: "id" });
          db.createObjectStore("transactions", { keyPath: "id" });
          db.createObjectStore("categories", { keyPath: "id" });
          db.createObjectStore("exchangeRate", { keyPath: "id" });
          db.createObjectStore("meta");
          db.createObjectStore("budgets", { keyPath: "id" });
          db.createObjectStore("exchangeRateHistory", { keyPath: "id" });
          db.createObjectStore("transfers", { keyPath: "id" });
          db.createObjectStore("recurringRules", { keyPath: "id" });
          db.createObjectStore("recurringDrafts", { keyPath: "id" });
          db.createObjectStore("debts", { keyPath: "id" });
          db.createObjectStore("debtPayments", { keyPath: "id" });
          db.createObjectStore("investments", { keyPath: "id" });
          db.createObjectStore("investmentTrades", { keyPath: "id" });
          db.createObjectStore("investmentPrices", { keyPath: "id" });
        },
      });
      await legacy.put("budgets", {
        id: "budget-1",
        walletId: "wallet-1",
        categoryId: "expense-food",
        month: "2026-11",
        amount: 5000,
        createdAt: now,
        updatedAt: now,
      });
      legacy.close();
      legacy = undefined;

      upgraded = await openDB<CuankuDB>(name, DATABASE_SCHEMA_VERSION, {
        upgrade(db, oldVersion, _newVersion, transaction) {
          applyCuankuMigrations(db, oldVersion, transaction);
        },
      });

      expect(await upgraded.get("meta", "schemaVersion")).toBe(DATABASE_SCHEMA_VERSION);
      expect(await upgraded.get("budgets", "budget-1")).toBeDefined();
      expect(await upgraded.getAll("overtime")).toEqual([]);
    } finally {
      legacy?.close();
      upgraded?.close();
    }
  });
});
