import type {
  InvestmentPriceRecord,
  InvestmentRecord,
  InvestmentTradeRecord,
} from "./models";
import type { WalletBalanceMovement } from "./domain";

export type InvestmentHolding = {
  investment: InvestmentRecord;
  quantity: number;
  costBasis: number;
  averageCost: number;
  currentPrice: InvestmentPriceRecord | null;
  marketValue: number | null;
  unrealizedGain: number | null;
  unrealizedGainPercent: number | null;
  dividends: number;
};

export function roundInvestmentQuantity(quantity: number) {
  return Math.round((quantity + Number.EPSILON) * 100_000_000) / 100_000_000;
}

export function getInvestmentTradeGross(trade: InvestmentTradeRecord) {
  if (trade.type === "dividend") return trade.amount;
  const gross = Math.round(trade.quantity * trade.unitPrice);
  if (!Number.isSafeInteger(gross) || gross <= 0) {
    throw new Error("Nominal transaksi investasi melebihi batas yang didukung.");
  }
  return gross;
}

export function getInvestmentTradeCashAmount(trade: InvestmentTradeRecord) {
  if (trade.type === "dividend") return trade.amount;
  const gross = getInvestmentTradeGross(trade);
  if (trade.type === "sell" && trade.fee >= gross) {
    throw new Error("Biaya jual harus lebih kecil daripada nilai penjualan.");
  }
  const amount = trade.type === "buy" ? gross + trade.fee : gross - trade.fee;
  if (!Number.isSafeInteger(amount) || amount <= 0) {
    throw new Error("Nominal bersih transaksi investasi tidak valid.");
  }
  return amount;
}

export function getInvestmentWalletMovements(
  trades: InvestmentTradeRecord[],
): WalletBalanceMovement[] {
  return trades.flatMap((trade) => trade.walletId
    ? [{
        walletId: trade.walletId,
        direction: trade.type === "buy" ? "out" as const : "in" as const,
        amount: getInvestmentTradeCashAmount(trade),
      }]
    : []);
}

export function calculateInvestmentHolding(
  investment: InvestmentRecord,
  trades: InvestmentTradeRecord[],
  prices: InvestmentPriceRecord[],
): InvestmentHolding {
  const orderedTrades = trades
    .filter((trade) => trade.investmentId === investment.id)
    .sort((a, b) =>
      a.date.localeCompare(b.date) ||
      a.createdAt.localeCompare(b.createdAt) ||
      a.id.localeCompare(b.id),
    );
  let quantity = 0;
  let costBasis = 0;
  let dividends = 0;

  for (const trade of orderedTrades) {
    if (trade.type === "buy") {
      quantity = roundInvestmentQuantity(quantity + trade.quantity);
      costBasis += getInvestmentTradeCashAmount(trade);
      if (!Number.isSafeInteger(costBasis)) {
        throw new Error(`Modal posisi ${investment.name} melebihi batas yang didukung.`);
      }
    } else if (trade.type === "sell") {
      getInvestmentTradeCashAmount(trade);
      if (trade.quantity > quantity + 0.00000001) {
        throw new Error(`Penjualan ${investment.name} melebihi unit yang dimiliki.`);
      }
      const allocatedCost = Math.round(costBasis * (trade.quantity / quantity));
      quantity = roundInvestmentQuantity(quantity - trade.quantity);
      costBasis = Math.max(0, costBasis - allocatedCost);
      if (quantity === 0) costBasis = 0;
    } else {
      dividends += trade.amount;
      if (!Number.isSafeInteger(dividends)) {
        throw new Error(`Total dividen ${investment.name} melebihi batas yang didukung.`);
      }
    }
  }

  const currentPrice = [...prices]
    .filter((price) => price.investmentId === investment.id)
    .sort((a, b) =>
      b.date.localeCompare(a.date) ||
      b.createdAt.localeCompare(a.createdAt) ||
      b.id.localeCompare(a.id),
    )[0] ?? null;
  const marketValue = currentPrice ? Math.round(quantity * currentPrice.unitPrice) : null;
  if (marketValue !== null && !Number.isSafeInteger(marketValue)) {
    throw new Error(`Nilai pasar ${investment.name} melebihi batas yang didukung.`);
  }
  const unrealizedGain = marketValue === null ? null : marketValue - costBasis;

  return {
    investment,
    quantity,
    costBasis,
    averageCost: quantity > 0 ? costBasis / quantity : 0,
    currentPrice,
    marketValue,
    unrealizedGain,
    unrealizedGainPercent: unrealizedGain !== null && costBasis > 0
      ? unrealizedGain / costBasis * 100
      : null,
    dividends,
  };
}

export function calculateInvestmentHoldings(
  investments: InvestmentRecord[],
  trades: InvestmentTradeRecord[],
  prices: InvestmentPriceRecord[],
) {
  return investments.map((investment) =>
    calculateInvestmentHolding(investment, trades, prices),
  );
}
