-- Additional persisted profile fields for the Reviews business and manufacturer workspaces.
ALTER TABLE tenants ADD COLUMN review_url TEXT;
ALTER TABLE tenants ADD COLUMN brand_color TEXT;
ALTER TABLE tenants ADD COLUMN brand_logo TEXT;
-- Preserve the merchant's chosen business name while an invitation email is verified.
ALTER TABLE email_otp_challenges ADD COLUMN invitation_business_name TEXT;
