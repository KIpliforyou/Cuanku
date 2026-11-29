import { describe, expect, it } from "vitest";
import { calculateWalletBalance, type Wallet } from "./domain";
import {
  getDebtPaidAmount,
  getDebtRemainingAmount,
  getDebtStatus,
  getDebtWalletMovements,
} from "./debts";
import type { DebtPaymentRecord, DebtRecord } from "./models";

const debt: DebtRecord = {
  id: "debt-1",
  direction: "payable",
  counterparty: "Rina",
  currency: "JPY",
  principal: 10000,
  date: "2026-11-20",
  dueDate: "2026-12-20",
  openingBalance: false,
  walletId: "cash",
  createdAt: "2026-11-20T00:00:00.000Z",
  updatedAt: "2026-11-20T00:00:00.000Z",
};

const payments: DebtPaymentRecord[] = [{
  id: "payment-1",
  debtId: debt.id,
  amount: 2500,
  date: "2026-11-25",
  walletId: "cash",
  createdAt: "2026-11-25T00:00:00.000Z",
  updatedAt: "2026-11-25T00:00:00.000Z",
}];

describe("debt ledger calculations", () => {
  it("calculates paid amount, remaining balance, and status", () => {
    expect(getDebtPaidAmount(debt.id, payments)).toBe(2500);
    expect(getDebtRemainingAmount(debt, payments)).toBe(7500);
    expect(getDebtStatus(debt, payments, "2026-11-29")).toBe("partial");
    expect(getDebtStatus(debt, payments, "2026-12-21")).toBe("overdue");
    expect(getDebtStatus(debt, [
      ...payments,
      { ...payments[0], id: "payment-2", amount: 7500 },
    ], "2026-12-21")).toBe("settled");
  });

  it("applies borrowing and repayments to the linked wallet, not income or expense reports", () => {
    const wallet: Wallet = { id: "cash", currency: "JPY", openingBalance: 1000 };
    const movements = getDebtWalletMovements([debt], payments);

    expect(movements).toEqual([
      { walletId: "cash", direction: "in", amount: 10000 },
      { walletId: "cash", direction: "out", amount: 2500 },
    ]);
    expect(calculateWalletBalance(wallet, [], [], movements)).toBe(8500);
  });

  it("treats lending and collected principal as cash movements, and opening balances as records only", () => {
    const receivable: DebtRecord = {
      ...debt,
      id: "debt-2",
      direction: "receivable",
      principal: 5000,
      openingBalance: false,
    };
    const oldDebt: DebtRecord = {
      ...receivable,
      id: "debt-3",
      principal: 2000,
      openingBalance: true,
      walletId: undefined,
    };
    const collection: DebtPaymentRecord = {
      ...payments[0],
      id: "payment-2",
      debtId: receivable.id,
      amount: 1500,
    };

    expect(getDebtWalletMovements([receivable, oldDebt], [collection])).toEqual([
      { walletId: "cash", direction: "out", amount: 5000 },
      { walletId: "cash", direction: "in", amount: 1500 },
    ]);
  });
});
