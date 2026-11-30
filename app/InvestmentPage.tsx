"use client";

import { useState, type FormEvent } from "react";
import { Download, Pencil, Plus, TrendingUp, Trash2, X } from "lucide-react";
import { createInvestmentCsv, type CsvInvestmentEntry } from "../lib/csv";
import {
  calculateInvestmentHoldings,
  getInvestmentTradeGross,
  roundInvestmentQuantity,
} from "../lib/investments";
import { formatMoney, type Currency } from "../lib/domain";
import {
  INVESTMENT_ASSET_TYPES,
  type InvestmentAssetType,
  type InvestmentPriceRecord,
  type InvestmentRecord,
  type InvestmentTradeRecord,
  type WalletRecord,
} from "../lib/models";
import {
  deleteInvestment,
  deleteInvestmentPrice,
  deleteInvestmentTrade,
  saveInvestment,
  saveInvestmentPrice,
  saveInvestmentTrade,
} from "../lib/storage";
import { getTokyoDateString } from "../lib/exchange-rate";

type Props = {
  investments: InvestmentRecord[];
  trades: InvestmentTradeRecord[];
  prices: InvestmentPriceRecord[];
  wallets: WalletRecord[];
  onDataChange: () => Promise<void>;
};

const assetTypeLabels: Record<InvestmentAssetType, string> = {
  stock: "Saham",
  mutual_fund: "Reksa dana",
  etf: "ETF",
  gold: "Emas",
  bond: "Obligasi",
  crypto: "Kripto",
  other: "Lainnya",
};

const tradeTypeLabels = {
  buy: "Beli",
  sell: "Jual",
  dividend: "Dividen",
} as const;

function formatQuantity(quantity: number) {
  return new Intl.NumberFormat("id-ID", { maximumFractionDigits: 8 }).format(quantity);
}

export default function InvestmentPage({
  investments,
  trades,
  prices,
  wallets,
  onDataChange,
}: Props) {
  const cashWallets = wallets.filter((wallet) => wallet.kind !== "credit");
  const holdings = calculateInvestmentHoldings(investments, trades, prices);
  const [assetFormOpen, setAssetFormOpen] = useState(false);
  const [editingAsset, setEditingAsset] = useState<InvestmentRecord | null>(null);
  const [assetName, setAssetName] = useState("");
  const [assetType, setAssetType] = useState<InvestmentAssetType>("stock");
  const [assetCurrency, setAssetCurrency] = useState<Currency>("IDR");
  const [tradeInvestment, setTradeInvestment] = useState<InvestmentRecord | null>(null);
  const [editingTrade, setEditingTrade] = useState<InvestmentTradeRecord | null>(null);
  const [tradeType, setTradeType] = useState<InvestmentTradeRecord["type"]>("buy");
  const [tradeQuantity, setTradeQuantity] = useState("");
  const [tradeUnitPrice, setTradeUnitPrice] = useState("");
  const [tradeFee, setTradeFee] = useState("0");
  const [tradeAmount, setTradeAmount] = useState("");
  const [tradeDate, setTradeDate] = useState(getTokyoDateString);
  const [tradeWalletId, setTradeWalletId] = useState("");
  const [tradeNote, setTradeNote] = useState("");
  const [priceInvestment, setPriceInvestment] = useState<InvestmentRecord | null>(null);
  const [priceUnitInput, setPriceUnitInput] = useState("");
  const [priceDate, setPriceDate] = useState(getTokyoDateString);
  const [priceSource, setPriceSource] = useState("Manual");
  const [message, setMessage] = useState("");
  const today = getTokyoDateString();

  function openAssetForm(investment?: InvestmentRecord) {
    setEditingAsset(investment ?? null);
    setAssetName(investment?.name ?? "");
    setAssetType(investment?.assetType ?? "stock");
    setAssetCurrency(investment?.currency ?? "IDR");
    setAssetFormOpen(true);
    setTradeInvestment(null);
    setEditingTrade(null);
    setPriceInvestment(null);
    setMessage("");
  }

  async function submitAsset(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const now = new Date().toISOString();
    try {
      await saveInvestment({
        id: editingAsset?.id ?? crypto.randomUUID(),
        name: assetName.trim(),
        assetType,
        currency: assetCurrency,
        createdAt: editingAsset?.createdAt ?? now,
        updatedAt: now,
      });
      await onDataChange();
      setAssetFormOpen(false);
      setEditingAsset(null);
      setMessage(editingAsset ? "Aset berhasil diperbarui." : "Aset berhasil ditambahkan.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Aset gagal disimpan.");
    }
  }

  function openTradeForm(
    investment: InvestmentRecord,
    requestedType: InvestmentTradeRecord["type"] = "buy",
    trade?: InvestmentTradeRecord,
  ) {
    setTradeInvestment(investment);
    setEditingTrade(trade ?? null);
    setTradeType(trade?.type ?? requestedType);
    setTradeQuantity(trade && trade.type !== "dividend" ? String(trade.quantity) : "");
    setTradeUnitPrice(trade && trade.type !== "dividend" ? String(trade.unitPrice) : "");
    setTradeFee(trade && trade.type !== "dividend" ? String(trade.fee) : "0");
    setTradeAmount(trade?.type === "dividend" ? String(trade.amount) : "");
    setTradeDate(trade?.date ?? getTokyoDateString());
    setTradeWalletId(trade
      ? trade.walletId ?? ""
      : cashWallets.find((wallet) => wallet.currency === investment.currency)?.id ?? "");
    setTradeNote(trade?.note ?? "");
    setAssetFormOpen(false);
    setPriceInvestment(null);
    setMessage("");
  }

  async function submitTrade(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!tradeInvestment) return;
    const now = new Date().toISOString();
    const common = {
      id: editingTrade?.id ?? crypto.randomUUID(),
      investmentId: tradeInvestment.id,
      date: tradeDate,
      walletId: tradeWalletId || undefined,
      note: tradeNote.trim() || undefined,
      createdAt: editingTrade?.createdAt ?? now,
      updatedAt: now,
    };
    let trade: InvestmentTradeRecord;
    if (tradeType === "dividend") {
      const amount = Number(tradeAmount);
      if (!Number.isSafeInteger(amount) || amount <= 0) {
        setMessage("Nominal dividen harus berupa bilangan bulat positif.");
        return;
      }
      trade = { ...common, type: "dividend", amount };
    } else {
      const quantity = Number(tradeQuantity);
      const unitPrice = Number(tradeUnitPrice);
      const fee = Number(tradeFee);
      if (
        !Number.isFinite(quantity) ||
        quantity <= 0 ||
        roundInvestmentQuantity(quantity) !== quantity ||
        !Number.isSafeInteger(unitPrice) ||
        unitPrice <= 0 ||
        !Number.isSafeInteger(fee) ||
        fee < 0
      ) {
        setMessage("Periksa jumlah unit, harga per unit, dan biaya transaksi.");
        return;
      }
      trade = { ...common, type: tradeType, quantity, unitPrice, fee };
    }
    try {
      await saveInvestmentTrade(trade);
      await onDataChange();
      setTradeInvestment(null);
      setEditingTrade(null);
      setMessage(editingTrade
        ? `${tradeTypeLabels[tradeType]} investasi berhasil diperbarui.`
        : `${tradeTypeLabels[tradeType]} investasi berhasil dicatat.`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Transaksi investasi gagal disimpan.");
    }
  }

  function openPriceForm(investment: InvestmentRecord) {
    const latestPrice = prices
      .filter((price) => price.investmentId === investment.id)
      .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt))[0];
    setPriceInvestment(investment);
    setPriceUnitInput(latestPrice ? String(latestPrice.unitPrice) : "");
    setPriceDate(getTokyoDateString());
    setPriceSource("Manual");
    setAssetFormOpen(false);
    setTradeInvestment(null);
    setEditingTrade(null);
    setMessage("");
  }

  async function submitPrice(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!priceInvestment) return;
    const unitPrice = Number(priceUnitInput);
    if (!Number.isSafeInteger(unitPrice) || unitPrice <= 0 || !priceSource.trim()) {
      setMessage("Harga harus bilangan bulat positif dan sumber harga wajib diisi.");
      return;
    }
    try {
      await saveInvestmentPrice({
        id: crypto.randomUUID(),
        investmentId: priceInvestment.id,
        unitPrice,
        date: priceDate,
        source: priceSource.trim(),
        createdAt: new Date().toISOString(),
      });
      await onDataChange();
      setPriceInvestment(null);
      setMessage("Harga manual berhasil dicatat.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Harga gagal disimpan.");
    }
  }

  async function removeInvestment(investment: InvestmentRecord) {
    if (!window.confirm(`Hapus ${investment.name} beserta semua transaksi dan riwayat harganya? Saldo dompet akan dihitung ulang.`)) return;
    try {
      await deleteInvestment(investment.id);
      await onDataChange();
      setMessage("Aset dan seluruh riwayatnya dihapus.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Aset gagal dihapus.");
    }
  }

  async function removeTrade(trade: InvestmentTradeRecord) {
    if (!window.confirm("Hapus transaksi investasi ini? Saldo dompet dan posisi akan dihitung ulang.")) return;
    try {
      await deleteInvestmentTrade(trade.id);
      await onDataChange();
      if (editingTrade?.id === trade.id) {
        setEditingTrade(null);
        setTradeInvestment(null);
      }
      setMessage("Transaksi investasi dihapus.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Transaksi investasi gagal dihapus.");
    }
  }

  async function removePrice(price: InvestmentPriceRecord) {
    if (!window.confirm("Hapus catatan harga ini? Nilai pasar akan memakai harga terakhir yang tersisa.")) return;
    try {
      await deleteInvestmentPrice(price.id);
      await onDataChange();
      setMessage("Catatan harga dihapus.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Catatan harga gagal dihapus.");
    }
  }

  function exportCsv() {
    const entries: CsvInvestmentEntry[] = [
      ...holdings.map((holding) => ({
        date: holding.currentPrice?.date ?? holding.investment.createdAt.slice(0, 10),
        asset: holding.investment.name,
        assetType: assetTypeLabels[holding.investment.assetType],
        currency: holding.investment.currency,
        activity: "Ringkasan posisi",
        quantity: holding.quantity,
        unitPrice: holding.currentPrice?.unitPrice,
        amount: holding.costBasis,
        marketValue: holding.marketValue ?? undefined,
        wallet: undefined,
        priceDate: holding.currentPrice?.date,
        source: holding.currentPrice?.source,
        note: undefined,
      })),
      ...trades.map((trade) => {
        const investment = investments.find((item) => item.id === trade.investmentId);
        const wallet = wallets.find((item) => item.id === trade.walletId);
        return {
          date: trade.date,
          asset: investment?.name ?? "Aset",
          assetType: investment ? assetTypeLabels[investment.assetType] : "",
          currency: investment?.currency ?? "",
          activity: tradeTypeLabels[trade.type],
          quantity: trade.type === "dividend" ? undefined : trade.quantity,
          unitPrice: trade.type === "dividend" ? undefined : trade.unitPrice,
          amount: trade.type === "dividend" ? trade.amount : getInvestmentTradeGross(trade),
          marketValue: undefined,
          fee: trade.type === "dividend" ? undefined : trade.fee,
          wallet: wallet?.name,
          priceDate: undefined,
          source: undefined,
          note: trade.note,
        };
      }),
      ...prices.map((price) => {
        const investment = investments.find((item) => item.id === price.investmentId);
        return {
          date: price.date,
          asset: investment?.name ?? "Aset",
          assetType: investment ? assetTypeLabels[investment.assetType] : "",
          currency: investment?.currency ?? "",
          activity: "Harga manual",
          quantity: undefined,
          unitPrice: price.unitPrice,
          amount: undefined,
          marketValue: undefined,
          fee: undefined,
          wallet: undefined,
          priceDate: price.date,
          source: price.source,
          note: undefined,
        };
      }),
    ];
    const csv = createInvestmentCsv(entries);
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `cuanku-investasi-${today}.csv`;
    anchor.click();
    URL.revokeObjectURL(url);
  }

  const currencySummaries = (["JPY", "IDR"] as const).map((currency) => {
    const currencyHoldings = holdings.filter((holding) => holding.investment.currency === currency);
    const pricedHoldings = currencyHoldings.filter((holding) => holding.marketValue !== null);
    const costBasis = currencyHoldings.reduce((total, holding) => total + holding.costBasis, 0);
    const pricedCostBasis = pricedHoldings.reduce((total, holding) => total + holding.costBasis, 0);
    const marketValue = pricedHoldings.reduce((total, holding) => total + (holding.marketValue ?? 0), 0);
    return {
      currency,
      count: currencyHoldings.length,
      pricedCount: pricedHoldings.length,
      costBasis,
      marketValue,
      unrealizedGain: marketValue - pricedCostBasis,
    };
  });

  const typeLabel = (investment: InvestmentRecord) => assetTypeLabels[investment.assetType];
  const walletName = (walletId?: string) =>
    wallets.find((wallet) => wallet.id === walletId)?.name ?? "Tanpa dompet";

  return (
    <section className="investment-page">
      <div className="section-heading">
        <div>
          <p className="eyebrow">Pelacak portofolio · harga diisi manual</p>
          <h2>Investasi</h2>
        </div>
        <div className="section-actions">
          <button className="secondary-button" disabled={!investments.length} onClick={exportCsv}>
            <Download size={16} /> Ekspor CSV
          </button>
          <button className="primary-button" onClick={() => openAssetForm()}>
            <Plus size={16} /> Tambah aset
          </button>
        </div>
      </div>

      <p className="section-note">
        Catatan dan estimasi saja, bukan saran investasi. Harga tidak diperbarui otomatis. Pembelian, penjualan, dan dividen tidak masuk laporan pemasukan/pengeluaran; dompet hanya berubah jika ditautkan.
      </p>

      <div className="investment-summary-grid">
        {currencySummaries.map((summary) => (
          <article className="investment-summary-card" key={summary.currency}>
            <span>{summary.currency} · {summary.count} aset</span>
            <div>
              <span>Modal posisi</span>
              <strong>{formatMoney(summary.costBasis, summary.currency)}</strong>
            </div>
            <div>
              <span>Nilai pasar tercatat ({summary.pricedCount}/{summary.count})</span>
              <strong>{formatMoney(summary.marketValue, summary.currency)}</strong>
            </div>
            <div>
              <span>Untung/rugi belum terealisasi*</span>
              <strong className={summary.unrealizedGain >= 0 ? "income" : "expense"}>
                {formatMoney(summary.unrealizedGain, summary.currency)}
              </strong>
            </div>
            <small>*Hanya aset dengan harga manual yang tercatat.</small>
          </article>
        ))}
      </div>

      {message && <p className="investment-message" role="status">{message}</p>}

      {assetFormOpen && (
        <form className="investment-form-card" onSubmit={(event) => void submitAsset(event)}>
          <div className="section-heading">
            <h3>{editingAsset ? "Ubah aset" : "Tambah aset investasi"}</h3>
            <button type="button" className="icon-button" aria-label="Tutup form aset" onClick={() => setAssetFormOpen(false)}><X size={16} /></button>
          </div>
          <div className="investment-form-grid">
            <label className="investment-field">Nama aset
              <input value={assetName} onChange={(event) => setAssetName(event.target.value)} maxLength={100} required placeholder="Contoh: Bitcoin" />
            </label>
            <label className="investment-field">Jenis aset
              <select value={assetType} onChange={(event) => setAssetType(event.target.value as InvestmentAssetType)}>
                {INVESTMENT_ASSET_TYPES.map((type) => <option value={type} key={type}>{assetTypeLabels[type]}</option>)}
              </select>
            </label>
            <label className="investment-field">Mata uang pencatatan
              <select value={assetCurrency} onChange={(event) => setAssetCurrency(event.target.value as Currency)}>
                <option value="JPY">JPY — Yen</option>
                <option value="IDR">IDR — Rupiah</option>
              </select>
            </label>
          </div>
          <button className="primary-button" type="submit">{editingAsset ? "Simpan perubahan" : "Simpan aset"}</button>
        </form>
      )}

      {tradeInvestment && (
        <form className="investment-form-card" onSubmit={(event) => void submitTrade(event)}>
          <div className="section-heading">
            <h3>{editingTrade ? "Ubah transaksi" : "Catat transaksi"} · {tradeInvestment.name}</h3>
            <button type="button" className="icon-button" aria-label="Tutup form transaksi" onClick={() => { setTradeInvestment(null); setEditingTrade(null); }}><X size={16} /></button>
          </div>
          <div className="investment-filters" aria-label="Jenis transaksi investasi">
            {(["buy", "sell", "dividend"] as const).map((type) => (
              <button type="button" className={tradeType === type ? "selected" : ""} key={type} onClick={() => setTradeType(type)}>
                {tradeTypeLabels[type]}
              </button>
            ))}
          </div>
          <div className="investment-form-grid">
            {tradeType === "dividend" ? (
              <label className="investment-field">Nominal dividen ({tradeInvestment.currency})
                <input type="number" inputMode="numeric" min="1" step="1" value={tradeAmount} onChange={(event) => setTradeAmount(event.target.value)} required placeholder="0" />
              </label>
            ) : (
              <>
                <label className="investment-field">Jumlah unit
                  <input type="number" inputMode="decimal" min="0.00000001" step="0.00000001" value={tradeQuantity} onChange={(event) => setTradeQuantity(event.target.value)} required placeholder="Contoh: 0.01" />
                </label>
                <label className="investment-field">Harga per unit ({tradeInvestment.currency})
                  <input type="number" inputMode="numeric" min="1" step="1" value={tradeUnitPrice} onChange={(event) => setTradeUnitPrice(event.target.value)} required placeholder="0" />
                </label>
                <label className="investment-field">Biaya transaksi
                  <input type="number" inputMode="numeric" min="0" step="1" value={tradeFee} onChange={(event) => setTradeFee(event.target.value)} required />
                </label>
              </>
            )}
            <label className="investment-field">Tanggal
              <input type="date" value={tradeDate} onChange={(event) => setTradeDate(event.target.value)} required />
            </label>
            <label className="investment-field">Dompet (opsional)
              <select value={tradeWalletId} onChange={(event) => setTradeWalletId(event.target.value)}>
                <option value="">Tidak mengubah saldo dompet</option>
                {cashWallets.filter((wallet) => wallet.currency === tradeInvestment.currency).map((wallet) => (
                  <option value={wallet.id} key={wallet.id}>{wallet.name}</option>
                ))}
              </select>
            </label>
            <label className="investment-field">Catatan (opsional)
              <input value={tradeNote} onChange={(event) => setTradeNote(event.target.value)} maxLength={500} placeholder="Catatan transaksi" />
            </label>
          </div>
          {tradeType !== "dividend" && Number(tradeQuantity) > 0 && Number(tradeUnitPrice) > 0 && (
            <p className="investment-inline-note">
              Nilai kotor {formatMoney(Math.round(Number(tradeQuantity) * Number(tradeUnitPrice)), tradeInvestment.currency)}
              {Number(tradeFee) > 0 ? ` · biaya ${formatMoney(Number(tradeFee), tradeInvestment.currency)}` : ""}
              {tradeType === "buy" ? " · mengurangi saldo dompet tertaut" : " · menambah saldo dompet tertaut"}
            </p>
          )}
          {tradeType === "dividend" && <p className="investment-inline-note">Dividen dicatat terpisah dari pemasukan bulanan.</p>}
          <button className="primary-button" type="submit">{editingTrade ? "Simpan perubahan" : "Simpan transaksi"}</button>
        </form>
      )}

      {priceInvestment && (
        <form className="investment-form-card" onSubmit={(event) => void submitPrice(event)}>
          <div className="section-heading">
            <h3>Catat harga manual · {priceInvestment.name}</h3>
            <button type="button" className="icon-button" aria-label="Tutup form harga" onClick={() => setPriceInvestment(null)}><X size={16} /></button>
          </div>
          <div className="investment-form-grid">
            <label className="investment-field">Harga per unit ({priceInvestment.currency})
              <input type="number" inputMode="numeric" min="1" step="1" value={priceUnitInput} onChange={(event) => setPriceUnitInput(event.target.value)} required placeholder="0" />
            </label>
            <label className="investment-field">Tanggal harga
              <input type="date" value={priceDate} onChange={(event) => setPriceDate(event.target.value)} required />
            </label>
            <label className="investment-field">Sumber harga
              <input value={priceSource} onChange={(event) => setPriceSource(event.target.value)} maxLength={100} required placeholder="Manual, bursa, atau broker" />
            </label>
          </div>
          <button className="primary-button" type="submit">Simpan harga</button>
        </form>
      )}

      {holdings.length ? (
        <div className="investment-list">
          {holdings.map((holding) => {
            const investment = holding.investment;
            const investmentTrades = trades
              .filter((trade) => trade.investmentId === investment.id)
              .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
            const investmentPrices = prices
              .filter((price) => price.investmentId === investment.id)
              .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
            return (
              <article className="investment-record" key={investment.id}>
                <div className="investment-record-main">
                  <div className="investment-record-heading">
                    <span className="investment-type">{typeLabel(investment)}</span>
                    <span>{investment.currency}</span>
                  </div>
                  <h3>{investment.name}</h3>
                  <small>
                    {formatQuantity(holding.quantity)} unit · modal tersisa {formatMoney(holding.costBasis, investment.currency)}
                    {holding.averageCost > 0 ? ` · rata-rata ${formatMoney(Math.round(holding.averageCost), investment.currency)}/unit` : ""}
                  </small>
                </div>
                <div className="investment-record-value">
                  <strong>{holding.marketValue === null ? "Belum ada harga" : formatMoney(holding.marketValue, investment.currency)}</strong>
                  <span>{holding.currentPrice ? `Harga ${formatMoney(holding.currentPrice.unitPrice, investment.currency)}/unit · ${holding.currentPrice.date}` : "Catat harga terkini untuk estimasi"}</span>
                  {holding.unrealizedGain !== null && (
                    <span className={holding.unrealizedGain >= 0 ? "income" : "expense"}>
                      {formatMoney(holding.unrealizedGain, investment.currency)}
                      {holding.unrealizedGainPercent !== null ? ` (${holding.unrealizedGainPercent.toFixed(2)}%)` : ""}
                      {" · belum terealisasi"}
                    </span>
                  )}
                  {holding.dividends > 0 && <span>Dividen tercatat {formatMoney(holding.dividends, investment.currency)}</span>}
                </div>
                <div className="investment-record-actions">
                  <button className="secondary-button" onClick={() => openTradeForm(investment)}>Catat transaksi</button>
                  <button className="secondary-button" onClick={() => openPriceForm(investment)}>Catat harga</button>
                  <button className="icon-button" onClick={() => openAssetForm(investment)} aria-label={`Ubah aset ${investment.name}`}><Pencil size={16} /></button>
                  <button className="icon-button danger" onClick={() => void removeInvestment(investment)} aria-label={`Hapus aset ${investment.name}`}><Trash2 size={16} /></button>
                </div>
                <details className="investment-history">
                  <summary>Riwayat transaksi dan harga ({investmentTrades.length + investmentPrices.length})</summary>
                  {investmentTrades.map((trade) => (
                    <div className="investment-history-item" key={trade.id}>
                      <span>
                        {trade.date} · {tradeTypeLabels[trade.type]} · {trade.type === "dividend"
                          ? formatMoney(trade.amount, investment.currency)
                          : `${formatQuantity(trade.quantity)} unit × ${formatMoney(trade.unitPrice, investment.currency)}`}
                        {trade.note ? ` · ${trade.note}` : ""}
                      </span>
                      <small>{walletName(trade.walletId)}{trade.type !== "dividend" && trade.fee ? ` · biaya ${formatMoney(trade.fee, investment.currency)}` : ""}</small>
                      <button
                        className="text-button"
                        aria-label={`Ubah transaksi ${tradeTypeLabels[trade.type]} ${investment.name}`}
                        onClick={() => openTradeForm(investment, trade.type, trade)}
                      >
                        Ubah transaksi
                      </button>
                      <button className="text-button" onClick={() => void removeTrade(trade)}>Hapus transaksi</button>
                    </div>
                  ))}
                  {investmentPrices.map((price) => (
                    <div className="investment-history-item" key={price.id}>
                      <span>{price.date} · {formatMoney(price.unitPrice, investment.currency)}/unit</span>
                      <small>Sumber: {price.source}</small>
                      <button className="text-button" onClick={() => void removePrice(price)}>Hapus harga</button>
                    </div>
                  ))}
                  {!investmentTrades.length && !investmentPrices.length && <small>Belum ada transaksi atau harga.</small>}
                </details>
              </article>
            );
          })}
        </div>
      ) : (
        <div className="empty-state">
          <div className="empty-icon"><TrendingUp /></div>
          <h2>Belum ada aset investasi</h2>
          <button className="primary-button" onClick={() => openAssetForm()}><Plus size={16} /> Tambah aset pertama</button>
        </div>
      )}
    </section>
  );
}
