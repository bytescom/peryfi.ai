import type { SyncDatabase } from './database';

interface ColumnDef {
  name: string;
  type: string;
  defaultValue: string | null;
  primary: boolean;
}

interface TableData {
  columns: ColumnDef[];
  rows: Record<string, unknown>[];
}

export interface MemorySnapshot {
  userVersion: number;
  tables: Record<string, { columns: ColumnDef[]; rows: Record<string, unknown>[] }>;
}

function splitTop(input: string, separator: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let current = '';
  for (const ch of input) {
    if (ch === '(') depth += 1;
    else if (ch === ')') depth -= 1;
    if (ch === separator && depth === 0) {
      parts.push(current);
      current = '';
    } else {
      current += ch;
    }
  }
  if (current.trim()) parts.push(current);
  return parts;
}

function unquote(value: string | null): unknown {
  if (value == null) return null;
  const trimmed = value.trim();
  if (/^null$/i.test(trimmed)) return null;
  if ((trimmed.startsWith("'") && trimmed.endsWith("'")) || (trimmed.startsWith('"') && trimmed.endsWith('"'))) {
    return trimmed.slice(1, -1);
  }
  if (/^-?\d+(\.\d+)?$/.test(trimmed)) return Number(trimmed);
  return trimmed;
}

function columnName(token: string): string {
  const cleaned = token.trim().replace(/^[a-z]+\./i, '');
  return cleaned;
}

export function createMemoryDb(initial?: MemorySnapshot): SyncDatabase & {
  exportSnapshot: () => MemorySnapshot;
  loadSnapshot: (snapshot: MemorySnapshot) => void;
  reset: () => void;
} {
  let userVersion = initial?.userVersion ?? 0;
  let tables = new Map<string, TableData>();

  const cloneTables = () => {
    const copy = new Map<string, TableData>();
    for (const [name, table] of tables) {
      copy.set(name, {
        columns: table.columns.map((column) => ({ ...column })),
        rows: table.rows.map((row) => ({ ...row })),
      });
    }
    return copy;
  };

  if (initial) {
    for (const [name, table] of Object.entries(initial.tables)) {
      tables.set(name, {
        columns: table.columns.map((column) => ({ ...column })),
        rows: table.rows.map((row) => ({ ...row })),
      });
    }
  }

  const ensure = (name: string) => {
    let table = tables.get(name);
    if (!table) {
      table = { columns: [], rows: [] };
      tables.set(name, table);
    }
    return table;
  };

  const applyDefault = (column: ColumnDef): unknown => {
    if (column.defaultValue == null) return null;
    return unquote(column.defaultValue);
  };

  const parseCreate = (sql: string) => {
    const match = sql.match(/CREATE TABLE(?: IF NOT EXISTS)?\s+(\w+)\s*\(([\s\S]*)\)\s*$/i);
    if (!match) return;
    const name = match[1];
    if (/IF NOT EXISTS/i.test(sql) && tables.has(name)) return;
    const columns: ColumnDef[] = [];
    for (const part of splitTop(match[2], ',')) {
      const trimmed = part.trim();
      if (!trimmed || /^(PRIMARY|FOREIGN|UNIQUE|CHECK|CONSTRAINT)/i.test(trimmed)) continue;
      const columnMatch = trimmed.match(/^["`]?(\w+)["`]?\s+([A-Za-z]+)/);
      if (!columnMatch) continue;
      const defaultMatch = trimmed.match(/DEFAULT\s+(.+)$/i);
      let defaultValue: string | null = null;
      if (defaultMatch) {
        defaultValue = defaultMatch[1].replace(/\s+NOT NULL.*/i, '').trim();
      }
      columns.push({
        name: columnMatch[1],
        type: columnMatch[2].toUpperCase(),
        defaultValue,
        primary: /PRIMARY KEY/i.test(trimmed),
      });
    }
    tables.set(name, { columns, rows: [] });
  };

  const evalExpr = (expr: string, row: Record<string, unknown>): unknown => {
    const trimmed = expr.trim();
    const rounded = trimmed.match(/ROUND\(\s*([a-z0-9_.]+)\s*\*\s*100\s*\)/i);
    if (rounded) {
      const key = columnName(rounded[1]);
      return Math.round(Number(row[key] ?? 0) * 100);
    }
    if (/^null$/i.test(trimmed)) return null;
    return row[columnName(trimmed)];
  };

  const insertSelect = (sql: string) => {
    const match = sql.match(/INSERT INTO\s+(\w+)\s*\(([^)]+)\)\s*SELECT\s+([\s\S]+)\s+FROM\s+(\w+)/i);
    if (!match) return false;
    const dest = ensure(match[1]);
    const source = tables.get(match[4]);
    if (!source) return true;
    const destCols = splitTop(match[2], ',').map((col) => col.trim());
    const exprs = splitTop(match[3], ',');
    for (const row of source.rows) {
      const next: Record<string, unknown> = {};
      destCols.forEach((col, index) => {
        next[col] = evalExpr(exprs[index] ?? 'NULL', row);
      });
      dest.rows.push(next);
    }
    return true;
  };

  const execStatement = (raw: string) => {
    const sql = raw.trim();
    if (!sql) return;
    const version = sql.match(/^PRAGMA\s+user_version\s*=\s*(\d+)/i);
    if (version) {
      userVersion = Number(version[1]);
      return;
    }
    if (/^PRAGMA/i.test(sql)) return;
    if (/^CREATE INDEX/i.test(sql)) return;
    if (/^CREATE TABLE/i.test(sql)) {
      parseCreate(sql);
      return;
    }
    const alter = sql.match(/^ALTER TABLE\s+(\w+)\s+ADD COLUMN\s+(\w+)\s+([A-Za-z]+)([^;]*)/i);
    if (alter) {
      const table = ensure(alter[1]);
      if (!table.columns.some((column) => column.name === alter[2])) {
        const defaultMatch = alter[4].match(/DEFAULT\s+(\S+)/i);
        table.columns.push({
          name: alter[2],
          type: alter[3].toUpperCase(),
          defaultValue: defaultMatch ? defaultMatch[1] : null,
          primary: false,
        });
        const fallback = defaultMatch ? unquote(defaultMatch[1]) : null;
        for (const row of table.rows) row[alter[2]] = fallback;
      }
      return;
    }
    const drop = sql.match(/^DROP TABLE(?: IF EXISTS)?\s+(\w+)/i);
    if (drop) {
      tables.delete(drop[1]);
      return;
    }
    const rename = sql.match(/^ALTER TABLE\s+(\w+)\s+RENAME TO\s+(\w+)/i);
    if (rename) {
      const table = tables.get(rename[1]);
      if (table) {
        tables.delete(rename[1]);
        tables.set(rename[2], table);
      }
      return;
    }
    if (/^INSERT INTO/i.test(sql)) {
      insertSelect(sql);
      return;
    }
    // DML without bound parameters must behave exactly like the runSync path so
    // migrations and reset utilities that use literal SQL stay correct on web.
    if (/^UPDATE/i.test(sql)) {
      updateRows(sql, []);
      return;
    }
    if (/^DELETE/i.test(sql)) {
      deleteRows(sql, []);
      return;
    }
  };

  const insertValues = (sql: string, params: unknown[]) => {
    const match = sql.match(/INSERT(?: OR (?:IGNORE|REPLACE))? INTO\s+(\w+)\s*\(([^)]+)\)\s*VALUES\s*\(([^)]+)\)/i);
    if (!match) return { changes: 0, lastInsertRowId: 0 };
    const table = ensure(match[1]);
    const cols = splitTop(match[2], ',').map((col) => col.trim());
    const valueTokens = splitTop(match[3], ',').map((token) => token.trim());
    const row: Record<string, unknown> = {};
    for (const column of table.columns) {
      if (!cols.includes(column.name) && column.defaultValue != null) {
        row[column.name] = applyDefault(column);
      }
    }
    let paramIndex = 0;
    cols.forEach((col, index) => {
      const token = valueTokens[index] ?? '?';
      if (token === '?') row[col] = params[paramIndex++];
      else row[col] = unquote(token);
    });

    const key = table.columns.find((column) => column.primary)?.name ?? (cols.includes('id') ? 'id' : cols[0]);
    const existingIndex = key ? table.rows.findIndex((existing) => existing[key] === row[key]) : -1;

    if (existingIndex !== -1) {
      if (/OR IGNORE/i.test(sql)) {
        return { changes: 0, lastInsertRowId: 0 };
      }
      table.rows[existingIndex] = { ...table.rows[existingIndex], ...row };
      return { changes: 1, lastInsertRowId: existingIndex + 1 };
    }

    table.rows.push(row);
    return { changes: 1, lastInsertRowId: table.rows.length };
  };

  const updateRows = (sql: string, params: unknown[]) => {
    const match = sql.match(/UPDATE\s+(\w+)\s+SET\s+([\s\S]+?)(?:\s+WHERE\s+([\s\S]+))?$/i);
    if (!match) return { changes: 0, lastInsertRowId: 0 };
    const table = tables.get(match[1]);
    if (!table) return { changes: 0, lastInsertRowId: 0 };
    const assignments = splitTop(match[2], ',').map((part) => {
      const pieces = part.trim().split('=');
      return { column: pieces[0].trim(), expr: pieces.slice(1).join('=').trim() };
    });
    const where = match[3]?.trim();
    let setParamCount = 0;
    for (const assignment of assignments) {
      if (assignment.expr === '?') setParamCount += 1;
    }
    const whereParams = params.slice(setParamCount);
    let changes = 0;
    for (const row of table.rows) {
      if (where && !rowMatches(row, where, whereParams)) continue;
      let paramIndex = 0;
      for (const assignment of assignments) {
        if (assignment.expr === '?') {
          row[assignment.column] = params[paramIndex++];
        } else if (/^case\b/i.test(assignment.expr)) {
          if (row.sync_status === 'pending_insert') {
            row[assignment.column] = 'pending_insert';
          } else {
            row[assignment.column] = 'pending_update';
          }
        } else {
          row[assignment.column] = unquote(assignment.expr);
        }
      }
      changes += 1;
    }
    return { changes, lastInsertRowId: 0 };
  };

  const deleteRows = (sql: string, params: unknown[]) => {
    const match = sql.match(/DELETE FROM\s+(\w+)(?:\s+WHERE\s+([\s\S]+))?/i);
    if (!match) return { changes: 0, lastInsertRowId: 0 };
    const table = tables.get(match[1]);
    if (!table) return { changes: 0, lastInsertRowId: 0 };
    const where = match[2]?.trim();
    if (!where) {
      const changes = table.rows.length;
      table.rows = [];
      return { changes, lastInsertRowId: 0 };
    }
    const before = table.rows.length;
    table.rows = table.rows.filter((row) => !rowMatches(row, where, params));
    return { changes: before - table.rows.length, lastInsertRowId: 0 };
  };

  const rowValue = (row: Record<string, unknown>, token: string): unknown => {
    const name = columnName(token);
    if (name in row) return row[name];
    return row[token.trim()];
  };

  const project = (row: Record<string, unknown>, selectList: string) => {
    if (selectList.trim() === '*') return { ...row };
    const count = selectList.match(/COUNT\(\*\)\s+as\s+(\w+)/i);
    if (count) return null;
    const projected: Record<string, unknown> = {};
    for (const part of splitTop(selectList, ',')) {
      const alias = part.trim().match(/^(.*?)\s+as\s+(\w+)$/i);
      if (alias) projected[alias[2]] = rowValue(row, alias[1]);
      else {
        const name = columnName(part);
        projected[name] = rowValue(row, part);
      }
    }
    return projected;
  };

  const matchPredicate = (
    row: Record<string, unknown>,
    predicate: string,
    params: unknown[],
    index: { i: number }
  ) => {
    const text = predicate.trim();
    if (/^1\s*=\s*1$/i.test(text)) return true;
    if (/^1\s*=\s*0$/i.test(text)) return false;
    if (/\(\s*hidden\s*=\s*0\s+OR\s+hidden\s+IS\s+NULL\s*\)/i.test(text)) {
      return row.hidden == null || Number(row.hidden) === 0;
    }
    // IN (?, ?, ...)
    const inList = text.match(/^(?:[a-z]+\.)?(\w+)\s+IN\s*\(([^)]+)\)$/i);
    if (inList) {
      const col = inList[1];
      const tokens = splitTop(inList[2], ',').map((t) => t.trim());
      const allowed: unknown[] = [];
      for (const token of tokens) {
        if (token === '?') allowed.push(params[index.i++]);
        else allowed.push(unquote(token));
      }
      return allowed.includes(row[col]);
    }
    // categoryWhereClause: (user_id = ? OR (is_default = 1 AND (user_id IS NULL OR user_id = 'guest' OR user_id = ?)))
    // Checked before the guest clause below: its text also contains "user_id IS NULL OR user_id = 'guest'"
    // as a nested substring, so an unanchored guest match would shadow it and drop owner categories.
    if (/is_default\s*=\s*1/i.test(text) && /user_id/i.test(text)) {
      const u1 = params[index.i++];
      const u2 = params[index.i++];
      return row.user_id === u1 || (Number(row.is_default) === 1 && (row.user_id == null || row.user_id === 'guest' || row.user_id === u2));
    }
    // (user_id IS NULL OR user_id = 'guest' OR user_id = ?)
    const userGuestOrParam = text.match(
      /^\(?\s*(?:[a-z]+\.)?user_id\s+IS\s+NULL\s+OR\s+(?:[a-z]+\.)?user_id\s*=\s*'guest'\s+OR\s+(?:[a-z]+\.)?user_id\s*=\s*\?\s*\)?$/i
    );
    if (userGuestOrParam) {
      const u = params[index.i++];
      return row.user_id == null || row.user_id === 'guest' || row.user_id === u;
    }
    // Standalone guest clause: (user_id IS NULL OR user_id = 'guest')
    if (/^\(?\s*(?:[a-z]+\.)?user_id\s+IS\s+NULL\s+OR\s+(?:[a-z]+\.)?user_id\s*=\s*'guest'\s*\)?$/i.test(text)) {
      return row.user_id == null || row.user_id === 'guest';
    }
    // (user_id = ? OR user_id IS NULL)
    const userOrNull = text.match(/\(?\s*(?:[a-z]+\.)?user_id\s*=\s*\?\s+OR\s+(?:[a-z]+\.)?user_id\s+IS\s+NULL\s*\)?/i);
    if (userOrNull) {
      const u = params[index.i++];
      return row.user_id === u || row.user_id == null;
    }
    // LOWER(col) = LOWER(?)
    const lowerEquals = text.match(/LOWER\(\s*(\w+)\s*\)\s*=\s*LOWER\(\s*\?\s*\)/i);
    if (lowerEquals) {
      const val = String(params[index.i++] ?? '').toLowerCase();
      return String(row[lowerEquals[1]] ?? '').toLowerCase() === val;
    }
    // LOWER(col) = '...'
    const lowerLit = text.match(/LOWER\(\s*(\w+)\s*\)\s*=\s*'([^']*)'/i);
    if (lowerLit) {
      return String(row[lowerLit[1]] ?? '').toLowerCase() === lowerLit[2].toLowerCase();
    }
    const literal = text.match(/^(?:[a-z]+\.)?(\w+)\s*=\s*(-?\d+)$/i);
    if (literal) return Number(row[literal[1]] ?? 0) === Number(literal[2]);
    const isNull = text.match(/^(?:[a-z]+\.)?(\w+)\s+IS\s+NULL$/i);
    if (isNull) return row[isNull[1]] == null;
    const notNull = text.match(/^(?:[a-z]+\.)?(\w+)\s+IS\s+NOT\s+NULL$/i);
    if (notNull) return row[notNull[1]] != null;
    const likeOr = text.match(
      /\((?:t\.)?note\s+LIKE\s+\?\s+OR\s+(?:t\.)?merchant\s+LIKE\s+\?\s+OR\s+(?:c\.)?name\s+LIKE\s+\?\)/i
    );
    if (likeOr) {
      const needle = String(params[index.i++] ?? '').replace(/%/g, '').toLowerCase();
      index.i += 2;
      const note = String(row.note ?? '').toLowerCase();
      const merchant = String(row.merchant ?? '').toLowerCase();
      const cat = String(row.categoryName ?? '').toLowerCase();
      return note.includes(needle) || merchant.includes(needle) || cat.includes(needle);
    }
    const merchantOrNull = text.match(
      /^\(\s*(?:[a-z]+\.)?merchant\s*=\s*\?\s+OR\s+\(\s*(?:[a-z]+\.)?merchant\s+IS\s+NULL\s+AND\s+\?\s+IS\s+NULL\s*\)\s*\)$/i
    );
    if (merchantOrNull) {
      const m1 = params[index.i++];
      const m2 = params[index.i++];
      return row.merchant === m1 || (row.merchant == null && m2 == null);
    }
    const month = text.match(/strftime\('%Y-%m',\s*(?:[a-z]+\.)?date\)\s*=\s*\?/i);
    if (month) {
      const value = String(params[index.i++] ?? '');
      return String(row.date ?? '').startsWith(value);
    }
    const eitherAccount = text.match(/\(t\.account_id\s*=\s*\?\s+OR\s+t\.to_account_id\s*=\s*\?\)/i);
    if (eitherAccount) {
      const id = params[index.i++];
      index.i += 1;
      return row.account_id === id || row.to_account_id === id;
    }
    const gte = text.match(/^(?:[a-z]+\.)?(\w+)\s*>=\s*\?$/i);
    if (gte) return String(row[gte[1]] ?? '') >= String(params[index.i++] ?? '');
    const lt = text.match(/^(?:[a-z]+\.)?(\w+)\s*<\s*\?$/i);
    if (lt) return String(row[lt[1]] ?? '') < String(params[index.i++] ?? '');
    const notEmpty = text.match(/^(?:[a-z]+\.)?(\w+)\s*!=\s*''$/i);
    if (notEmpty) return String(row[notEmpty[1]] ?? '') !== '';
    const quoted = text.match(/^(?:[a-z]+\.)?(\w+)\s*=\s*'([^']*)'$/i);
    if (quoted) return String(row[quoted[1]] ?? '') === quoted[2];
    const equals = text.match(/^(?:[a-z]+\.)?(\w+)\s*=\s*\?$/i);
    if (equals) return row[equals[1]] === params[index.i++];
    const notEquals = text.match(/^(?:[a-z]+\.)?(\w+)\s*(?:!=|<>)\s*\?$/i);
    if (notEquals) return row[notEquals[1]] !== params[index.i++];
    return true;
  };

  const rowMatches = (row: Record<string, unknown>, where: string, params: unknown[]) => {
    const cursor = { i: 0 };
    return splitAnd(where).every((predicate) => {
      if (/deleted_at IS NULL/i.test(predicate)) return row.deleted_at == null;
      return matchPredicate(row, predicate, params, cursor);
    });
  };

  const splitAnd = (where: string) => {
    const parts: string[] = [];
    let depth = 0;
    let current = '';
    const upper = where;
    for (let i = 0; i < upper.length; i += 1) {
      const ch = upper[i];
      if (ch === '(') depth += 1;
      else if (ch === ')') depth -= 1;
      const rest = upper.slice(i);
      if (depth === 0 && /^AND\b/i.test(rest)) {
        parts.push(current);
        current = '';
        i += 2;
        continue;
      }
      current += ch;
    }
    if (current.trim()) parts.push(current);
    return parts.map((part) => part.trim()).filter(Boolean);
  };

  const groupKey = (expr: string, row: Record<string, unknown>): string => {
    const substr = expr.match(/substr\(\s*date\s*,\s*1\s*,\s*(\d+)\s*\)/i);
    if (substr) return String(row.date ?? '').slice(0, Number(substr[1]));
    if (/coalesce\s*\(/i.test(expr)) {
      const merchant = String(row.merchant ?? '').trim();
      if (merchant) return merchant;
      const note = String(row.note ?? '').trim();
      return note || 'Expense';
    }
    return String(row[columnName(expr)] ?? '');
  };

  const groupAggregate = (
    clean: string,
    selectList: string,
    source: Record<string, unknown>[],
    params: unknown[]
  ) => {
    const where = clean.match(/WHERE\s+(.+?)\s+GROUP BY/i)?.[1];
    const rows = where ? source.filter((row) => rowMatches(row, where, params)) : source;
    const expr = clean.match(/GROUP BY\s+(.+?)(?:\s+ORDER BY|\s+LIMIT|$)/i)?.[1]?.trim() ?? '';
    const buckets = new Map<string, Record<string, unknown>[]>();
    for (const row of rows) {
      const key = groupKey(expr, row);
      const bucket = buckets.get(key) ?? [];
      bucket.push(row);
      buckets.set(key, bucket);
    }
    let projected = [...buckets.entries()].map(([key, bucket]) => {
      const item: Record<string, unknown> = {};
      for (const part of splitTop(selectList, ',')) {
        const aliasMatch = part.trim().match(/^(.*)\s+as\s+(\w+)$/i);
        const expression = (aliasMatch?.[1] ?? part).trim();
        const alias = aliasMatch?.[2] ?? columnName(part);
        const sum = expression.match(/^sum\(\s*(\w+)\s*\)$/i);
        if (sum) {
          item[alias] = bucket.reduce((total, row) => total + Number(row[sum[1]] ?? 0), 0);
        } else if (/^count\(\*\)$/i.test(expression)) {
          item[alias] = bucket.length;
        } else if (/substr\(|coalesce\(/i.test(expression)) {
          item[alias] = key;
        } else {
          item[alias] = bucket[0]?.[columnName(expression)] ?? key;
        }
      }
      return item;
    });
    const order = clean.match(/ORDER BY\s+(.+?)(?:\s+LIMIT|$)/i)?.[1];
    if (order) {
      const desc = /DESC/i.test(order);
      const key = columnName(order.replace(/\s+(ASC|DESC)/i, ''));
      projected.sort((a, b) => {
        const av = a[key];
        const bv = b[key];
        const cmp = typeof av === 'number' || typeof bv === 'number' ? Number(av) - Number(bv) : String(av ?? '').localeCompare(String(bv ?? ''));
        return desc ? -cmp : cmp;
      });
    }
    const limit = clean.match(/LIMIT\s+(\d+)/i);
    if (limit) projected = projected.slice(0, Number(limit[1]));
    return projected;
  };

  const querySimple = (sql: string, params: unknown[]) => {
    const clean = sql.replace(/\s+/g, ' ').trim();
    if (/^PRAGMA\s+user_version$/i.test(clean)) {
      return [{ user_version: userVersion }];
    }
    const info = clean.match(/^PRAGMA\s+table_info\((\w+)\)$/i);
    if (info) {
      const table = tables.get(info[1]);
      if (!table) return [];
      return table.columns.map((column, cid) => ({
        cid,
        name: column.name,
        type: column.type,
        notnull: 0,
        dflt_value: column.defaultValue,
        pk: 0,
      }));
    }
    if (/sqlite_master/i.test(clean)) {
      const name = params[0];
      return tables.has(String(name)) ? [{ name }] : [];
    }

    const from = clean.match(/FROM\s+(\w+)(?:\s+([a-z]))?/i);
    if (!from) return [];
    const table = tables.get(from[1]);
    if (!table) return [];

    const selectMatch = clean.match(/^SELECT\s+(.+?)\s+FROM\s/i);
    const selectList = selectMatch?.[1] ?? '*';
    if (/GROUP BY/i.test(clean)) {
      return groupAggregate(clean, selectList, table.rows, params);
    }
    if (/COUNT\(\*\)/i.test(selectList)) {
      let rows = table.rows;
      const where = clean.match(/WHERE\s+(.+?)(?:\s+ORDER BY|\s+GROUP BY|\s+LIMIT|$)/i)?.[1];
      if (where) {
        rows = rows.filter((row) => rowMatches(row, where, params));
      }
      const alias = selectList.match(/as\s+(\w+)/i)?.[1] ?? 'count';
      return [{ [alias]: rows.length }];
    }

    let rows = table.rows.map((row) => ({ ...row }));
    const where = clean.match(/WHERE\s+(.+?)(?:\s+ORDER BY|\s+GROUP BY|\s+LIMIT|$)/i)?.[1];
    if (where) {
      rows = rows.filter((row) => rowMatches(row, where, params));
    }
    const order = clean.match(/ORDER BY\s+(.+?)(?:\s+LIMIT|$)/i)?.[1];
    if (order) {
      const pieces = order.split(',').map((piece) => piece.trim());
      rows.sort((a, b) => {
        for (const piece of pieces) {
          const desc = /DESC/i.test(piece);
          const key = columnName(piece.replace(/\s+(ASC|DESC)/i, ''));
          const av = String(a[key] ?? '');
          const bv = String(b[key] ?? '');
          const cmp = av.localeCompare(bv);
          if (cmp !== 0) return desc ? -cmp : cmp;
        }
        return 0;
      });
    }
    let projected = rows.map((row) => project(row, selectList)).filter(Boolean) as Record<string, unknown>[];
    const limitOffset = clean.match(/LIMIT\s+(\?|\d+)(?:\s+OFFSET\s+(\?|\d+))?/i);
    if (limitOffset) {
      const hasOffset = Boolean(limitOffset[2]);
      const limitParamOffset = (limitOffset[1] === '?' ? 1 : 0) + (limitOffset[2] === '?' ? 1 : 0);
      let cursor = params.length - limitParamOffset;
      const count = limitOffset[1] === '?' ? Number(params[cursor++]) : Number(limitOffset[1]);
      const offset = hasOffset
        ? (limitOffset[2] === '?' ? Number(params[cursor]) : Number(limitOffset[2]))
        : 0;
      projected = projected.slice(offset, offset + count);
    }
    return projected;
  };

  const enrichTransaction = (tx: Record<string, unknown>) => {
    const categories = tables.get('categories')?.rows ?? [];
    const accounts = tables.get('accounts')?.rows ?? [];
    const cat = categories.find((item) => item.id === tx.category_id);
    const acc = accounts.find((item) => item.id === tx.account_id);
    const toAcc = accounts.find((item) => item.id === tx.to_account_id);
    return {
      id: tx.id,
      userId: tx.user_id ?? null,
      accountId: tx.account_id,
      categoryId: tx.category_id ?? null,
      type: tx.type,
      amount: Number(tx.amount),
      date: tx.date,
      note: tx.note ?? null,
      merchant: tx.merchant ?? null,
      toAccountId: tx.to_account_id ?? null,
      createdAt: tx.created_at,
      updatedAt: tx.updated_at,
      deletedAt: tx.deleted_at ?? null,
      syncStatus: tx.sync_status ?? 'pending_insert',
      categoryName: cat?.name ?? null,
      categoryIcon: cat?.icon ?? null,
      categoryColor: cat?.color ?? null,
      accountName: acc?.name ?? null,
      toAccountName: toAcc?.name ?? null,
    };
  };

  const queryTransactions = (sql: string, params: unknown[]) => {
    const table = tables.get('transactions');
    if (!table) return [];
    const rows = table.rows.filter((row) => row.deleted_at == null);
    const where = sql.replace(/\s+/g, ' ').match(/WHERE\s+(.+?)(?:\s+ORDER BY|\s+LIMIT|$)/i)?.[1] ?? '';
    const enriched: Record<string, unknown>[] = rows.map((row) => {
      const cat = (tables.get('categories')?.rows ?? []).find((item) => item.id === row.category_id);
      return { ...row, categoryName: cat?.name ?? null };
    });
    const matched = enriched.filter((row) => rowMatches(row, where, params));
    matched.sort((a, b) => {
      const byDate = String(b.date).localeCompare(String(a.date));
      if (byDate !== 0) return byDate;
      return String(b.created_at ?? '').localeCompare(String(a.created_at ?? ''));
    });
    const limitOffset = sql.match(/LIMIT\s+\?(?:\s+OFFSET\s+\?)?/i);
    let limited = matched;
    if (limitOffset) {
      const hasOffset = /OFFSET\s+\?/i.test(limitOffset[0]);
      const count = Number(hasOffset ? params[params.length - 2] : params[params.length - 1]);
      const offset = hasOffset ? Number(params[params.length - 1]) : 0;
      limited = matched.slice(offset, offset + count);
    }
    return limited.map((row) => enrichTransaction(row));
  };

  const db: SyncDatabase & {
    exportSnapshot: () => MemorySnapshot;
    loadSnapshot: (snapshot: MemorySnapshot) => void;
    reset: () => void;
  } = {
    execSync(sql: string) {
      for (const statement of splitTop(sql, ';')) execStatement(statement);
    },
    runSync(sql: string, params: unknown[] = []) {
      const trimmed = sql.trim();
      if (/^INSERT/i.test(trimmed)) {
        if (/SELECT/i.test(trimmed)) {
          insertSelect(trimmed);
          return { changes: 1, lastInsertRowId: 0 };
        }
        return insertValues(trimmed, params);
      }
      if (/^UPDATE/i.test(trimmed)) return updateRows(trimmed, params);
      if (/^DELETE/i.test(trimmed)) return deleteRows(trimmed, params);
      return { changes: 0, lastInsertRowId: 0 };
    },
    getAllSync<T>(sql: string, params: unknown[] = []): T[] {
      const clean = sql.replace(/\s+/g, ' ').trim();
      if (/FROM transactions t/i.test(clean)) return queryTransactions(sql, params) as T[];
      return querySimple(clean, params) as T[];
    },
    withTransactionSync(task: () => void) {
      const snapshot = cloneTables();
      const version = userVersion;
      try {
        task();
      } catch (error) {
        tables = snapshot;
        userVersion = version;
        throw error;
      }
    },
    exportSnapshot(): MemorySnapshot {
      const exported: MemorySnapshot['tables'] = {};
      for (const [name, table] of tables) {
        exported[name] = {
          columns: table.columns.map((column) => ({ ...column })),
          rows: table.rows.map((row) => ({ ...row })),
        };
      }
      return { userVersion, tables: exported };
    },
    loadSnapshot(snapshot: MemorySnapshot) {
      userVersion = snapshot.userVersion;
      tables = new Map();
      for (const [name, table] of Object.entries(snapshot.tables)) {
        tables.set(name, {
          columns: table.columns.map((column) => ({ ...column })),
          rows: table.rows.map((row) => ({ ...row })),
        });
      }
    },
    reset() {
      userVersion = 0;
      tables = new Map();
    },
  };

  return db;
}
