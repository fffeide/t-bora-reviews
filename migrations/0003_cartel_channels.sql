-- Reviews cartel options used by the existing dashboard.
ALTER TABLE cartels ADD COLUMN nfc_enabled INTEGER NOT NULL DEFAULT 1 CHECK (nfc_enabled IN (0,1));
ALTER TABLE cartels ADD COLUMN qr_enabled INTEGER NOT NULL DEFAULT 1 CHECK (qr_enabled IN (0,1));
