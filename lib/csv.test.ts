import { describe, expect, it } from "vitest";
import { createDebtCsv, createInvestmentCsv, createTransactionsCsv } from "./csv";

describe("transaction CSV export", () => {
  it("escapes quotes and delimiters and includes a UTF-8 BOM", () => {
    const csv = createTransactionsCsv([{
      date: "2026-11-27",
      wallet: 'Dompet "Utama"',
      currency: "IDR",
      type: "expense",
      category: "Makan, Minum",
      amount: 12500,
      note: "Catatan\nbaris dua",
    }]);

    expect(csv.startsWith("\uFEFF")).toBe(true);
    expect(csv).toContain('"Dompet ""Utama"""');
    expect(csv).toContain('"Makan, Minum"');
    expect(csv).toContain('"Catatan\nbaris dua"');
  });

  describe("debt CSV export", () => {
    it("exports debt ledger entries and protects cells from spreadsheet formulas", () => {
      const csv = createDebtCsv([{
        date: "2026-11-20",
        direction: "Piutang",
        counterparty: "=IMPORTDATA(\"https://example.com\")",
        description: "Pinjaman",
        currency: "JPY",
        activity: "Pembayaran",
        amount: 1000,
        remaining: 500,
        dueDate: "2026-12-20",
        wallet: "Tunai",
        note: "+formula",
      }]);

      expect(csv).toContain('"Tanggal","Jenis","Pihak"');
      expect(csv).toContain("\"'=IMPORTDATA(\"\"https://example.com\"\")\"");
      expect(csv).toContain("\"'+formula\"");
      expect(csv).toContain('"1000","500"');
    });

    it("exports investment trades and manual price sources safely", () => {
      const csv = createInvestmentCsv([{
        date: "2026-11-27",
        asset: "=BTC",
        assetType: "Kripto",
        currency: "JPY",
        activity: "Harga manual",
        unitPrice: 100000,
        source: "Broker",
        priceDate: "2026-11-27",
      }]);

      expect(csv).toContain('"Tanggal","Aset","Jenis aset","Mata uang"');
      expect(csv).toContain("\"'=BTC\"");
      expect(csv).toContain('"Harga manual"');
      expect(csv).toContain('"100000"');
      expect(csv).toContain('"Broker"');
    });
  });

  it("neutralizes spreadsheet formulas in text fields", () => {
    const csv = createTransactionsCsv([{
      date: "2026-11-27",
      wallet: "=HYPERLINK(\"bad\")",
      currency: "IDR",
      type: "expense",
      category: "Tag",
      amount: 1,
      note: "@SUM(A1:A2)",
    }]);

    expect(csv).toContain(`"'=HYPERLINK(""bad"")"`);
    expect(csv).toContain(`"'@SUM(A1:A2)"`);
  });
});
