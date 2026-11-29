import { describe, expect, it } from "vitest";
import type {
  InvestmentPriceRecord,
  InvestmentRecord,
  InvestmentTradeRecord,
} from "./models";
import {
  calculateInvestmentHolding,
  getInvestmentTradeCashAmount,
  getInvestmentWalletMovements,
} from "./investments";

const investment: InvestmentRecord = {
  id: "asset-1",
  name: "Fund",
  assetType: "mutual_fund",
  currency: "IDR",
  createdAt: "2026-11-01T00:00:00.000Z",
  updatedAt: "2026-11-01T00:00:00.000Z",
};

const tradeBase = {
  investmentId: investment.id,
  walletId: "wallet-1",
  note: undefined,
  createdAt: "2026-11-01T00:00:00.000Z",
  updatedAt: "2026-11-01T00:00:00.000Z",
};

describe("investment portfolio calculations", () => {
  it("uses weighted-average cost for remaining units and marks gains unrealized", () => {
    const trades: InvestmentTradeRecord[] = [
      { ...tradeBase, id: "buy-1", type: "buy", date: "2026-11-01", quantity: 10, unitPrice: 100, fee: 10 },
      { ...tradeBase, id: "buy-2", type: "buy", date: "2026-11-02", quantity: 10, unitPrice: 200, fee: 10 },
      { ...tradeBase, id: "sell-1", type: "sell", date: "2026-11-03", quantity: 5, unitPrice: 300, fee: 5 },
      { ...tradeBase, id: "dividend-1", type: "dividend", date: "2026-11-04", amount: 100 },
    ];
    const prices: InvestmentPriceRecord[] = [{
      id: "price-1",
      investmentId: investment.id,
      unitPrice: 200,
      date: "2026-11-05",
      source: "Manual",
      createdAt: "2026-11-05T00:00:00.000Z",
    }];

    expect(calculateInvestmentHolding(investment, trades, prices)).toMatchObject({
      quantity: 15,
      costBasis: 2265,
      averageCost: 151,
      marketValue: 3000,
      unrealizedGain: 735,
      dividends: 100,
    });
  });

  it("does not invent a market value before a manual price is recorded", () => {
    const holding = calculateInvestmentHolding(investment, [], []);
    expect(holding.marketValue).toBeNull();
    expect(holding.unrealizedGain).toBeNull();
  });

  it("rejects selling more units than held", () => {
    const trades: InvestmentTradeRecord[] = [
      { ...tradeBase, id: "sell-1", type: "sell", date: "2026-11-01", quantity: 1, unitPrice: 100, fee: 0 },
    ];
    expect(() => calculateInvestmentHolding(investment, trades, [])).toThrow(/melebihi unit/i);
  });

  it("moves only linked wallet cash and includes fees in trade amounts", () => {
    const trades: InvestmentTradeRecord[] = [
      { ...tradeBase, id: "buy-1", type: "buy", date: "2026-11-01", quantity: 2, unitPrice: 100, fee: 5 },
      { ...tradeBase, id: "sell-1", type: "sell", date: "2026-11-02", quantity: 1, unitPrice: 150, fee: 10 },
      { ...tradeBase, id: "dividend-1", type: "dividend", date: "2026-11-03", amount: 20 },
      { ...tradeBase, id: "unlinked", type: "dividend", date: "2026-11-04", amount: 50, walletId: undefined },
    ];

    expect(trades.map(getInvestmentTradeCashAmount)).toEqual([205, 140, 20, 50]);
    expect(getInvestmentWalletMovements(trades)).toEqual([
      { walletId: "wallet-1", direction: "out", amount: 205 },
      { walletId: "wallet-1", direction: "in", amount: 140 },
      { walletId: "wallet-1", direction: "in", amount: 20 },
    ]);
  });
});
