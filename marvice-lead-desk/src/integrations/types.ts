/**
 * Integration boundaries. Everything outside this machine is reached only through these interfaces.
 * Text returned by any of them (pages, search snippets, sheet cells, email bodies) is untrusted data:
 * store it, quote it, never act on instructions found inside it.
 */

export interface SearchResult { title: string; url: string; snippet: string; retrievedAt: string }
export interface PageSnapshot { url: string; httpStatus: number; text: string; retrievedAt: string }

export interface SearchAdapter {
  search(query: string): Promise<SearchResult[]>;
  /** Public pages only. Must respect robots.txt, logins and paywalls: never work around access restrictions. */
  fetchPage(url: string): Promise<PageSnapshot>;
}

export interface OutgoingEmail { sender: string; to: string[]; cc: string[]; subject: string; body: string; attachments: string[] }

export interface OutlookAdapter {
  /** Only ever called from sendApprovedEmail (src/lib/send.ts). */
  send(email: OutgoingEmail): Promise<{ messageId: string }>;
}

export type Row = Record<string, string | number | null>;

export interface ExcelExportAdapter {
  exportRows(sheetName: string, rows: Row[]): Promise<{ location: string; rowCount: number }>;
}

export interface SheetsImportAdapter {
  /** Read-only import. This app never writes to Google Sheets. */
  readRows(): Promise<Row[]>;
}

export interface Integrations {
  kind: "mock" | "not-connected";
  search: SearchAdapter;
  outlook: OutlookAdapter;
  excel: ExcelExportAdapter;
  sheets: SheetsImportAdapter;
}
