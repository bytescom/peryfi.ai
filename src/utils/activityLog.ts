import { Platform } from 'react-native';
import { useEffect, useState } from 'react';
import { expoDb } from '../db/client';
import { pruneActivity } from '../db/queries/activity';
import { localDateISO } from './dates';
import { generateUUID } from './uuid';

const ACTIVITY_KEEP = 200;

export interface AppActivity {
  id: string;
  title: string;
  detail: string;
  createdAt: string;
}

const WEB_KEY = 'peryfi_activity_v1';
const LEGACY_WEB_KEY = 'fiscally_activity_v1';
const listeners = new Set<() => void>();

function notify() {
  listeners.forEach((listener) => listener());
}

function readWeb(): AppActivity[] {
  if (typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(WEB_KEY) || localStorage.getItem(LEGACY_WEB_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function listActivity(): AppActivity[] {
  if (Platform.OS === 'web') {
    return readWeb()
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, ACTIVITY_KEEP);
  }

  try {
    const rows = expoDb.getAllSync<{
      id: string;
      title: string;
      detail: string | null;
      created_at: string;
    }>(`SELECT id, title, detail, created_at FROM activity_log ORDER BY created_at DESC LIMIT ${ACTIVITY_KEEP}`);
    return rows.map((row) => ({
      id: row.id,
      title: row.title,
      detail: row.detail ?? '',
      createdAt: row.created_at,
    }));
  } catch {
    return [];
  }
}

export function recordActivity(title: string, detail?: string) {
  const entry: AppActivity = {
    id: generateUUID(),
    title,
    detail: detail ?? '',
    createdAt: localDateISO(),
  };

  if (Platform.OS === 'web') {
    const next = [entry, ...readWeb()].slice(0, ACTIVITY_KEEP);
    try {
      localStorage.setItem(WEB_KEY, JSON.stringify(next));
    } catch {
      // Ignore a full or blocked store. The session still shows what it can.
    }
    notify();
    return;
  }

  try {
    expoDb.runSync(
      'INSERT INTO activity_log (id, title, detail, created_at) VALUES (?, ?, ?, ?)',
      [entry.id, entry.title, entry.detail, entry.createdAt]
    );
    pruneActivity(expoDb);
    notify();
  } catch {
    // The table is created during startup. A miss here should not block the action.
  }
}

const SEEN_KEY_PREFIX = 'activity_seen:';

/**
 * Writes at most one entry per calendar day for `key`.
 *
 * Startup used to insert an "Opened Peryfi" row on every cold launch, which burned a write, a
 * prune scan, and a re-render of the activity list each time. The day marker is stored in the
 * same settings table the rest of the app uses, so it survives restarts without extra schema.
 */
export function recordActivityOncePerDay(key: string, title: string, detail?: string) {
  const today = localDateISO().slice(0, 10);
  const storageKey = `${SEEN_KEY_PREFIX}${key}`;

  if (Platform.OS === 'web') {
    if (typeof localStorage === 'undefined') return;
    try {
      if (localStorage.getItem(storageKey) === today) return;
      localStorage.setItem(storageKey, today);
    } catch {
      return;
    }
    recordActivity(title, detail);
    return;
  }

  try {
    const rows = expoDb.getAllSync<{ value: string }>('SELECT value FROM settings WHERE key = ?', [
      storageKey,
    ]);
    if (rows[0]?.value === today) return;
    if (rows.length === 0) {
      expoDb.runSync('INSERT INTO settings (key, value) VALUES (?, ?)', [storageKey, today]);
    } else {
      expoDb.runSync('UPDATE settings SET value = ? WHERE key = ?', [today, storageKey]);
    }
  } catch {
    // Without a marker we would risk a write on every launch, so skip the entry instead.
    return;
  }

  recordActivity(title, detail);
}

export function useActivityLog() {
  const [items, setItems] = useState<AppActivity[]>(() => listActivity());
  useEffect(() => {
    const refresh = () => setItems(listActivity());
    refresh();
    return subscribeActivity(refresh);
  }, []);

  return items;
}

function subscribeActivity(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
