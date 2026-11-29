export type CsvTransaction = {
  date: string;
  wallet: string;
  currency: string;
  type: string;
  category: string;
  amount: number;
  note?: string;
};

export type CsvDebtEntry = {
  date: string;
  direction: string;
  counterparty: string;
  description?: string;
  currency: string;
  activity: string;
  amount: number;
  remaining: number;
  dueDate?: string;
  wallet?: string;
  note?: string;
};

export type CsvInvestmentEntry = {
  date: string;
  asset: string;
  assetType: string;
  currency: string;
  activity: string;
  quantity?: number;
  unitPrice?: number;
  amount?: number;
  marketValue?: number;
  fee?: number;
  wallet?: string;
  priceDate?: string;
  source?: string;
  note?: string;
};

function csvCell(value: string | number | undefined): string {
  let text = String(value ?? "");
  if (/^[\u0000-\u0020]*[=+\-@]/.test(text)) text = `'${text}`;
  return `"${text.replaceAll('"', '""')}"`;
}

export function createTransactionsCsv(transactions: CsvTransaction[]): string {
  const rows = [
    ["Tanggal", "Dompet", "Mata uang", "Jenis", "Kategori", "Nominal", "Catatan"],
    ...transactions.map((transaction) => [
      transaction.date,
      transaction.wallet,
      transaction.currency,
      transaction.type,
      transaction.category,
      transaction.amount,
      transaction.note,
    ]),
  ];

  return `\uFEFF${rows.map((row) => row.map(csvCell).join(",")).join("\r\n")}`;
}

export function createDebtCsv(entries: CsvDebtEntry[]): string {
  const rows = [
    ["Tanggal", "Jenis", "Pihak", "Keterangan", "Mata uang", "Aktivitas", "Nominal", "Sisa", "Jatuh tempo", "Dompet", "Catatan"],
    ...entries.map((entry) => [
      entry.date,
      entry.direction,
      entry.counterparty,
      entry.description,
      entry.currency,
      entry.activity,
      entry.amount,
      entry.remaining,
      entry.dueDate,
      entry.wallet,
      entry.note,
    ]),
  ];

  return `\uFEFF${rows.map((row) => row.map(csvCell).join(",")).join("\r\n")}`;
}

export function createInvestmentCsv(entries: CsvInvestmentEntry[]): string {
  const rows = [
    ["Tanggal", "Aset", "Jenis aset", "Mata uang", "Aktivitas", "Unit", "Harga per unit", "Nominal / modal", "Nilai pasar", "Biaya", "Dompet", "Tanggal harga", "Sumber harga", "Catatan"],
    ...entries.map((entry) => [
      entry.date,
      entry.asset,
      entry.assetType,
      entry.currency,
      entry.activity,
      entry.quantity,
      entry.unitPrice,
      entry.amount,
      entry.marketValue,
      entry.fee,
      entry.wallet,
      entry.priceDate,
      entry.source,
      entry.note,
    ]),
  ];

  return `\uFEFF${rows.map((row) => row.map(csvCell).join(",")).join("\r\n")}`;
}
