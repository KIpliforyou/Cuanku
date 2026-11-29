import "fake-indexeddb/auto";
import { deleteDB, openDB } from "idb";
import { afterEach, describe, expect, it } from "vitest";
import {
  applyCuankuMigrations,
  DATABASE_SCHEMA_VERSION,
  getInvestmentTrades,
  replaceAllData,
  saveInvestment,
  saveInvestmentTrade,
} from "./storage";
import type { CuankuDB } from "./storage";
import type { IDBPDatabase } from "idb";
import type {
  DebtRecord,
  InvestmentRecord,
  InvestmentTradeRecord,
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
      expect(await upgraded.get("meta", "schemaVersion")).toBe(10);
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

    await expect(saveInvestmentTrade(oversell)).rejects.toThrow(/melebihi unit/i);
    expect(await getInvestmentTrades()).toEqual([buy]);
  });
});
