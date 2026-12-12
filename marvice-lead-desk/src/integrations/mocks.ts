import type { ExcelExportAdapter, Integrations, OutgoingEmail, OutlookAdapter, Row, SearchAdapter, SheetsImportAdapter } from "./types";

const FIXED_TIME = "2026-12-01T09:00:00.000Z";

export class MockSearch implements SearchAdapter {
  async search(query: string) {
    return [{ title: `Mock result for "${query}"`, url: "https://mock-result.example/", snippet: "Fixture snippet.", retrievedAt: FIXED_TIME }];
  }
  async fetchPage(url: string) {
    return { url, httpStatus: 200, text: "Fixture page text.", retrievedAt: FIXED_TIME };
  }
}

/** Keeps messages in memory only. Nothing leaves the process. */
export class MockOutlook implements OutlookAdapter {
  readonly outbox: OutgoingEmail[] = [];
  async send(email: OutgoingEmail) {
    this.outbox.push(email);
    return { messageId: `mock-${this.outbox.length}` };
  }
}

export class MockExcelExport implements ExcelExportAdapter {
  readonly exports: { sheetName: string; rows: Row[] }[] = [];
  async exportRows(sheetName: string, rows: Row[]) {
    this.exports.push({ sheetName, rows });
    return { location: `memory://${sheetName}`, rowCount: rows.length };
  }
}

export class MockSheetsImport implements SheetsImportAdapter {
  async readRows(): Promise<Row[]> {
    return [{ business_name: "Demo Imported School", city: "Hyderabad", sector: "education" }];
  }
}

export function mockIntegrations(): Integrations {
  return { kind: "mock", search: new MockSearch(), outlook: new MockOutlook(), excel: new MockExcelExport(), sheets: new MockSheetsImport() };
}
