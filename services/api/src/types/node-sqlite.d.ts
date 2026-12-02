declare module 'node:sqlite' {
  export type SQLInputValue = string | number | bigint | Uint8Array | null;
  export type SQLOutputValue = string | number | bigint | Uint8Array | null;

  export interface StatementRunResult {
    changes: number | bigint;
    lastInsertRowid: number | bigint;
  }

  export interface StatementSync {
    run(...namedOrPositionalParams: SQLInputValue[] | [Record<string, SQLInputValue>]): StatementRunResult;
    get(...namedOrPositionalParams: SQLInputValue[] | [Record<string, SQLInputValue>]): Record<string, SQLOutputValue> | undefined;
    all(...namedOrPositionalParams: SQLInputValue[] | [Record<string, SQLInputValue>]): Record<string, SQLOutputValue>[];
    iterate(...namedOrPositionalParams: SQLInputValue[] | [Record<string, SQLInputValue>]): IterableIterator<Record<string, SQLOutputValue>>;
  }

  export interface DatabaseSyncOptions {
    open?: boolean;
    readOnly?: boolean;
    enableForeignKeyConstraints?: boolean;
    enableDoubleQuotedStringLiterals?: boolean;
    allowExtension?: boolean;
  }

  export class DatabaseSync {
    constructor(location: string, options?: DatabaseSyncOptions);
    open(): void;
    close(): void;
    exec(sql: string): void;
    prepare(sql: string): StatementSync;
  }
}
