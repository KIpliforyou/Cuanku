"use client";

import { useState, type FormEvent } from "react";
import { Download, HandCoins, Pencil, Plus, Trash2, X } from "lucide-react";
import { createDebtCsv, type CsvDebtEntry } from "../lib/csv";
import {
  getDebtPaidAmount,
  getDebtRemainingAmount,
  getDebtStatus,
} from "../lib/debts";
import { formatMoney, type Currency } from "../lib/domain";
import type { DebtDirection, DebtPaymentRecord, DebtRecord, WalletRecord } from "../lib/models";
import {
  deleteDebt,
  deleteDebtPayment,
  saveDebt,
  saveDebtPayment,
} from "../lib/storage";
import { getTokyoDateString } from "../lib/exchange-rate";

type Props = {
  debts: DebtRecord[];
  payments: DebtPaymentRecord[];
  wallets: WalletRecord[];
  onDataChange: () => Promise<void>;
};

const directionLabels: Record<DebtDirection, string> = {
  payable: "Saya berutang",
  receivable: "Orang berutang kepada saya",
};

const statusLabels = {
  unpaid: "Belum dibayar",
  partial: "Sebagian",
  overdue: "Terlambat",
  settled: "Lunas",
} as const;

export default function DebtPage({ debts, payments, wallets, onDataChange }: Props) {
  const cashWallets = wallets.filter((wallet) => wallet.kind !== "credit");
  const [filter, setFilter] = useState<DebtDirection | "all">("all");
  const [formOpen, setFormOpen] = useState(false);
  const [editingDebt, setEditingDebt] = useState<DebtRecord | null>(null);
  const [direction, setDirection] = useState<DebtDirection>("payable");
  const [counterparty, setCounterparty] = useState("");
  const [description, setDescription] = useState("");
  const [currency, setCurrency] = useState<Currency>("IDR");
  const [principalInput, setPrincipalInput] = useState("");
  const [date, setDate] = useState(getTokyoDateString);
  const [dueDate, setDueDate] = useState("");
  const [openingBalance, setOpeningBalance] = useState(false);
  const [initialWalletId, setInitialWalletId] = useState("");
  const [paymentDebt, setPaymentDebt] = useState<DebtRecord | null>(null);
  const [paymentAmount, setPaymentAmount] = useState("");
  const [paymentDate, setPaymentDate] = useState(getTokyoDateString);
  const [paymentWalletId, setPaymentWalletId] = useState("");
  const [paymentNote, setPaymentNote] = useState("");
  const [message, setMessage] = useState("");

  const today = getTokyoDateString();
  const visibleDebts = [...debts]
    .filter((debt) => filter === "all" || debt.direction === filter)
    .sort((a, b) => (a.dueDate ?? "9999-12-31").localeCompare(b.dueDate ?? "9999-12-31"));

  function openDebtForm(debt?: DebtRecord, requestedDirection: DebtDirection = "payable") {
    const selectedCurrency = debt?.currency ??
      (cashWallets.some((wallet) => wallet.currency === "IDR") ? "IDR" : cashWallets[0]?.currency ?? "IDR");
    const defaultWallet = cashWallets.find((wallet) => wallet.currency === selectedCurrency);
    setEditingDebt(debt ?? null);
    setDirection(debt?.direction ?? requestedDirection);
    setCounterparty(debt?.counterparty ?? "");
    setDescription(debt?.description ?? "");
    setCurrency(selectedCurrency);
    setPrincipalInput(debt ? String(debt.principal) : "");
    setDate(debt?.date ?? getTokyoDateString());
    setDueDate(debt?.dueDate ?? "");
    setOpeningBalance(debt?.openingBalance ?? !defaultWallet);
    setInitialWalletId(debt?.walletId ?? defaultWallet?.id ?? "");
    setPaymentDebt(null);
    setFormOpen(true);
    setMessage("");
  }

  function selectCurrency(nextCurrency: Currency) {
    setCurrency(nextCurrency);
    const nextWallet = cashWallets.find((wallet) => wallet.currency === nextCurrency);
    setInitialWalletId(nextWallet?.id ?? "");
    if (!nextWallet) setOpeningBalance(true);
  }

  async function submitDebt(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const principal = Number(principalInput);
    if (
      !counterparty.trim() ||
      !Number.isSafeInteger(principal) ||
      principal <= 0 ||
      !date
    ) {
      setMessage("Periksa nama pihak, nominal, dan tanggal catatan.");
      return;
    }
    if (!openingBalance && !cashWallets.some((wallet) => wallet.id === initialWalletId && wallet.currency === currency)) {
      setMessage("Pilih dompet tunai dengan mata uang yang sama atau tandai sebagai saldo awal.");
      return;
    }

    const now = new Date().toISOString();
    const debt: DebtRecord = {
      id: editingDebt?.id ?? crypto.randomUUID(),
      direction,
      counterparty: counterparty.trim(),
      description: description.trim() || undefined,
      currency,
      principal,
      date,
      dueDate: dueDate || undefined,
      openingBalance,
      walletId: openingBalance ? undefined : initialWalletId,
      createdAt: editingDebt?.createdAt ?? now,
      updatedAt: now,
    };
    try {
      await saveDebt(debt);
      await onDataChange();
      setFormOpen(false);
      setEditingDebt(null);
      setMessage(editingDebt ? "Catatan berhasil diperbarui." : "Catatan berhasil disimpan.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Catatan gagal disimpan.");
    }
  }

  function openPaymentForm(debt: DebtRecord) {
    setPaymentDebt(debt);
    setPaymentAmount("");
    setPaymentDate(getTokyoDateString());
    setPaymentWalletId("");
    setPaymentNote("");
    setFormOpen(false);
    setMessage("");
  }

  async function submitPayment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!paymentDebt) return;
    const amount = Number(paymentAmount);
    if (
      !Number.isSafeInteger(amount) ||
      amount <= 0 ||
      amount > getDebtRemainingAmount(paymentDebt, payments) ||
      !paymentDate
    ) {
      setMessage("Nominal pembayaran harus positif dan tidak melebihi sisa saldo.");
      return;
    }
    const now = new Date().toISOString();
    const payment: DebtPaymentRecord = {
      id: crypto.randomUUID(),
      debtId: paymentDebt.id,
      amount,
      date: paymentDate,
      walletId: paymentWalletId || undefined,
      note: paymentNote.trim() || undefined,
      createdAt: now,
      updatedAt: now,
    };
    try {
      await saveDebtPayment(payment);
      await onDataChange();
      setPaymentDebt(null);
      setMessage("Pembayaran berhasil dicatat.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Pembayaran gagal disimpan.");
    }
  }

  async function removeDebt(debt: DebtRecord) {
    if (!window.confirm("Hapus catatan ini beserta semua riwayat pembayarannya? Saldo dompet akan dihitung ulang.")) return;
    try {
      await deleteDebt(debt.id);
      await onDataChange();
      setMessage("Catatan dan riwayat pembayarannya dihapus.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Catatan gagal dihapus.");
    }
  }

  async function removePayment(payment: DebtPaymentRecord) {
    if (!window.confirm("Hapus catatan pembayaran ini? Saldo dompet akan dihitung ulang.")) return;
    try {
      await deleteDebtPayment(payment.id);
      await onDataChange();
      setMessage("Pembayaran dihapus.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Pembayaran gagal dihapus.");
    }
  }

  function exportCsv() {
    const entries = debts.flatMap((debt) => {
      let remaining = debt.principal;
      const debtPayments = payments
        .filter((payment) => payment.debtId === debt.id)
        .sort((a, b) => a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt));
      const rows: CsvDebtEntry[] = [{
        date: debt.date,
        direction: directionLabels[debt.direction],
        counterparty: debt.counterparty,
        description: debt.description,
        currency: debt.currency,
        activity: debt.openingBalance ? "Saldo awal" : "Catatan baru",
        amount: debt.principal,
        remaining,
        dueDate: debt.dueDate,
        wallet: debt.walletId ? wallets.find((wallet) => wallet.id === debt.walletId)?.name : undefined,
        note: undefined,
      }];
      for (const payment of debtPayments) {
        remaining = Math.max(0, remaining - payment.amount);
        rows.push({
          date: payment.date,
          direction: directionLabels[debt.direction],
          counterparty: debt.counterparty,
          description: debt.description,
          currency: debt.currency,
          activity: "Pembayaran",
          amount: payment.amount,
          remaining,
          dueDate: debt.dueDate,
          wallet: payment.walletId ? wallets.find((wallet) => wallet.id === payment.walletId)?.name : undefined,
          note: payment.note,
        });
      }
      return rows;
    });
    const csv = createDebtCsv(entries);
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `cuanku-utang-piutang-${today}.csv`;
    anchor.click();
    URL.revokeObjectURL(url);
  }

  const currencySummaries = (["JPY", "IDR"] as const).map((currentCurrency) => {
    const currencyDebts = debts.filter((debt) => debt.currency === currentCurrency);
    return {
      currency: currentCurrency,
      payable: currencyDebts
        .filter((debt) => debt.direction === "payable")
        .reduce((total, debt) => total + getDebtRemainingAmount(debt, payments), 0),
      receivable: currencyDebts
        .filter((debt) => debt.direction === "receivable")
        .reduce((total, debt) => total + getDebtRemainingAmount(debt, payments), 0),
      overdue: currencyDebts.filter((debt) => getDebtStatus(debt, payments, today) === "overdue").length,
    };
  });

  return (
    <section className="debt-page">
      <div className="section-heading">
        <div>
          <p className="eyebrow">Saldo tercatat terpisah dari pemasukan dan pengeluaran</p>
          <h2>Utang &amp; Piutang</h2>
        </div>
        <div className="section-actions">
          <button className="secondary-button" disabled={!debts.length} onClick={exportCsv}>
            <Download size={16} /> Ekspor CSV
          </button>
          <button className="primary-button" onClick={() => openDebtForm()}>
            <Plus size={16} /> Catat utang/piutang
          </button>
        </div>
      </div>

      <div className="debt-summary-grid">
        {currencySummaries.map((summary) => (
          <article className="debt-summary-card" key={summary.currency}>
            <span>{summary.currency} · saldo terbuka</span>
            <div><span>Saya berutang</span><strong>{formatMoney(summary.payable, summary.currency)}</strong></div>
            <div><span>Piutang saya</span><strong>{formatMoney(summary.receivable, summary.currency)}</strong></div>
            <small>{summary.overdue ? `${summary.overdue} catatan terlambat` : "Tidak ada catatan terlambat"}</small>
          </article>
        ))}
      </div>

      {message && <p className="debt-message" role="status">{message}</p>}

      {formOpen && (
        <form className="debt-form-card" onSubmit={(event) => void submitDebt(event)}>
          <div className="section-heading">
            <h3>{editingDebt ? "Ubah catatan" : "Catat utang atau piutang"}</h3>
            <button type="button" className="icon-button" aria-label="Tutup form" onClick={() => setFormOpen(false)}><X size={16} /></button>
          </div>
          <div className="segmented">
            {(["payable", "receivable"] as const).map((option) => (
              <button
                type="button"
                key={option}
                className={direction === option ? "selected" : ""}
                onClick={() => setDirection(option)}
              >
                {directionLabels[option]}
              </button>
            ))}
          </div>
          <div className="debt-form-grid">
            <label className="debt-field">Nama pihak
              <input value={counterparty} onChange={(event) => setCounterparty(event.target.value)} maxLength={100} required placeholder="Contoh: Rina" />
            </label>
            <label className="debt-field">Keterangan (opsional)
              <input value={description} onChange={(event) => setDescription(event.target.value)} maxLength={200} placeholder="Contoh: Patungan tiket" />
            </label>
            <label className="debt-field">Mata uang
              <select value={currency} onChange={(event) => selectCurrency(event.target.value as Currency)}>
                <option value="JPY">JPY — Yen</option>
                <option value="IDR">IDR — Rupiah</option>
              </select>
            </label>
            <label className="debt-field">Nominal pokok
              <input type="number" inputMode="numeric" min="1" step="1" value={principalInput} onChange={(event) => setPrincipalInput(event.target.value)} required placeholder="0" />
            </label>
            <label className="debt-field">Tanggal dicatat
              <input type="date" value={date} onChange={(event) => setDate(event.target.value)} required />
            </label>
            <label className="debt-field">Jatuh tempo (opsional)
              <input type="date" value={dueDate} onChange={(event) => setDueDate(event.target.value)} />
            </label>
          </div>
          <label className="debt-checkbox">
            <input
              type="checkbox"
              checked={openingBalance}
              onChange={(event) => {
                const checked = event.target.checked;
                setOpeningBalance(checked);
                if (checked) setInitialWalletId("");
                else setInitialWalletId(cashWallets.find((wallet) => wallet.currency === currency)?.id ?? "");
              }}
            />
            Saldo awal: catat kewajiban/piutang yang sudah ada tanpa mengubah saldo dompet.
          </label>
          {!openingBalance && (
            <label className="debt-field">Dompet {direction === "payable" ? "penerima pinjaman" : "sumber dana"}
              <select value={initialWalletId} onChange={(event) => setInitialWalletId(event.target.value)} required>
                <option value="">Pilih dompet tunai</option>
                {cashWallets.filter((wallet) => wallet.currency === currency).map((wallet) => (
                  <option value={wallet.id} key={wallet.id}>{wallet.name}</option>
                ))}
              </select>
            </label>
          )}
          <button className="primary-button" type="submit">{editingDebt ? "Simpan perubahan" : "Simpan catatan"}</button>
        </form>
      )}

      {paymentDebt && (
        <form className="debt-form-card" onSubmit={(event) => void submitPayment(event)}>
          <div className="section-heading">
            <h3>Catat {paymentDebt.direction === "payable" ? "pembayaran utang" : "pembayaran piutang"} · {paymentDebt.counterparty}</h3>
            <button type="button" className="icon-button" aria-label="Tutup form pembayaran" onClick={() => setPaymentDebt(null)}><X size={16} /></button>
          </div>
          <div className="debt-form-grid">
            <label className="debt-field">Nominal
              <input type="number" inputMode="numeric" min="1" step="1" max={getDebtRemainingAmount(paymentDebt, payments)} value={paymentAmount} onChange={(event) => setPaymentAmount(event.target.value)} required placeholder="0" />
            </label>
            <label className="debt-field">Tanggal pembayaran
              <input type="date" value={paymentDate} onChange={(event) => setPaymentDate(event.target.value)} required />
            </label>
            <label className="debt-field">Dompet (opsional)
              <select value={paymentWalletId} onChange={(event) => setPaymentWalletId(event.target.value)}>
                <option value="">Tidak mengubah saldo dompet</option>
                {cashWallets.filter((wallet) => wallet.currency === paymentDebt.currency).map((wallet) => (
                  <option value={wallet.id} key={wallet.id}>{wallet.name}</option>
                ))}
              </select>
            </label>
            <label className="debt-field">Catatan (opsional)
              <input value={paymentNote} onChange={(event) => setPaymentNote(event.target.value)} maxLength={500} placeholder="Keterangan pembayaran" />
            </label>
          </div>
          <button className="primary-button" type="submit">Simpan pembayaran</button>
        </form>
      )}

      <div className="debt-filters" aria-label="Filter utang dan piutang">
        {(["all", "payable", "receivable"] as const).map((option) => (
          <button
            type="button"
            key={option}
            className={filter === option ? "selected" : ""}
            onClick={() => setFilter(option)}
          >
            {option === "all" ? "Semua catatan" : directionLabels[option]}
          </button>
        ))}
      </div>

      {visibleDebts.length ? (
        <div className="debt-list">
          {visibleDebts.map((debt) => {
            const debtPayments = payments
              .filter((payment) => payment.debtId === debt.id)
              .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
            const remaining = getDebtRemainingAmount(debt, payments);
            const status = getDebtStatus(debt, payments, today);
            const walletName = (walletId?: string) => wallets.find((wallet) => wallet.id === walletId)?.name ?? "Tanpa dompet";
            return (
              <article className="debt-record" key={debt.id}>
                <div className="debt-record-main">
                  <div className="debt-record-heading">
                    <span className={`debt-status ${status}`}>{statusLabels[status]}</span>
                    <span>{directionLabels[debt.direction]}</span>
                  </div>
                  <h3>{debt.counterparty}</h3>
                  {debt.description && <p>{debt.description}</p>}
                  <small>
                    Dicatat {debt.date} · Pokok {formatMoney(debt.principal, debt.currency)}
                    {debt.dueDate ? ` · Jatuh tempo ${debt.dueDate}` : ""}
                  </small>
                </div>
                <div className="debt-record-balance">
                  <strong>{formatMoney(remaining, debt.currency)}</strong>
                  <span>Sisa saldo · dibayar {formatMoney(getDebtPaidAmount(debt.id, payments), debt.currency)}</span>
                </div>
                <div className="debt-record-actions">
                  {remaining > 0 && <button className="secondary-button" onClick={() => openPaymentForm(debt)}>Catat pembayaran</button>}
                  <button className="icon-button" onClick={() => openDebtForm(debt)} aria-label={`Ubah catatan ${debt.counterparty}`}><Pencil size={16} /></button>
                  <button className="icon-button danger" onClick={() => void removeDebt(debt)} aria-label={`Hapus catatan ${debt.counterparty}`}><Trash2 size={16} /></button>
                </div>
                <details className="debt-history">
                  <summary>Riwayat ({debtPayments.length} pembayaran)</summary>
                  <div className="debt-history-item">
                    <span>{debt.openingBalance ? "Saldo awal" : "Dana dicatat"} · {debt.date}</span>
                    <small>{debt.openingBalance ? "Tidak mengubah saldo dompet" : walletName(debt.walletId)}</small>
                  </div>
                  {debtPayments.map((payment) => (
                    <div className="debt-history-item" key={payment.id}>
                      <span>{payment.date} · {formatMoney(payment.amount, debt.currency)}{payment.note ? ` · ${payment.note}` : ""}</span>
                      <small>{walletName(payment.walletId)}</small>
                      <button className="text-button" onClick={() => void removePayment(payment)}>Hapus pembayaran</button>
                    </div>
                  ))}
                </details>
              </article>
            );
          })}
        </div>
      ) : (
        <div className="empty-state">
          <div className="empty-icon"><HandCoins /></div>
          <h2>{debts.length ? "Tidak ada catatan pada filter ini" : "Belum ada utang atau piutang"}</h2>
          {!debts.length && <button className="primary-button" onClick={() => openDebtForm()}>Catat catatan pertama</button>}
        </div>
      )}
    </section>
  );
}
