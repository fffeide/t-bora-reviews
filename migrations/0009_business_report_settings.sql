CREATE TABLE IF NOT EXISTS business_report_settings (
  tenant_id TEXT PRIMARY KEY REFERENCES tenants(id) ON DELETE CASCADE,
  delivery_day TEXT NOT NULL DEFAULT 'monday' CHECK (delivery_day IN ('monday','friday','sunday')),
  delivery_hour TEXT NOT NULL DEFAULT '09:00',
  channel TEXT NOT NULL DEFAULT 'email' CHECK (channel IN ('email','whatsapp','both')),
  email_recipient TEXT NOT NULL DEFAULT '',
  whatsapp_phone TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
