const fs = require('fs');
const path = require('path');

// Read .env
const envPath = path.resolve(__dirname, '../.env');
const env = {};
if (fs.existsSync(envPath)) {
  const lines = fs.readFileSync(envPath, 'utf8').split('\n');
  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed && !trimmed.startsWith('#') && trimmed.includes('=')) {
      const idx = trimmed.indexOf('=');
      env[trimmed.substring(0, idx).trim()] = trimmed.substring(idx + 1).trim();
    }
  }
}

const url = env.EXPO_PUBLIC_SUPABASE_URL;
const key = env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
if (!url || !key) throw new Error('Configure the Supabase URL and public key in .env first.');

const tables = {
  profiles: ['id', 'email', 'full_name', 'avatar_url', 'currency', 'locale', 'onboarded', 'last_active_at', 'created_at', 'updated_at'],
  user_settings: ['user_id', 'theme', 'haptic_feedback', 'animations_enabled', 'default_transaction_type', 'screenshot_block', 'auto_lock_seconds', 'biometric_unlock', 'notify_daily', 'notify_daily_time', 'notify_bills', 'notify_recurring', 'notify_budget_alert', 'currency', 'base_currency', 'exchange_rate', 'exchange_rate_date', 'exchange_rate_custom', 'created_at', 'updated_at'],
  accounts: ['id', 'user_id', 'name', 'type', 'initial_balance', 'currency', 'color', 'icon', 'archived_at', 'created_at', 'updated_at', 'deleted_at'],
  categories: ['id', 'user_id', 'name', 'type', 'icon', 'color', 'is_default', 'hidden', 'created_at', 'updated_at', 'deleted_at'],
  transactions: ['id', 'user_id', 'account_id', 'category_id', 'type', 'amount', 'date', 'merchant', 'note', 'to_account_id', 'created_at', 'updated_at', 'deleted_at'],
  budgets: ['id', 'user_id', 'category_id', 'month', 'limit_paise', 'created_at', 'updated_at', 'deleted_at'],
  goals: ['id', 'user_id', 'name', 'target_paise', 'saved_paise', 'target_date', 'account_id', 'image_url', 'category', 'created_at', 'updated_at', 'deleted_at'],
  recurring_rules: ['id', 'user_id', 'name', 'amount', 'interval', 'next_due', 'active', 'kind', 'account_id', 'category_id', 'type', 'merchant', 'note', 'created_at', 'updated_at', 'deleted_at'],
  loans: ['id', 'user_id', 'direction', 'name', 'amount', 'note', 'settled_at', 'created_at', 'updated_at', 'deleted_at'],
  attachments: ['id', 'user_id', 'transaction_id', 'file_name', 'file_size', 'content_type', 'storage_path', 'created_at', 'updated_at', 'deleted_at'],
};

function authHeaders() {
  const headers = { apikey: key };
  if (!key.startsWith('sb_publishable_')) {
    headers.Authorization = `Bearer ${key}`;
  }
  return headers;
}

async function checkSchema() {
  console.log('=== Supabase PostgreSQL Schema Health Check ===');
  console.log('Endpoint:', url);
  let totalTables = 0;
  let passedTables = 0;
  let totalColumns = 0;
  let passedColumns = 0;

  for (const [table, columns] of Object.entries(tables)) {
    totalTables++;
    try {
      // 1. Check table existence
      const tableRes = await fetch(`${url}/rest/v1/${table}?select=*&limit=0`, {
        headers: authHeaders(),
      });

      if (!tableRes.ok) {
        const err = await tableRes.text();
        console.log(`❌ Table [${table}]: FAILED (HTTP ${tableRes.status}) -> ${err}`);
        continue;
      }

      // 2. Check each required column
      const colsQuery = columns.join(',');
      const colRes = await fetch(`${url}/rest/v1/${table}?select=${colsQuery}&limit=0`, {
        headers: authHeaders(),
      });

      if (colRes.ok) {
        passedTables++;
        passedColumns += columns.length;
        totalColumns += columns.length;
        console.log(`✅ [${table}] (${columns.length} columns verified): OK`);
      } else {
        const err = await colRes.text();
        console.log(`⚠️ Table [${table}] exists, but column mismatch: ${err}`);
      }
    } catch (e) {
      console.log(`❌ Table [${table}]: ERROR -> ${e.message}`);
    }
  }

  // 3. Check Storage bucket 'receipts'
  try {
    const bucketRes = await fetch(`${url}/storage/v1/bucket/receipts`, {
      headers: {
        apikey: key,
        Authorization: `Bearer ${key}`,
      },
    });
    if (bucketRes.ok) {
      console.log(`✅ Storage Bucket [receipts]: OK`);
    } else {
      console.log(`⚠️ Storage Bucket [receipts]: HTTP ${bucketRes.status} (Private bucket or missing)`);
    }
  } catch (e) {
    console.log(`⚠️ Storage Bucket [receipts]: ${e.message}`);
  }

  console.log('===============================================');
  console.log(`Result: ${passedTables}/${totalTables} tables verified matching application schema.`);
}

checkSchema();
