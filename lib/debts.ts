import type { DebtPaymentRecord, DebtRecord } from "./models";
import type { DebtWalletMovement } from "./domain";

export type DebtStatus = "unpaid" | "partial" | "overdue" | "settled";

export function getDebtPaidAmount(debtId: string, payments: DebtPaymentRecord[]) {
  return payments
    .filter((payment) => payment.debtId === debtId)
    .reduce((total, payment) => total + payment.amount, 0);
}

export function getDebtRemainingAmount(debt: DebtRecord, payments: DebtPaymentRecord[]) {
  return Math.max(0, debt.principal - getDebtPaidAmount(debt.id, payments));
}

export function getDebtStatus(
  debt: DebtRecord,
  payments: DebtPaymentRecord[],
  today: string,
): DebtStatus {
  const paid = getDebtPaidAmount(debt.id, payments);
  if (paid >= debt.principal) return "settled";
  if (debt.dueDate && debt.dueDate < today) return "overdue";
  return paid > 0 ? "partial" : "unpaid";
}

export function getDebtWalletMovements(
  debts: DebtRecord[],
  payments: DebtPaymentRecord[],
): DebtWalletMovement[] {
  const debtsById = new Map(debts.map((debt) => [debt.id, debt]));
  const movements: DebtWalletMovement[] = [];

  for (const debt of debts) {
    if (!debt.openingBalance && debt.walletId) {
      movements.push({
        walletId: debt.walletId,
        direction: debt.direction === "payable" ? "in" : "out",
        amount: debt.principal,
      });
    }
  }
  for (const payment of payments) {
    const debt = debtsById.get(payment.debtId);
    if (!debt || !payment.walletId) continue;
    movements.push({
      walletId: payment.walletId,
      direction: debt.direction === "payable" ? "out" : "in",
      amount: payment.amount,
    });
  }
  return movements;
}
