import assert from 'node:assert/strict';
import { createHash, createHmac, randomBytes } from 'node:crypto';
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { execFileSync, spawn } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';

const loginSource = readFileSync(new URL('../src/features/auth/LoginView.tsx', import.meta.url), 'utf8');
const registerSource = readFileSync(new URL('../src/features/auth/RegisterView.tsx', import.meta.url), 'utf8');
const invitationSource = readFileSync(new URL('../src/features/auth/InvitationAcceptView.tsx', import.meta.url), 'utf8');
const manufacturerStaffSource = readFileSync(new URL('../src/features/manufacturer/ManufacturerStaffView.tsx', import.meta.url), 'utf8');
const landingSource = readFileSync(new URL('../src/features/public/LandingView.tsx', import.meta.url), 'utf8');
const landingStyles = readFileSync(new URL('../src/styles/landing-tabora.css', import.meta.url), 'utf8');
const businessDashboardSource = readFileSync(new URL('../src/features/business/BusinessDashboard.tsx', import.meta.url), 'utf8');
const businessOnboardingSource = readFileSync(new URL('../src/features/business/BusinessOnboardingModal.tsx', import.meta.url), 'utf8');
const qrPreviewSource = readFileSync(new URL('../src/components/ui/QRPreview.tsx', import.meta.url), 'utf8');
const manufacturerDashboardSource = readFileSync(new URL('../src/features/manufacturer/ManufacturerDashboard.tsx', import.meta.url), 'utf8');
const accountViewSource = readFileSync(new URL('../src/features/business/AccountView.tsx', import.meta.url), 'utf8');
const reportsViewSource = readFileSync(new URL('../src/features/business/ReportsView.tsx', import.meta.url), 'utf8');
const mockApiSource = readFileSync(new URL('../src/api/mockApi.ts', import.meta.url), 'utf8');
const firestoreApiSource = readFileSync(new URL('../src/api/firestoreApi.ts', import.meta.url), 'utf8');
const workerSource = readFileSync(new URL('../worker/index.ts', import.meta.url), 'utf8');
const authSource = readFileSync(new URL('../worker/auth.ts', import.meta.url), 'utf8');
const supabaseSource = readFileSync(new URL('../worker/supabase.ts', import.meta.url), 'utf8');
const supabaseSessionSource = readFileSync(new URL('../worker/supabase-auth-session.ts', import.meta.url), 'utf8');
const supabaseAuthSource = readFileSync(new URL('../worker/supabase-auth.ts', import.meta.url), 'utf8');
const supabaseReviewsSource = readFileSync(new URL('../worker/supabase-reviews.ts', import.meta.url), 'utf8');
const supabaseCartelReplacement = readFileSync(new URL('../supabase/migrations/20261205011005_replace_cartel_atomic.sql', import.meta.url), 'utf8');
const supabaseCartelReplacementHardening = readFileSync(new URL('../supabase/migrations/20261205011325_fix_replace_cartel_actor_validation.sql', import.meta.url), 'utf8');
const supabaseCartelScanOperations = readFileSync(new URL('../supabase/migrations/20261205010953_supabase_cartel_scan_operations.sql', import.meta.url), 'utf8');
const supabaseStaffServerOnly = readFileSync(new URL('../supabase/migrations/20261205013000_business_staff_server_only_mutations.sql', import.meta.url), 'utf8');
const supabaseDropUnscopedReplacement = readFileSync(new URL('../supabase/migrations/20261205011504_drop_unscoped_replace_cartel.sql', import.meta.url), 'utf8');
const supabaseSchema = readFileSync(new URL('../supabase/migrations/20261204014718_initial_reviews_schema.sql', import.meta.url), 'utf8');
const supabaseHardening = readFileSync(new URL('../supabase/migrations/20261204014828_harden_column_permissions.sql', import.meta.url), 'utf8');
const supabaseSecurity = readFileSync(new URL('../supabase/migrations/20261204015230_secure_auth_trigger_and_index_foreign_keys.sql', import.meta.url), 'utf8');
const supabaseApiExposure = readFileSync(new URL('../supabase/migrations/20261204015427_expose_reviews_data_api_schema.sql', import.meta.url), 'utf8');
const supabaseRoleRls = readFileSync(new URL('../supabase/migrations/20261204015515_align_rls_with_product_roles.sql', import.meta.url), 'utf8');
const supabaseServerOnly = readFileSync(new URL('../supabase/migrations/20261204015417_tighten_server_only_table_permissions.sql', import.meta.url), 'utf8');
const supabasePolicyMerge = readFileSync(new URL('../supabase/migrations/20261204015551_merge_profile_select_policy.sql', import.meta.url), 'utf8');
const supabaseBootstrapMigration = readFileSync(new URL('../supabase/migrations/20261204204746_bootstrap_verified_initial_tenant.sql', import.meta.url), 'utf8');
const supabaseInvitationsMigration = readFileSync(new URL('../supabase/migrations/20261204223905_supabase_tenant_invitations.sql', import.meta.url), 'utf8');
const supabaseManufacturerInvitationMigration = readFileSync(new URL('../supabase/migrations/20261204230213_accept_manufacturer_business_invitation.sql', import.meta.url), 'utf8');
const supabaseMigrationPlan = readFileSync(new URL('../docs/MIGRACION_SUPABASE.md', import.meta.url), 'utf8');
const invitationMigration = readFileSync(new URL('../migrations/0019_tenant_profile_and_manufacturer_invites.sql', import.meta.url), 'utf8');
const manufacturerLinkMigration = readFileSync(new URL('../migrations/0020_backfill_business_manufacturer_links.sql', import.meta.url), 'utf8');
const appSource = readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8');
assert.ok(supabaseSource.includes('requestSupabaseEmailOtp') && supabaseSource.includes('verifySupabaseEmailOtp') && supabaseSource.includes('refreshSupabaseSession'), 'Supabase adapter must cover OTP request, verification and refresh.');
assert.ok(supabaseSource.includes('auth/v1/admin/users') && supabaseSource.includes('bootstrap_initial_tenant'), 'New registrations must create Auth users server-side and bootstrap their first tenant through the transactional RPC.');
assert.ok(supabaseBootstrapMigration.includes('auth.users') && supabaseBootstrapMigration.includes('email_confirmed_at') && supabaseBootstrapMigration.includes('pg_advisory_xact_lock'), 'Initial tenant bootstrap must require a verified Auth user and serialize retries.');
assert.ok(supabaseBootstrapMigration.includes('from anon, authenticated') && supabaseBootstrapMigration.includes('to service_role'), 'Initial tenant bootstrap RPC must be executable only by the server service role.');
assert.ok(supabaseInvitationsMigration.includes('accept_tenant_invitation') && supabaseInvitationsMigration.includes('pg_advisory_xact_lock') && supabaseInvitationsMigration.includes('used_by_user_id'), 'Invitation acceptance must be atomic, one-time and bound to the verified user.');
assert.ok(supabaseInvitationsMigration.includes('from public, anon, authenticated') && supabaseInvitationsMigration.includes('to service_role'), 'Invitation acceptance RPC must be service-role only.');
assert.ok(supabaseManufacturerInvitationMigration.includes('accept_manufacturer_business_invitation') && supabaseManufacturerInvitationMigration.includes('pg_advisory_xact_lock') && supabaseManufacturerInvitationMigration.includes('insert into public.cartels'), 'Manufacturer invitations must atomically link or create a business and its first cartel.');
assert.ok(supabaseManufacturerInvitationMigration.includes('from public, anon, authenticated') && supabaseManufacturerInvitationMigration.includes('to service_role'), 'Manufacturer business invitation RPC must be service-role only.');
assert.ok(supabaseSessionSource.includes("name: 'AES-GCM'") && supabaseSessionSource.includes('SUPABASE_SESSION_SECRET'), 'Supabase browser sessions must be authenticated and encrypted with a Worker secret.');
assert.ok(supabaseSessionSource.includes('HttpOnly') && supabaseSessionSource.includes('SameSite=Lax') && supabaseSessionSource.includes('Secure;'), 'Supabase session cookies must be HttpOnly, SameSite=Lax and Secure outside local development.');
assert.ok(supabaseSessionSource.includes('refreshSupabaseSession') && supabaseSessionSource.includes('getSupabaseAuthUser'), 'Supabase sessions must rotate refresh tokens and validate the user with Auth.');
assert.ok(supabaseAuthSource.includes("SUPABASE_AUTH_ENABLED === 'true'") && supabaseAuthSource.includes('SUPABASE_AUTH_ROUTE_NOT_READY'), 'Supabase auth must be opt-in and fail closed for unmigrated legacy auth routes.');
assert.ok(supabaseAuthSource.includes('createSupabaseAuthUser') && supabaseAuthSource.includes('requestSupabaseEmailOtp'), 'Supabase registration must create an unverified Auth user and send the configured email OTP.');
assert.ok(supabaseAuthSource.includes("verifySupabaseEmailOtp(c.env, email, code, 'email')") && supabaseAuthSource.includes('bootstrapSupabaseInitialTenant'), 'Registration OTP must verify as signup and create the initial tenant only after verification.');
assert.ok(supabaseAuthSource.includes('resolveSupabaseSession') && supabaseAuthSource.includes('signOutSupabaseSession'), 'Supabase /me and logout must validate and revoke the encrypted session.');
assert.ok(supabaseAuthSource.includes("/api/auth/active-tenant") && supabaseAuthSource.includes("/api/auth/tenants"), "The Supabase auth surface must support listing and switching a user workspaces.");
assert.ok(supabaseAuthSource.includes('handleInvitationPreview') && supabaseAuthSource.includes('handleInvitationAccept') && supabaseAuthSource.includes('handleCreateTenantInvitation'), 'Invitation preview, acceptance and management must use the Supabase server adapter.');
assert.ok(supabaseAuthSource.includes('pendingInvitationKey') && supabaseAuthSource.includes('invitation-code') && supabaseAuthSource.includes('INVITATION_CHALLENGE_MISSING'), 'Email-first team invitations must keep a short-lived, email-bound challenge in KV.');
assert.ok(supabaseAuthSource.includes('pendingInvite.otp_type') && supabaseAuthSource.includes('pendingInvite.user_id') && supabaseAuthSource.includes('rpc/accept_tenant_invitation'), 'Invitation OTP must verify the intended Auth user before atomically consuming the invitation.');
assert.ok(supabaseAuthSource.includes('created_user') && supabaseAuthSource.includes('deleteSupabaseAuthUser'), 'A newly created unverified Auth user must be cleaned up if invitation email delivery fails.');
assert.ok(supabaseAuthSource.includes('handleCreateManufacturerBusinessInvitation') && supabaseAuthSource.includes('handleAcceptManufacturerBusinessInvitation') && supabaseAuthSource.includes('accept_manufacturer_business_invitation'), 'Manufacturer business invitations must create a link and atomically add the first poster for a verified business owner.');
assert.equal(/\.env\.DB|DB\.prepare/.test(supabaseAuthSource), false, 'The new Supabase auth layer must not read or write legacy D1.');
assert.ok(workerSource.indexOf('registerSupabaseAuthRoutes(app)') < workerSource.indexOf('registerAuthRoutes(app)'), 'Supabase auth interception must run before legacy D1 auth routes.');
assert.ok(workerSource.includes("import { registerSupabaseReviewsRoutes } from './supabase-reviews'") && workerSource.includes('registerSupabaseReviewsRoutes(app)'), 'Supabase cartel and redirect routes must be registered in the Worker.');
assert.ok(supabaseAuthSource.includes('export async function resolveSupabaseRouteActor'), 'Supabase business routes must share the verified, refreshed Supabase session resolver.');
assert.ok(supabaseReviewsSource.includes("SUPABASE_REVIEWS_ENABLED === 'true'") && supabaseReviewsSource.includes('SUPABASE_AUTH_ENABLED'), 'Supabase business routes must be separately feature-flagged and require Supabase Auth.');
assert.ok(supabaseReviewsSource.includes("app.use('/api/business/*', failClosed)") && supabaseReviewsSource.includes("app.use('/api/manufacturer/*', failClosed)"), 'Unmigrated business and manufacturer APIs must fail closed instead of falling back to D1 when Supabase Reviews is enabled.');
assert.ok(supabaseReviewsSource.includes('redirectWithSupabase') && supabaseReviewsSource.includes("app.use('/:shortCode'") && supabaseReviewsSource.includes("app.use('/r/:shortCode'"), 'Permanent QR/NFC redirect paths must resolve through Supabase when the migration flag is enabled.');
assert.ok(supabaseReviewsSource.includes("body: JSON.stringify({ id: crypto.randomUUID(), cartel_id: cartel.id, channel, is_test: true })") && supabaseReviewsSource.includes('rpc/record_cartel_scan') && supabaseCartelScanOperations.includes('values (p_scan_id, v_cartel.id, p_channel, p_staff_id, false, now())'), 'Test scans must be excluded from real public QR/NFC interaction metrics.');
assert.ok(supabaseReviewsSource.includes('MANUFACTURER_SUPPLIED_CARTELS') && supabaseReviewsSource.includes('canReadManufacturer') && supabaseReviewsSource.includes('cartels?select=*'), 'Cartel routes must enforce manufacturer assignment and support manufacturer metadata without exposing scan analytics.');
assert.ok(supabaseReviewsSource.includes('https://r.tabora.ar/') && supabaseReviewsSource.includes('validGoogleDestination'), 'QR URLs must keep the permanent r.tabora.ar host and validate Google destinations.');
assert.ok(supabaseReviewsSource.includes('handleBusinessSummary') && supabaseReviewsSource.includes('handleManufacturerSummary') && supabaseReviewsSource.includes("app.use('/api/business/summary'") && supabaseReviewsSource.includes("app.use('/api/manufacturer/summary'"), 'Business and manufacturer scan summaries must be served from Supabase behind the reviews feature flag.');
assert.ok(supabaseReviewsSource.includes('Network totals are aggregate only') && supabaseReviewsSource.includes('topCartel: null'), 'Manufacturer summaries must not expose individual business scan analytics.');
assert.ok(supabaseReviewsSource.includes('recentScans') && supabaseReviewsSource.includes('scansByHour') && supabaseReviewsSource.includes('activeCartelesCount'), 'Business summary must preserve the frontend scan analytics contract.');
assert.ok(supabaseReviewsSource.includes('handleBusinessStaff') && supabaseReviewsSource.includes("app.use('/api/business/staff'") && supabaseReviewsSource.includes('readStaffScans'), 'Business staff management and monthly scan attribution must use Supabase.');
assert.ok(supabaseReviewsSource.includes('handleBusinessAlerts') && supabaseReviewsSource.includes("app.use('/api/business/alerts'") && supabaseCartelScanOperations.includes("'first_scan'"), 'Business alerts must be read and acknowledged through the Supabase data layer.');
assert.ok(supabaseReviewsSource.includes('handleBusinessReports') && supabaseReviewsSource.includes("app.use('/api/business/reports'") && supabaseReviewsSource.includes('weekly-preview'), 'Business reports, weekly preview and delivery settings must use Supabase.');
assert.ok(supabaseStaffServerOnly.includes('revoke insert, update, delete on public.business_staff from anon, authenticated') && supabaseStaffServerOnly.includes('grant select on public.business_staff to authenticated'), 'Business staff mutations must be server-only while authorized reads remain available.');


assert.equal(/\.env\.DB|DB\.prepare/.test(supabaseReviewsSource), false, 'Supabase cartel, scan and redirect routes must not access D1.');
assert.ok(supabaseCartelReplacement.includes('for update') && supabaseCartelReplacement.includes('security definer') && supabaseCartelReplacement.includes('replaced_by_cartel_id') && supabaseCartelReplacement.includes('grant execute') && supabaseCartelReplacement.includes('to service_role'), 'Cartel replacement must be atomic, preserve the printed short code and be server-only.');
assert.ok(supabaseCartelReplacementHardening.includes('p_actor_user_id') && supabaseCartelReplacementHardening.includes('public.memberships') && !supabaseCartelReplacementHardening.includes('private.has_tenant_role'), 'The service-role replacement RPC must validate the explicit actor membership rather than auth.uid().');
assert.ok(supabaseCartelScanOperations.includes('record_cartel_scan') && supabaseCartelScanOperations.includes('business_cartel_scan_stats') && supabaseCartelScanOperations.includes('cartel_scan_detail'), 'Scan recording and business analytics must be transactional and server-only.');
assert.ok(supabaseDropUnscopedReplacement.includes('drop function if exists public.replace_cartel') && supabaseDropUnscopedReplacement.includes('text,text,text,text,text,text,text,text,text'), 'The unused unscoped replacement overload must be removed.');
assert.ok(supabaseReviewsSource.includes('rpc/record_cartel_scan') && supabaseCartelScanOperations.includes("'first_scan'") && supabaseCartelScanOperations.includes('first-scan:'), 'Real redirects must call the transactional scan RPC, which creates a deduplicated first-interaction alert.');



assert.ok(supabaseMigrationPlan.includes('no quiere migrar datos') && supabaseMigrationPlan.includes('No importar ningún registro de D1'), 'The approved Supabase rollout must start empty and never import D1 rows.');
assert.ok(supabaseSource.includes('supabaseUserRest') && supabaseSource.includes('accessToken'), 'User-scoped PostgREST requests must forward the Supabase access token for RLS.');
assert.ok(supabaseSource.includes('SUPABASE_SERVICE_ROLE_KEY') && supabaseSource.includes('supabaseServiceRest'), 'Service-role access must remain a server-only Worker binding.');
assert.ok(supabaseSchema.includes('enable row level security') && !supabaseSchema.includes('create table public.marketplace_listings'), 'Supabase baseline must enable RLS and exclude the legacy marketplace.');
assert.ok(supabaseHardening.includes('Only the business can change the Google destination') && supabaseHardening.includes('revoke all on public.google_business_connections from authenticated'), 'Supabase hardening must protect cartel ownership and Google credentials.');
assert.ok(supabaseSecurity.includes('revoke all on function public.handle_new_auth_user()') && supabaseSecurity.includes('google_connections_server_only'), 'Supabase security migration must block direct trigger RPC and keep Google credentials server-only.');
const exposedApiSchemas = supabaseApiExposure.match(/pgrst\.db_schemas\s*=\s*'([^']+)'/i)?.[1]?.split(',').map((schema) => schema.trim()) || [];
assert.deepEqual(exposedApiSchemas, ['public', 'storage', 'graphql_public'], 'Only the secured public API schemas should be exposed; private helpers must remain internal.');
assert.ok(supabaseRoleRls.includes("Only the business owner can change the Google destination") && supabaseRoleRls.includes("has_tenant_role(business_id,array['business_owner'])"), 'Only business owners may create posters or change Google destinations.');
assert.ok(supabaseRoleRls.includes('profiles_select_platform_admin') && supabaseRoleRls.includes("t.type='manufacturer'"), 'Platform admins may inspect profiles and invitation roles must match tenant type.');
assert.ok(supabaseServerOnly.includes('REVOKE INSERT, UPDATE, DELETE') && supabaseServerOnly.includes('public.memberships'), 'Sensitive identity and tenant-membership writes must stay server-side.');
assert.ok(supabasePolicyMerge.includes('profiles_select_self_or_platform_admin'), 'Profile read access must use one combined RLS policy.');
assert.ok(workerSource.includes("import type { SupabaseBindings } from './supabase'"), 'Worker bindings must accept optional Supabase configuration without enabling the migration.');
assert.equal(registerSource.includes('&pass='), false, 'Registration must never put passwords in navigation URLs.');
assert.equal(loginSource.includes("searchParams.get('pass')"), false, 'Login must never preload passwords from URLs.');
assert.equal(loginSource.includes("searchParams.has('pass')"), false, 'Login must not accept legacy password query strings.');
assert.ok(loginSource.includes('autoComplete="one-time-code"'), 'OTP input must support native one-time-code autofill.');
assert.ok(loginSource.includes('requestEmailCode') && loginSource.includes('verifyEmailCode'), 'Login must use email code authentication.');
assert.ok(invitationSource.includes('autoComplete="one-time-code"'), 'Team invitation acceptance must support native OTP autofill.');
assert.ok(invitationSource.includes('Aceptá tu invitación') && invitationSource.includes('Invitación aceptada'), 'Invitation UI must distinguish team access from manufacturer-to-business poster linking.');
assert.ok(invitationSource.includes('invitationToken') && invitationSource.includes('verifyEmailCode') && invitationSource.includes('code, token'), 'Invitation acceptance must bind email-code verification to its invitation token.');
assert.ok(readFileSync(new URL('../worker/auth.ts', import.meta.url), 'utf8').includes('i.token_hash = ? AND i.used_at IS NULL AND i.revoked_at IS NULL'), 'Invitation OTP lookup must be bound to the unexpired invitation token.');
assert.ok(manufacturerStaffSource.includes('expiresInHours') && manufacturerStaffSource.includes('createManufacturerInvite'), 'Manufacturer team invites must have a role and explicit expiry.');
assert.ok(landingSource.includes('Gran Café Tortoni') && landingSource.includes('no está afiliada'), 'Landing demo must use a clearly disclosed real-business example.');
assert.ok(landingSource.includes('RedirectExperience compact') && landingSource.includes('onAction'), 'Landing demo must reuse the production QR redirect experience.');
assert.equal(landingSource.includes('recordScan('), false, 'Landing demo must never create real scan telemetry.');
assert.ok(landingStyles.includes('.tb') && landingStyles.includes('prefers-reduced-motion'), 'Landing styles must be scoped and respect reduced-motion preferences.');
assert.ok(registerSource.includes("'/resumen?welcome=1'") || registerSource.includes('"/resumen?welcome=1"'), 'New business registration must open the onboarding flow after account creation.');
assert.ok(businessDashboardSource.includes("get('welcome')==='1'") && businessDashboardSource.includes('<BusinessOnboardingModal'), 'Business dashboard must mount onboarding for new registrations.');
assert.ok(businessDashboardSource.includes('user.hasSeenOnboarding===false'), 'New business owners must be shown onboarding even when they enter through an invitation flow.');
assert.ok(businessDashboardSource.includes("const isBusinessOwner=user?.role==='business_owner'"), 'Business dashboard must derive owner-only UI from the authenticated role.');
assert.ok(businessDashboardSource.includes('isProPlan&&isBusinessOwner&&<button className="btn p" onClick={createInvite}'), 'Only business owners may see the team invitation action.');
assert.ok(businessDashboardSource.includes('Solo el titular puede modificar este destino.'), 'Business staff must see review destinations as read-only.');
assert.ok(businessDashboardSource.includes('Solo el titular puede modificar los datos del comercio.'), 'Business staff must see the business profile as read-only.');
assert.ok(businessDashboardSource.includes('enabled:!!businessId&&isProPlan&&isBusinessOwner'), 'Staff sessions must not make forbidden pending-invitation API requests.');
assert.ok(workerSource.includes("app.post('/api/users/:id/onboarded'") && workerSource.includes('has_seen_onboarding = 1'), 'Onboarding completion must be persisted by an authenticated Worker route.');
assert.ok(authSource.includes('u.has_seen_onboarding') && authSource.includes('hasSeenOnboarding: Boolean(user.has_seen_onboarding)'), 'Authenticated identity must return the persisted onboarding state.');
assert.ok(accountViewSource.includes('Revisar configuración inicial') && accountViewSource.includes('setIsOnboardingOpen(true)'), 'Existing business owners must be able to reopen their setup wizard.');
assert.ok(businessOnboardingSource.includes('await api.updateTenant') && businessOnboardingSource.includes('await markUserOnboarded'), 'Onboarding completion must persist business data before marking the user onboarded.');
assert.equal(/Café de la Esquina|Av\\. Corrientes 1540|placeid=ChIJN1t_tDeuEmsRUsoyG83frY4/.test(businessOnboardingSource), false, 'Business onboarding must not preload fictitious business data or review links.');
assert.equal(businessOnboardingSource.includes('claimCartelesByGoogleMapsUrl'), false, 'Onboarding must not claim physical posters implicitly.');
assert.equal(businessOnboardingSource.includes('localStorage.setItem'), false, 'Onboarding completion must rely on persisted account state, not a local-only flag.');
assert.ok(businessOnboardingSource.includes('toastError(\'No se pudo completar la configuración\''), 'Onboarding save failures must be visible to the user.');
assert.ok(businessDashboardSource.includes('stats.totalScans') && businessDashboardSource.includes('stats.scansByDay') && businessDashboardSource.includes('Días con actividad') && businessDashboardSource.includes('Promedio diario') && !businessDashboardSource.includes('Cómo llegan'), 'Business dashboard must show aggregate measured activity without assuming QR/NFC attribution.');
assert.ok(manufacturerDashboardSource.includes('Escaneos · 30 días') && manufacturerDashboardSource.includes('scansByDay') && manufacturerDashboardSource.includes('network-line-chart'), 'Manufacturer dashboard must display a measured 30-day network trend.');
assert.equal(mockApiSource.includes('businesses.length * 12500'), false, 'Mock API must not fabricate manufacturer MRR.');
assert.equal(firestoreApiSource.includes('businesses.length * 12500'), false, 'Firestore fallback must not fabricate manufacturer MRR.');
assert.ok(reportsViewSource.includes('escaneos') && !reportsViewSource.includes('estimatedReviews') && !reportsViewSource.includes('Reseñas estimadas') && !reportsViewSource.includes('Reseñas Est.'), 'Reports must never present scans as estimated or confirmed Google reviews.');
assert.ok(workerSource.includes("app.patch('/api/business/profile/:id'") && workerSource.includes("app.patch('/api/manufacturer/brand'"), 'Business profile and manufacturer brand changes must have persisted Worker routes.');
assert.ok(accountViewSource.includes('{!isManufacturer && (') && accountViewSource.includes('api.updateTenantBrand(tenant.id') && accountViewSource.includes('if (isManufacturer) {') && accountViewSource.includes('readAsDataURL(file)') && accountViewSource.includes('file.size > 200 * 1024') && accountViewSource.includes("'image/webp'"), 'Manufacturer account must save identity, accent color and validated logo uploads through dedicated brand endpoints.');
assert.ok(accountViewSource.includes('const isIndependentBusiness = !tenant?.manufacturerId') && accountViewSource.includes('Producción propia (sin taller vinculado)'), 'A business without a manufacturer relationship must be presented as independent.');
assert.equal(accountViewSource.includes('Toque™ SaaS (Fabricante Oficial)'), false, 'Account settings must not invent an official manufacturer relationship for independent businesses.');
assert.equal(mockApiSource.includes("manufacturerId: isMfg ? undefined : 'mfg-toque-saas'"), false, 'Mock registration must not attach every new business to the platform manufacturer.');
assert.ok(mockApiSource.includes('manufacturerId: bizTenant?.manufacturerId || undefined'), 'Mock poster creation must preserve the business actual manufacturer relationship.');
assert.equal(firestoreApiSource.includes("manufacturerId: isMfg ? undefined : 'mfg-toque-saas'"), false, 'Firestore registration must not attach every new business to the platform manufacturer.');
assert.ok(firestoreApiSource.includes('manufacturerId,') && firestoreApiSource.includes('manufacturerId = bizTenant.manufacturerId || undefined'), 'Firestore poster creation must preserve the business actual manufacturer relationship.');
assert.ok(accountViewSource.includes('const identityPatch = { name: mfgBrandName.trim(), brandLogo: mfgBrandLogo.trim() };') && accountViewSource.includes('api.updateTenantBrand(tenant.id, identityPatch)'), 'Saving manufacturer name/logo must not overwrite the separately managed accent color.');
assert.ok(accountViewSource.includes("setBrandColor(tenant.brandColor || (tenant.type === 'manufacturer' ? '#bec8ff' : '#ffbf1f'));"), 'Account view must sync the active tenant brand color into the theme context.');
assert.ok(workerSource.includes("app.post('/api/manufacturer/business-invitations/:token/accept'"), 'A signed-in business owner must be able to accept a manufacturer cartel link directly.');
assert.ok(authSource.includes("invitation.role === 'business_owner'") && authSource.includes('invitation_business_name'), 'Manufacturer onboarding invitations must create or reuse a merchant account, not an expiring magic login.');
assert.ok(invitationMigration.includes("'business_owner'") && invitationMigration.includes('review_url') && invitationMigration.includes('brand_logo'), 'Migration must support manufacturer onboarding and persisted profile branding.');
assert.ok(invitationSource.includes('AuthShell') && invitationSource.includes('acceptForCurrentBusiness'), 'Manufacturer cartel invitation must use the approved auth interface and support existing sessions.');
assert.ok(businessDashboardSource.includes('Crear cartel') && businessDashboardSource.includes('QRPreview') && businessDashboardSource.includes('getQrUrl'), 'The active business panel must let independent merchants create a poster and download its QR.');
assert.ok(qrPreviewSource.includes('width: isPro ? resolution : 800') && qrPreviewSource.includes("errorCorrectionLevel: 'Q'") && qrPreviewSource.includes("dark: isPro ? qrColor : '#000000'") && qrPreviewSource.includes("light: isPro ? (transparentBackground ? '#00000000' : backgroundColor) : '#00000000'") && qrPreviewSource.includes('tabora-qr-') && qrPreviewSource.includes('document.body.appendChild(a)') && qrPreviewSource.includes('disabled={isLoading || !dataUrl}'), 'The standard QR must be black/transparent at 800 px and Pro must allow custom colors, backgrounds and resolution.');
assert.ok(workerSource.includes('MANUFACTURER_SUPPLIED_CARTELS') && workerSource.includes('PLAN_LIMIT_REACHED') && workerSource.includes('monthlyPosterLimit = businessPlan === \'pro\' ? 100 : 10') && workerSource.includes("datetime('now', 'start of month')"), 'The Worker must enforce manufacturer assignment and monthly Starter/Pro poster limits.');
assert.ok(authSource.includes('manufacturerId: user.manufacturer_id') && authSource.includes('manufacturer.name AS manufacturer_name'), 'Authenticated commerce identity must expose its internal manufacturer relationship.');
assert.ok(workerSource.includes('manufacturer_id != ?') && workerSource.includes('WHERE EXISTS (') && workerSource.includes('manufacturerLinked'), 'Authenticated manufacturer invitations must guard the business link and cartel creation against concurrent conflicting manufacturers.');
assert.ok(authSource.includes('manufacturer_id != ?') && authSource.includes('invitationConsumed') && authSource.includes('cartelCreated'), 'Email-code manufacturer invitations must guard the business link and cartel creation against concurrent conflicting manufacturers.');
assert.ok(authSource.includes('existing_tenant.type = \'business\'') && authSource.includes('existing_tenant.status = \'active\''), 'Concurrent first-time manufacturer invitations must not create duplicate business accounts for one user.');
assert.ok(manufacturerLinkMigration.includes('COUNT(DISTINCT c.manufacturer_id)') && manufacturerLinkMigration.includes('UPDATE tenants'), 'Existing manufacturer relationships must be backfilled only when unambiguous.');
assert.equal(businessDashboardSource.includes('Agregar cartel'), false, 'Merchants must not manually create manufacturer-owned cartels.');
assert.equal(manufacturerDashboardSource.includes('Generar lote'), false, 'Manufacturer panel must not expose batch cartel generation.');
assert.ok(appSource.includes('ConditionalSiteChrome'), 'Global legal chrome must be conditionally hidden from app workspaces.');

function listFiles(directory) {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    return entry.isDirectory() ? listFiles(path) : [path];
  });
}
for (const file of listFiles('src').filter((path) => path.endsWith('.tsx'))) {
  const source = readFileSync(file, 'utf8');
  assert.doesNotMatch(source, /\bstyle\s*=\s*\{\{/,
    'Strict CSP must not depend on React inline style attributes: ' + file);
}

const baseUrl = 'http://127.0.0.1:8787';
// Keep smoke-test D1 state isolated so repeated runs never collide with old QA fixtures.
const persistDir = mkdtempSync(join(tmpdir(), 'tabora-worker-smoke-'));
async function smokeFetch(url, options = {}) {
  const method = options.method || 'GET';
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10000);
  console.log(`[smoke] ${method} ${url}`);
  try {
    const response = await globalThis.fetch(url, { ...options, signal: controller.signal });
    const body = await response.arrayBuffer();
    console.log(`[smoke] ${response.status} ${url} (body ${body.byteLength} bytes)`);
    return new Response(body.byteLength ? body : null, {
      status: response.status,
      statusText: response.statusText,
      headers: response.headers,
    });
  } catch (error) {
    throw new Error(`Smoke request ${method} ${url} failed: ${error instanceof Error ? error.message : String(error)}`);
  } finally {
    clearTimeout(timeout);
  }
}
const targetUrl = 'https://search.google.com/local/writereview?placeid=QA_SMOKE_TEST';
const shortCode = 'qaQR01';
const ownerToken = randomBytes(32).toString('base64url');
const staffToken = randomBytes(32).toString('base64url');
const otherToken = randomBytes(32).toString('base64url');
const adminToken = randomBytes(32).toString('base64url');
const manufacturerToken = randomBytes(32).toString('base64url');
const manufacturerViewerToken = randomBytes(32).toString('base64url');
const deletionToken = randomBytes(32).toString('base64url');
const expiredToken = randomBytes(32).toString('base64url');
const hash = (value) => createHash('sha256').update(value).digest('hex');

function wrangler(args) {
  console.log(`[smoke] wrangler ${args.join(' ')}`);
  try {
    const result = execFileSync('npx', ['wrangler', ...args, '--persist-to', persistDir], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      timeout: 30000,
    });
    console.log('[smoke] wrangler completed');
    return result;
  } catch (error) {
    const details = error instanceof Error ? error.message : String(error);
    const stderr = error && typeof error === 'object' && 'stderr' in error
      ? String(error.stderr || '')
      : '';
    throw new Error(`Wrangler command failed: ${args.join(' ')}. ${details}\\n${stderr}`);
  }
}

async function waitForWorker(worker) {
  let output = '';
  worker.stdout?.on('data', (chunk) => { output = (output + chunk.toString()).slice(-6000); });
  worker.stderr?.on('data', (chunk) => { output = (output + chunk.toString()).slice(-6000); });

  for (let attempt = 0; attempt < 40; attempt += 1) {
    if (worker.exitCode !== null) {
      throw new Error(`Wrangler terminó antes de iniciar (código ${worker.exitCode}).\\n${output || 'Sin salida de diagnóstico.'}`);
    }
    try {
      const response = await smokeFetch(baseUrl + '/healthz');
      if (response.status === 200) return;
    } catch {
      // Wrangler is still starting.
    }
    await delay(500);
  }
  throw new Error(`El Worker local no respondió en /healthz. Salida de Wrangler:\\n${output || 'Sin salida de diagnóstico.'}`);
}

function queryHasPass(sql) {
  const output = wrangler([
    'd1', 'execute', 'tabora-reviews-db', '--local', '--command', sql,
  ]);
  assert.match(output, /PASS/, 'La consulta D1 no devolvió PASS: ' + output);
}

function sessionHeaders(token, write = false) {
  return {
    Cookie: 'tabora_session=' + token,
    ...(write ? { Origin: baseUrl, 'Content-Type': 'application/json' } : {}),
  };
}

wrangler(['d1', 'migrations', 'apply', 'tabora-reviews-db', '--local']);
wrangler([
  'd1', 'execute', 'tabora-reviews-db', '--local', '--command',
  "INSERT INTO tenants (id, type, name, slug, contact_email, status) VALUES " +
    "('qa-smoke-tenant', 'business', 'QA Smoke', 'qa-smoke', 'owner@example.test', 'active'), " +
    "('qa-other-tenant', 'business', 'QA Other', 'qa-other', 'other@example.test', 'active'), " +
    "('qa-zzz-tenant', 'business', 'QA Second Tenant', 'qa-second', 'second@example.test', 'active'), " +
    "('qa-risk-tenant', 'business', 'QA At Risk', 'qa-risk', 'risk@example.test', 'active'), " +
    "('qa-manufacturer', 'manufacturer', 'QA Manufacturer', 'qa-manufacturer', 'factory@example.test', 'active'), " +
    "('qa-foreign-manufacturer', 'manufacturer', 'QA Foreign Manufacturer', 'qa-foreign-manufacturer', 'foreign-factory@example.test', 'active'); " +
  "UPDATE tenants SET plan = 'pro' WHERE id = 'qa-manufacturer'; " +
  "INSERT INTO users (id, email, name, password_hash, email_verified_at, status) VALUES " +
    "('qa-owner', 'owner@example.test', 'QA Owner', NULL, datetime('now'), 'active'), " +
    "('qa-staff', 'staff@example.test', 'QA Staff', NULL, datetime('now'), 'active'), " +
    "('qa-other-owner', 'other@example.test', 'QA Other Owner', NULL, datetime('now'), 'active'), " +
     "('qa-manufacturer-user', 'factory@example.test', 'QA Manufacturer User', NULL, datetime('now'), 'active'), " +
    "('qa-manufacturer-viewer', 'factory-viewer@example.test', 'QA Manufacturer Viewer', NULL, datetime('now'), 'active'); " +
  "INSERT INTO memberships (user_id, tenant_id, role) VALUES " +
    "('qa-owner', 'qa-smoke-tenant', 'business_owner'), " +
    "('qa-owner', 'qa-zzz-tenant', 'business_owner'), " +
    "('qa-staff', 'qa-smoke-tenant', 'business_staff'), " +
    "('qa-other-owner', 'qa-other-tenant', 'business_owner'), " +
     "('qa-manufacturer-user', 'qa-manufacturer', 'manufacturer_admin'), " +
    "('qa-manufacturer-viewer', 'qa-manufacturer', 'manufacturer_viewer'); " +
  "INSERT INTO sessions (id_hash, user_id, active_tenant_id, expires_at) VALUES " +
    "('" + hash(ownerToken) + "', 'qa-owner', 'qa-smoke-tenant', datetime('now', '+1 hour')), " +
    "('" + hash(staffToken) + "', 'qa-staff', 'qa-smoke-tenant', datetime('now', '+1 hour')), " +
    "('" + hash(otherToken) + "', 'qa-other-owner', 'qa-other-tenant', datetime('now', '+1 hour')), " +
   "('" + hash(manufacturerToken) + "', 'qa-manufacturer-user', 'qa-manufacturer', datetime('now', '+1 hour')), " +
   "('" + hash(manufacturerViewerToken) + "', 'qa-manufacturer-viewer', 'qa-manufacturer', datetime('now', '+1 hour')), " +
    "('" + hash(expiredToken) + "', 'qa-owner', 'qa-smoke-tenant', datetime('now', '-1 minute')); " +
  "INSERT INTO cartels (id, tenant_id, business_id, short_code, name, location_description, target_url, status, nfc_enabled, qr_enabled, lineage_id) " +
    "VALUES ('qa-smoke-cartel', 'qa-smoke-tenant', 'qa-smoke-tenant', '" + shortCode + "', 'QA Smoke Cartel', 'Local test', '" + targetUrl + "', 'active', 1, 1, 'qa-smoke-cartel'); " +
   "UPDATE tenants SET manufacturer_id = 'qa-manufacturer' WHERE id = 'qa-smoke-tenant'; " +
  "INSERT INTO cartels (id, tenant_id, business_id, manufacturer_id, short_code, name, location_description, target_url, status, nfc_enabled, qr_enabled, lineage_id) " +
   "VALUES ('qa-mfg-cartel', 'qa-smoke-tenant', 'qa-smoke-tenant', 'qa-manufacturer', 'qaMFG01', 'QA Manufacturer Cartel', 'Local test', '" + targetUrl + "', 'active', 1, 1, 'qa-mfg-cartel'); " +
  "UPDATE tenants SET manufacturer_id = 'qa-manufacturer' WHERE id = 'qa-risk-tenant'; " +
  "INSERT INTO cartels (id, tenant_id, business_id, manufacturer_id, short_code, name, location_description, target_url, status, nfc_enabled, qr_enabled, lineage_id) " +
   "VALUES ('qa-risk-cartel', 'qa-risk-tenant', 'qa-risk-tenant', 'qa-manufacturer', 'qaRISK01', 'QA At Risk Cartel', 'Local test', '" + targetUrl + "', 'active', 1, 1, 'qa-risk-cartel'); " +
  "INSERT INTO cartels (id, tenant_id, business_id, manufacturer_id, short_code, name, location_description, target_url, status, nfc_enabled, qr_enabled, lineage_id) " +
   "VALUES ('qa-foreign-cartel', 'qa-other-tenant', 'qa-other-tenant', 'qa-foreign-manufacturer', 'qaFOREIGN01', 'QA Foreign Manufacturer Cartel', 'Local test', '" + targetUrl + "', 'active', 1, 1, 'qa-foreign-cartel'); " +
  "INSERT INTO scans (id, cartel_id, channel, is_test, created_at) VALUES " +
    "('qa-mfg-scan-qr', 'qa-mfg-cartel', 'qr', 0, datetime('now')), " +
    "('qa-mfg-scan-nfc', 'qa-mfg-cartel', 'nfc', 0, datetime('now', '-1 day')), " +
    "('qa-mfg-scan-test', 'qa-mfg-cartel', 'qr', 1, datetime('now'));",
]);

wrangler([
  'd1', 'execute', 'tabora-reviews-db', '--local', '--command',
  "INSERT INTO tenants (id, type, name, slug, contact_email, status) VALUES ('qa-platform-tenant', 'platform', 'QA Platform', 'qa-platform', 'admin@example.test', 'active'); " +
  "INSERT INTO users (id, email, name, password_hash, email_verified_at, status) VALUES ('qa-platform-admin', 'admin@example.test', 'QA Platform Admin', NULL, datetime('now'), 'active'); " +
  "INSERT INTO memberships (user_id, tenant_id, role) VALUES ('qa-platform-admin', 'qa-platform-tenant', 'platform_admin'); " +
  "INSERT INTO sessions (id_hash, user_id, active_tenant_id, expires_at) VALUES ('" + hash(adminToken) + "', 'qa-platform-admin', 'qa-platform-tenant', datetime('now', '+1 hour'));",
]);

wrangler([
  'd1', 'execute', 'tabora-reviews-db', '--local', '--command',
  "INSERT INTO tenants (id, type, name, slug, contact_email, status) VALUES ('qa-delete-tenant', 'business', 'QA Delete Tenant', 'qa-delete-tenant', 'delete@example.test', 'active'); " +
  "INSERT INTO users (id, email, name, password_hash, email_verified_at, status) VALUES ('qa-delete-user', 'delete@example.test', 'QA Delete User', 'test-hash', datetime('now'), 'active'); " +
  "INSERT INTO memberships (user_id, tenant_id, role) VALUES ('qa-delete-user', 'qa-delete-tenant', 'business_owner'); " +
  "INSERT INTO sessions (id_hash, user_id, active_tenant_id, expires_at) VALUES ('" + hash(deletionToken) + "', 'qa-delete-user', 'qa-delete-tenant', datetime('now', '+1 hour')); " +
  "INSERT INTO magic_link_tokens (token_hash, user_id, email, expires_at) VALUES ('qa-delete-magic', 'qa-delete-user', 'delete@example.test', datetime('now', '+15 minutes')); " +
  "INSERT INTO google_business_connections (tenant_id, connected_by_user_id, refresh_token_ciphertext, scopes) VALUES ('qa-delete-tenant', 'qa-delete-user', 'not-a-valid-ciphertext', 'https://www.googleapis.com/auth/business.manage'); " +
  "INSERT INTO google_review_metrics (tenant_id, average_rating, total_review_count) VALUES ('qa-delete-tenant', 4.8, 25); " +
  "INSERT INTO google_oauth_states (state_hash, user_id, tenant_id, code_verifier_ciphertext, expires_at) VALUES ('qa-delete-state', 'qa-delete-user', 'qa-delete-tenant', 'invalid', datetime('now', '+10 minutes'));",
]);

const worker = spawn(process.execPath, [
  'node_modules/wrangler/bin/wrangler.js', 'dev', '--local', '--var', 'COOKIE_INSECURE:1', '--var', 'AUTH_CODE_PEPPER:tabora-smoke-otp-secret',
  '--ip', '127.0.0.1', '--port', '8787', '--persist-to', persistDir,
], { stdio: ['ignore', 'pipe', 'pipe'], detached: true });

try {
  await waitForWorker(worker);

  const health = await smokeFetch(baseUrl + '/healthz');
  assert.equal(health.status, 200, 'Health check should succeed with local D1.');
  assert.equal(health.headers.get('x-content-type-options'), 'nosniff', 'Security headers must be present.');
  assert.equal(health.headers.get('x-frame-options'), 'SAMEORIGIN', 'Only same-origin framing may be used.');
  assert.equal(health.headers.get('strict-transport-security'), 'max-age=31536000; includeSubDomains');
  const csp = health.headers.get('content-security-policy') || '';
  for (const directive of ["base-uri 'self'", "object-src 'none'", "frame-ancestors 'self'"]) {
    assert.ok(csp.includes(directive), 'CSP must include ' + directive);
  }
  assert.ok(!csp.includes('unsafe-inline') && !csp.includes('unsafe-eval') && !csp.includes('*'), 'CSP must not contain unsafe directives or wildcard sources.');

  const savedBusinessProfile = await smokeFetch(baseUrl + '/api/business/profile/qa-other-tenant', {
    method: 'PATCH',
    headers: sessionHeaders(otherToken, true),
    body: JSON.stringify({
      name: 'QA Other Updated',
      phone: '+5491122334455',
      address: 'Av. Corrientes 1234',
      category: 'Cafetería',
      city: 'CABA',
      website: 'https://example.test',
      reviewUrl: targetUrl,
    }),
  });
  assert.equal(savedBusinessProfile.status, 200, 'Business owner may save the complete commercial profile.');
  const savedBusinessProfileBody = await savedBusinessProfile.json();
  assert.equal(savedBusinessProfileBody.address, 'Av. Corrientes 1234');
  assert.equal(savedBusinessProfileBody.category, 'Cafetería');
  assert.equal(savedBusinessProfileBody.city, 'CABA');
  assert.equal(savedBusinessProfileBody.website, 'https://example.test');
  assert.equal(savedBusinessProfileBody.phone, '+5491122334455');
  const reloadedBusinessIdentity = await smokeFetch(baseUrl + '/api/me', { headers: sessionHeaders(otherToken) });
  assert.equal(reloadedBusinessIdentity.status, 200, 'Business profile fields must be returned on the authenticated tenant identity.');
  const reloadedBusinessTenant = (await reloadedBusinessIdentity.json()).tenant;
  assert.equal(reloadedBusinessTenant.address, 'Av. Corrientes 1234');
  assert.equal(reloadedBusinessTenant.category, 'Cafetería');
  assert.equal(reloadedBusinessTenant.city, 'CABA');
  assert.equal(reloadedBusinessTenant.website, 'https://example.test');
  const insecureBusinessWebsite = await smokeFetch(baseUrl + '/api/business/profile/qa-other-tenant', {
    method: 'PATCH',
    headers: sessionHeaders(otherToken, true),
    body: JSON.stringify({ website: 'http://insecure.example.test' }),
  });
  assert.equal(insecureBusinessWebsite.status, 400, 'Business website must use HTTPS.');

  const onboardingCompletion = await smokeFetch(baseUrl + '/api/users/qa-owner/onboarded', {
    method: 'POST',
    headers: sessionHeaders(ownerToken, true),
  });
  assert.equal(onboardingCompletion.status, 200, 'A user may persist their own onboarding completion.');
  assert.equal((await onboardingCompletion.json()).user.hasSeenOnboarding, true);
  queryHasPass("SELECT CASE WHEN (SELECT has_seen_onboarding FROM users WHERE id = 'qa-owner') = 1 THEN 'PASS' ELSE 'FAIL' END;");
  const forbiddenOnboardingCompletion = await smokeFetch(baseUrl + '/api/users/qa-owner/onboarded', {
    method: 'POST',
    headers: sessionHeaders(otherToken, true),
  });
  assert.equal(forbiddenOnboardingCompletion.status, 403, 'A user cannot mark another account as onboarded.');

  const initialManufacturerIdentity = await smokeFetch(baseUrl + '/api/me', {
    headers: sessionHeaders(manufacturerToken),
  });
  assert.equal(initialManufacturerIdentity.status, 200, 'Manufacturer admin must be able to load their identity.');
  const savedManufacturerBrand = await smokeFetch(baseUrl + '/api/manufacturer/brand', {
    method: 'PATCH',
    headers: sessionHeaders(manufacturerToken, true),
    body: JSON.stringify({
      name: 'QA Manufacturer Brand',
      brandColor: '#123456',
      brandLogo: 'data:image/png;base64,AA==',
    }),
  });
  assert.equal(savedManufacturerBrand.status, 200, 'Manufacturer admin may save name, color and a validated logo.');
  const savedManufacturerBrandBody = await savedManufacturerBrand.json();
  assert.equal(savedManufacturerBrandBody.name, 'QA Manufacturer Brand');
  assert.equal(savedManufacturerBrandBody.brandColor, '#123456');
  assert.equal(savedManufacturerBrandBody.brandLogo, 'data:image/png;base64,AA==');

  const identityOnlySave = await smokeFetch(baseUrl + '/api/manufacturer/brand', {
    method: 'PATCH',
    headers: sessionHeaders(manufacturerToken, true),
    body: JSON.stringify({ name: 'QA Manufacturer Brand Updated', brandLogo: '' }),
  });
  assert.equal(identityOnlySave.status, 200, 'Manufacturer name/logo can be saved without sending a color.');
  const identityOnlyBody = await identityOnlySave.json();
  assert.equal(identityOnlyBody.brandColor, '#123456', 'Saving name/logo alone must preserve the previously saved accent color.');
  assert.equal(identityOnlyBody.brandLogo, undefined, 'An empty logo value must clear the stored logo.');

  const persistedManufacturerIdentity = await smokeFetch(baseUrl + '/api/me', {
    headers: sessionHeaders(manufacturerToken),
  });
  assert.equal(persistedManufacturerIdentity.status, 200);
  const persistedManufacturerTenant = (await persistedManufacturerIdentity.json()).tenant;
  assert.equal(persistedManufacturerTenant.name, 'QA Manufacturer Brand Updated');
  assert.equal(persistedManufacturerTenant.brandColor, '#123456', 'Manufacturer accent color must persist across identity reloads.');
  assert.equal(persistedManufacturerTenant.brandLogo, undefined, 'Cleared manufacturer logo must remain cleared after reload.');

  const businessBrandDenied = await smokeFetch(baseUrl + '/api/manufacturer/brand', {
    method: 'PATCH',
    headers: sessionHeaders(ownerToken, true),
    body: JSON.stringify({ name: 'Cross-tenant edit' }),
  });
  assert.equal(businessBrandDenied.status, 403, 'A business owner cannot edit manufacturer identity.');

  const manufacturerViewerBrandDenied = await smokeFetch(baseUrl + '/api/manufacturer/brand', {
    method: 'PATCH',
    headers: sessionHeaders(manufacturerViewerToken, true),
    body: JSON.stringify({ name: 'Viewer edit' }),
  });
  assert.equal(manufacturerViewerBrandDenied.status, 403, 'A manufacturer viewer cannot edit manufacturer identity.');

  const invalidManufacturerLogo = await smokeFetch(baseUrl + '/api/manufacturer/brand', {
    method: 'PATCH',
    headers: sessionHeaders(manufacturerToken, true),
    body: JSON.stringify({ brandLogo: 'https://example.com/logo.png' }),
  });
  assert.equal(invalidManufacturerLogo.status, 400, 'Manufacturer logo must be a validated PNG, JPG or WebP data URL.');

  const privacyPage = await smokeFetch(baseUrl + '/privacy');
  assert.equal(privacyPage.status, 200, 'The /privacy SPA route must load.');
  assert.equal(privacyPage.headers.get('strict-transport-security'), 'max-age=31536000; includeSubDomains');
  assert.ok((privacyPage.headers.get('content-security-policy') || '').includes("frame-ancestors 'self'"));
  const termsPage = await smokeFetch(baseUrl + '/terms');
  assert.equal(termsPage.status, 200, 'The /terms SPA route must load.');
  const eulaPage = await smokeFetch(baseUrl + '/eula');
  assert.equal(eulaPage.status, 200, 'The /eula SPA route must load.');
  const favicon = await smokeFetch(baseUrl + '/favicon.ico');
  assert.equal(favicon.status, 200);
  assert.ok((favicon.headers.get('content-type') || '').includes('image/svg+xml'));
  const faviconBody = await favicon.text();
  assert.ok(faviconBody.includes('<svg'));
  const sitemap = await smokeFetch(baseUrl + '/sitemap.xml');
  assert.equal(sitemap.status, 200);
  assert.ok((await sitemap.text()).includes('https://reviews.tabora.ar/privacy'));
  const robots = await smokeFetch(baseUrl + '/robots.txt');
  assert.equal(robots.status, 200);
  assert.ok((await robots.text()).includes('Sitemap: https://reviews.tabora.ar/sitemap.xml'));
  const appleIcon = await smokeFetch(baseUrl + '/apple-touch-icon.svg');
  assert.equal(appleIcon.status, 200);
  assert.ok((await appleIcon.text()).includes('<svg'));
  const securityTxt = await smokeFetch(baseUrl + '/.well-known/security.txt');
  assert.equal(securityTxt.status, 200);
  const securityTxtBody = await securityTxt.text();
  assert.ok(securityTxtBody.includes('Contact: https://wa.me/'));
  assert.ok(securityTxtBody.includes('Expires: 2027-11-08T00:00:00.000Z'));

  const indexHtml = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const footerSource = readFileSync(new URL('../src/components/layout/SiteFooter.tsx', import.meta.url), 'utf8');
  const cookieSource = readFileSync(new URL('../src/features/public/CookieBanner.tsx', import.meta.url), 'utf8');
  const appSource = readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8');
  const legalSource = readFileSync(new URL('../src/config/legal.ts', import.meta.url), 'utf8');
  assert.ok(appSource.includes('<SiteFooter />') && appSource.includes('<CookieBanner />'), 'Footer and consent must be mounted outside Routes for all app pages.');
  assert.ok(legalSource.includes('Datos que podemos tratar') && legalSource.includes('Conservación: cuánto tiempo') && legalSource.includes('Cómo solicitar la eliminación'), 'Privacy policy must cover collection, retention and deletion.');
  assert.ok(footerSource.includes('to="/privacy"'), 'Global footer must link to the privacy page.');
  assert.ok(footerSource.includes('to="/terms"'), 'Global footer must link to terms.');
  assert.ok(footerSource.includes('to="/eula"'), 'Global footer must link to EULA.');
  assert.ok(cookieSource.includes('decidedAt: new Date().toISOString()'), 'Consent must store a timestamp.');
  assert.ok(cookieSource.includes("saveChoice('accepted')"));
  assert.ok(cookieSource.includes("saveChoice('rejected')"));
  assert.doesNotMatch(indexHtml, /googletagmanager|google-analytics|clarity[.]ms|hotjar/i, 'No analytics tags may load before consent.');
  assert.ok(indexHtml.includes('href="/favicon.ico"'));
  assert.ok(indexHtml.includes('rel="apple-touch-icon"'));
  assert.ok(indexHtml.includes('property="og:image"'));
  assert.ok(indexHtml.includes('name="twitter:card"'));

  const unknownCodeRequest = await smokeFetch(baseUrl + '/api/auth/request-code', {
    method: 'POST',
    headers: { Origin: baseUrl, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'unknown-otp@example.test' }),
  });
  assert.equal(unknownCodeRequest.status, 200, 'Unknown emails must receive a generic OTP response without account enumeration.');

  const malformedCode = await smokeFetch(baseUrl + '/api/auth/verify-code', {
    method: 'POST',
    headers: { Origin: baseUrl, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'owner@example.test', code: '12ab' }),
  });
  assert.equal(malformedCode.status, 400, 'OTP verification must reject malformed codes.');

  // Exercise real OTP expiry, one-time consumption, and the five-attempt lockout.
  const otpHash = (id, code) => createHmac('sha256', 'tabora-smoke-otp-secret')
    .update('tabora-reviews:email-code:' + id + ':' + code)
    .digest('hex');
  const otpValidId = 'qa-otp-valid';
  const otpLockedId = 'qa-otp-locked';
  const otpExpiredId = 'qa-otp-expired';
  wrangler([
    'd1', 'execute', 'tabora-reviews-db', '--local', '--command',
    "INSERT INTO users (id,email,name,password_hash,email_verified_at,status) VALUES " +
    "('qa-otp-valid-user','otp-valid@example.test','QA OTP Valid',NULL,datetime('now'),'active'), " +
    "('qa-otp-locked-user','otp-locked@example.test','QA OTP Locked',NULL,datetime('now'),'active'), " +
    "('qa-otp-expired-user','otp-expired@example.test','QA OTP Expired',NULL,datetime('now'),'active'); " +
    "INSERT INTO tenants (id,type,name,slug,contact_email,status) VALUES " +
    "('qa-otp-valid-tenant','business','QA OTP Valid','qa-otp-valid-tenant','otp-valid@example.test','active'), " +
    "('qa-otp-locked-tenant','business','QA OTP Locked','qa-otp-locked-tenant','otp-locked@example.test','active'), " +
    "('qa-otp-expired-tenant','business','QA OTP Expired','qa-otp-expired-tenant','otp-expired@example.test','active'); " +
    "INSERT INTO memberships (user_id,tenant_id,role) VALUES " +
    "('qa-otp-valid-user','qa-otp-valid-tenant','business_owner'), " +
    "('qa-otp-locked-user','qa-otp-locked-tenant','business_owner'), " +
    "('qa-otp-expired-user','qa-otp-expired-tenant','business_owner'); " +
    "INSERT INTO email_otp_challenges (id,user_id,email,code_hash,purpose,expires_at) VALUES " +
    "('" + otpValidId + "','qa-otp-valid-user','otp-valid@example.test','" + otpHash(otpValidId, '123456') + "','login',datetime('now','+5 minutes')), " +
    "('" + otpLockedId + "','qa-otp-locked-user','otp-locked@example.test','" + otpHash(otpLockedId, '654321') + "','login',datetime('now','+5 minutes')), " +
    "('" + otpExpiredId + "','qa-otp-expired-user','otp-expired@example.test','" + otpHash(otpExpiredId, '111111') + "','login',datetime('now','-1 minute'));",
  ]);

  const validOtp = await smokeFetch(baseUrl + '/api/auth/verify-code', {
    method: 'POST',
    headers: { Origin: baseUrl, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'otp-valid@example.test', code: '123456' }),
  });
  assert.equal(validOtp.status, 200, 'A valid, unexpired OTP must authenticate successfully.');
  assert.ok(validOtp.headers.get('set-cookie')?.includes('tabora_session='), 'Successful OTP verification must issue a session cookie.');

  const replayedOtp = await smokeFetch(baseUrl + '/api/auth/verify-code', {
    method: 'POST',
    headers: { Origin: baseUrl, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'otp-valid@example.test', code: '123456' }),
  });
  assert.equal(replayedOtp.status, 400, 'A consumed OTP must not be reusable.');

  const expiredOtp = await smokeFetch(baseUrl + '/api/auth/verify-code', {
    method: 'POST',
    headers: { Origin: baseUrl, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'otp-expired@example.test', code: '111111' }),
  });
  assert.equal(expiredOtp.status, 400, 'An expired OTP must be rejected.');

  for (let attempt = 1; attempt <= 5; attempt += 1) {
    const wrongOtp = await smokeFetch(baseUrl + '/api/auth/verify-code', {
      method: 'POST',
      headers: { Origin: baseUrl, 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'otp-locked@example.test', code: '000000' }),
    });
    assert.equal(wrongOtp.status, 400, 'An incorrect OTP must be rejected (attempt ' + attempt + ').');
  }
  queryHasPass(
    "SELECT CASE WHEN attempts = 5 AND used_at IS NOT NULL THEN 'PASS' ELSE 'FAIL' END AS result " +
    "FROM email_otp_challenges WHERE id = '" + otpLockedId + "';",
  );

  const retiredPasswordLogin = await smokeFetch(baseUrl + '/api/auth/login-credentials', {
    method: 'POST',
    headers: { Origin: baseUrl, 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'legacy-password@example.test', pass: 'retired' }),
  });
  assert.equal(retiredPasswordLogin.status, 410, 'Password login must be retired; accounts use email verification codes.');


  const unauthenticated = await smokeFetch(baseUrl + '/api/business/stands');
  assert.equal(unauthenticated.status, 403, 'Business API must reject unauthenticated requests.');
  assert.equal(unauthenticated.headers.get('cache-control'), 'no-store', 'Private API responses must not be cached.');

  const csrf = await smokeFetch(baseUrl + '/api/auth/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({}),
  });
  assert.equal(csrf.status, 403, 'Write APIs must reject requests without a same-origin Origin header.');

  const passwordlessRegistration = await smokeFetch(baseUrl + '/api/auth/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: baseUrl },
    body: JSON.stringify({ name: 'QA Passwordless', email: 'passwordless@example.test', whatsapp: '1155555555', activity: 'negocio' }),
  });
  assert.equal(passwordlessRegistration.status, 503, 'Passwordless registration must reach email delivery; local smoke has no Resend secret.');
  queryHasPass("SELECT CASE WHEN (SELECT COUNT(*) FROM users WHERE email = 'passwordless@example.test') = 0 AND (SELECT COUNT(*) FROM tenants WHERE contact_email = 'passwordless@example.test') = 0 AND (SELECT COUNT(*) FROM magic_link_tokens WHERE email = 'passwordless@example.test') = 0 AND (SELECT COUNT(*) FROM email_otp_challenges WHERE email = 'passwordless@example.test') = 0 THEN 'PASS' ELSE 'FAIL' END;");

  const invalidRegistration = await smokeFetch(baseUrl + '/api/auth/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: baseUrl },
    body: JSON.stringify({}),
  });
  assert.equal(invalidRegistration.status, 400, 'Registration must validate input before creating an account.');

  const directLogin = await smokeFetch(baseUrl + '/api/auth/login-direct', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: baseUrl },
    body: JSON.stringify({ email: 'owner@example.test', role: 'business_owner' }),
  });
  assert.equal(directLogin.status, 403, 'Demo direct login must remain disabled.');

  const tenantListResponse = await smokeFetch(baseUrl + '/api/auth/tenants', { headers: sessionHeaders(ownerToken) });
  assert.equal(tenantListResponse.status, 200);
  const tenantList = await tenantListResponse.json();
  assert.equal(tenantList.activeTenantId, 'qa-smoke-tenant');
  assert.ok(tenantList.tenants.some((tenant) => tenant.id === 'qa-zzz-tenant'), 'Only memberships of the signed-in user may be listed.');

  const switchTenant = await smokeFetch(baseUrl + '/api/auth/active-tenant', {
    method: 'POST', headers: sessionHeaders(ownerToken, true), body: JSON.stringify({ tenantId: 'qa-zzz-tenant' }),
  });
  assert.equal(switchTenant.status, 200, 'A user may switch to another tenant where they have membership.');
  assert.equal((await switchTenant.json()).tenant.id, 'qa-zzz-tenant');
  const secondTenantStands = await smokeFetch(baseUrl + '/api/business/stands', { headers: sessionHeaders(ownerToken) });
  assert.equal(secondTenantStands.status, 200);
  assert.equal((await secondTenantStands.json()).length, 0, 'The selected tenant must not see cartels from the previous tenant.');
  const independentIdentity = await smokeFetch(baseUrl + '/api/me', { headers: sessionHeaders(ownerToken) });
  assert.equal(independentIdentity.status, 200);
  assert.equal((await independentIdentity.json()).tenant.manufacturerId, undefined, 'A direct business account must remain unassigned to a manufacturer.');
  const independentPoster = await smokeFetch(baseUrl + '/api/business/stands', {
    method: 'POST', headers: sessionHeaders(ownerToken, true),
    body: JSON.stringify({ name: 'Independent poster', locationDescription: 'Counter', targetUrl }),
  });
  assert.equal(independentPoster.status, 201, 'A business without a manufacturer may create its own first poster.');
  const secondIndependentPoster = await smokeFetch(baseUrl + '/api/business/stands', {
    method: 'POST', headers: sessionHeaders(ownerToken, true),
    body: JSON.stringify({ name: 'Second independent poster', locationDescription: 'Window', targetUrl }),
  });
  assert.equal(secondIndependentPoster.status, 201, 'The Starter plan allows up to ten own posters per month.');
  for (let posterNumber = 3; posterNumber <= 10; posterNumber += 1) {
    const poster = await smokeFetch(baseUrl + '/api/business/stands', {
      method: 'POST', headers: sessionHeaders(ownerToken, true),
      body: JSON.stringify({ name: `Independent poster ${posterNumber}`, locationDescription: 'Test location', targetUrl }),
    });
    assert.equal(poster.status, 201, `Starter poster ${posterNumber} must remain within the monthly quota.`);
  }
  const eleventhIndependentPoster = await smokeFetch(baseUrl + '/api/business/stands', {
    method: 'POST', headers: sessionHeaders(ownerToken, true),
    body: JSON.stringify({ name: 'Eleventh independent poster', locationDescription: 'Window', targetUrl }),
  });
  assert.equal(eleventhIndependentPoster.status, 409, 'The Starter plan must reject the eleventh own poster in the same month.');

  const forbiddenTenantSwitch = await smokeFetch(baseUrl + '/api/auth/active-tenant', {
    method: 'POST', headers: sessionHeaders(ownerToken, true), body: JSON.stringify({ tenantId: 'qa-other-tenant' }),
  });
  assert.equal(forbiddenTenantSwitch.status, 403, 'A user cannot switch into a tenant without membership.');

  const switchBack = await smokeFetch(baseUrl + '/api/auth/active-tenant', {
    method: 'POST', headers: sessionHeaders(ownerToken, true), body: JSON.stringify({ tenantId: 'qa-smoke-tenant' }),
  });
  assert.equal(switchBack.status, 200, 'The user may switch back to the original tenant.');
  const linkedIdentity = await smokeFetch(baseUrl + '/api/me', { headers: sessionHeaders(ownerToken) });
  assert.equal((await linkedIdentity.json()).tenant.manufacturerId, 'qa-manufacturer', 'A linked business must expose its manufacturer association to the app internally.');

  const createSecondSpace = await smokeFetch(baseUrl + '/api/auth/create-tenant', {
    method: 'POST',
    headers: sessionHeaders(ownerToken, true),
    body: JSON.stringify({ type: 'manufacturer', name: 'QA Second Workshop', phone: '+54 11 5555 1212' }),
  });
  assert.equal(createSecondSpace.status, 201, 'An authenticated business owner may create a second manufacturer space.');
  const secondSpaceIdentity = await createSecondSpace.json();
  assert.equal(secondSpaceIdentity.tenant.type, 'manufacturer');
  assert.equal(secondSpaceIdentity.user.role, 'manufacturer_admin', 'The server assigns the owner role from the requested tenant type.');
  const spacesAfterCreation = await smokeFetch(baseUrl + '/api/auth/tenants', { headers: sessionHeaders(ownerToken) });
  assert.equal(spacesAfterCreation.status, 200);
  const spaceList = await spacesAfterCreation.json();
  assert.ok(spaceList.tenants.some((space) => space.id === secondSpaceIdentity.tenant.id), 'The same identity must retain access to both spaces.');
  assert.ok(spaceList.tenants.some((space) => space.id === 'qa-smoke-tenant'), 'Creating a second space must not remove the original membership.');

  const restoreOriginalSpace = await smokeFetch(baseUrl + '/api/auth/active-tenant', {
    method: 'POST',
    headers: sessionHeaders(ownerToken, true),
    body: JSON.stringify({ tenantId: 'qa-smoke-tenant' }),
  });
  assert.equal(restoreOriginalSpace.status, 200, 'The user may return to the original business after creating a second space.');

  const viewerCannotCreateSpace = await smokeFetch(baseUrl + '/api/auth/create-tenant', {
    method: 'POST',
    headers: sessionHeaders(manufacturerViewerToken, true),
    body: JSON.stringify({ type: 'business', name: 'Viewer must not create a space' }),
  });
  assert.equal(viewerCannotCreateSpace.status, 403, 'A viewer cannot create a new tenant.');




  const businessInviteResponse = await smokeFetch(baseUrl + '/api/business/users/invitations', {
    method: 'POST',
    headers: sessionHeaders(ownerToken, true),
    body: JSON.stringify({ role: 'business_staff', expiresInHours: 24 }),
  });
  assert.equal(businessInviteResponse.status, 201, 'Business owner may create an expiring staff invitation.');
  const businessInvite = await businessInviteResponse.json();
  const businessInviteToken = new URL(businessInvite.inviteUrl).pathname.split('/').pop();
  assert.match(businessInviteToken, /^[A-Za-z0-9_-]{40,50}$/, 'Business invitation token must be high entropy.');
  const businessInviteInfo = await smokeFetch(baseUrl + '/api/auth/invitations/' + businessInviteToken);
  assert.equal(businessInviteInfo.status, 200, 'Business staff invitation may be inspected without a session.');
  const businessInviteDetails = await businessInviteInfo.json();
  assert.equal(businessInviteDetails.tenantName, 'QA Smoke');
  assert.equal(businessInviteDetails.tenantType, 'business');
  assert.equal(businessInviteDetails.role, 'business_staff');

  const businessPendingInvites = await smokeFetch(baseUrl + '/api/business/users/invitations', {
    headers: sessionHeaders(ownerToken),
  });
  assert.equal(businessPendingInvites.status, 200, 'Business owner may list pending staff invitations.');
  const businessInviteRows = await businessPendingInvites.json();
  const businessInviteId = businessInviteRows.find((invite) => invite.id)?.id;
  assert.ok(businessInviteId, 'Business invitations expose revocable IDs, never raw tokens.');

  const staffCannotInvite = await smokeFetch(baseUrl + '/api/business/users/invitations', {
    method: 'POST',
    headers: sessionHeaders(staffToken, true),
    body: JSON.stringify({ role: 'business_staff', expiresInHours: 24 }),
  });
  assert.equal(staffCannotInvite.status, 403, 'Business staff cannot invite additional team members.');

  const invalidBusinessInviteRole = await smokeFetch(baseUrl + '/api/business/users/invitations', {
    method: 'POST',
    headers: sessionHeaders(ownerToken, true),
    body: JSON.stringify({ role: 'business_owner', expiresInHours: 24 }),
  });
  assert.equal(invalidBusinessInviteRole.status, 400, 'Business invitations cannot grant owner or platform roles.');

  const revokeBusinessInvite = await smokeFetch(baseUrl + '/api/business/users/invitations/' + businessInviteId, {
    method: 'DELETE',
    headers: sessionHeaders(ownerToken, true),
  });
  assert.equal(revokeBusinessInvite.status, 200, 'Business owner may revoke a pending invitation.');
  const revokedBusinessInviteInfo = await smokeFetch(baseUrl + '/api/auth/invitations/' + businessInviteToken);
  assert.equal(revokedBusinessInviteInfo.status, 404, 'A revoked business invitation cannot be inspected or accepted.');

  const manufacturerUsers = await smokeFetch(baseUrl + '/api/manufacturer/users', {
    headers: sessionHeaders(manufacturerToken),
  });
  assert.equal(manufacturerUsers.status, 200, 'Manufacturer owner may list team memberships.');
  const manufacturerUserRows = await manufacturerUsers.json();
  assert.ok(manufacturerUserRows.some((member) => member.role === 'owner'), 'The manufacturer owner must be represented in the team list.');

  const teamInviteResponse = await smokeFetch(baseUrl + '/api/manufacturer/users/invitations', {
    method: 'POST',
    headers: sessionHeaders(manufacturerToken, true),
    body: JSON.stringify({ role: 'manufacturer_viewer', expiresInHours: 24 }),
  });
  assert.equal(teamInviteResponse.status, 201, 'Manufacturer owner may create an expiring role-based team invitation.');
  const teamInvite = await teamInviteResponse.json();
  const teamInviteToken = new URL(teamInvite.inviteUrl).pathname.split('/').pop();
  assert.match(teamInviteToken, /^[A-Za-z0-9_-]{40,50}$/, 'Team invitation token must be high entropy.');
  const teamInviteInfo = await smokeFetch(baseUrl + '/api/auth/invitations/' + teamInviteToken);
  assert.equal(teamInviteInfo.status, 200, 'A valid team invitation may be inspected without a session.');
  const teamInviteDetails = await teamInviteInfo.json();
  assert.equal(teamInviteDetails.tenantName, 'QA Manufacturer Brand Updated');
  assert.equal(teamInviteDetails.role, 'manufacturer_viewer');
  assert.equal(teamInviteDetails.roleLabel, 'Lector del taller');

  const pendingInvites = await smokeFetch(baseUrl + '/api/manufacturer/users/invitations', {
    headers: sessionHeaders(manufacturerToken),
  });
  assert.equal(pendingInvites.status, 200, 'Manufacturer owner may list pending team invitations.');
  const pendingInviteRows = await pendingInvites.json();
  const pendingInviteId = pendingInviteRows.find((invite) => invite.role === 'viewer')?.id;
  assert.ok(pendingInviteId, 'Pending invitations must expose revocable IDs without exposing raw tokens.');

  const viewerCannotListInvites = await smokeFetch(baseUrl + '/api/manufacturer/users/invitations', {
    headers: sessionHeaders(manufacturerViewerToken),
  });
  assert.equal(viewerCannotListInvites.status, 403, 'Manufacturer viewers must not list team invitations.');



  const invalidTeamRole = await smokeFetch(baseUrl + '/api/manufacturer/users/invitations', {
    method: 'POST',
    headers: sessionHeaders(manufacturerToken, true),
    body: JSON.stringify({ role: 'manufacturer_admin', expiresInHours: 24 }),
  });
  assert.equal(invalidTeamRole.status, 400, 'Invitations must not allow self-assigned owner or platform roles.');

  const viewerSummary = await smokeFetch(baseUrl + '/api/manufacturer/summary', {
    headers: sessionHeaders(manufacturerViewerToken),
  });
  assert.equal(viewerSummary.status, 200, 'Manufacturer viewer may read the dashboard summary.');

  const viewerCannotCreateBusiness = await smokeFetch(baseUrl + '/api/manufacturer/businesses', {
    method: 'POST',
    headers: sessionHeaders(manufacturerViewerToken, true),
    body: JSON.stringify({ name: 'Viewer should not create', email: 'viewer-create@example.test', phone: '+54 11 5555 1111', category: 'Comercio', reviewUrl: targetUrl }),
  });
  assert.equal(viewerCannotCreateBusiness.status, 403, 'Manufacturer viewer must not create businesses.');

  const viewerCannotInvite = await smokeFetch(baseUrl + '/api/manufacturer/users/invitations', {
    method: 'POST',
    headers: sessionHeaders(manufacturerViewerToken, true),
    body: JSON.stringify({ role: 'manufacturer_viewer', expiresInHours: 24 }),
  });
  assert.equal(viewerCannotInvite.status, 403, 'Manufacturer viewer must not create team invitations.');

  const inviteCodeRequest = await smokeFetch(baseUrl + '/api/auth/request-code', {
    method: 'POST',
    headers: { Origin: baseUrl, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'invitee@example.test', name: 'QA Invitee', invitationToken: teamInviteToken }),
  });
  assert.equal(inviteCodeRequest.status, 503, 'A valid invitation reaches email delivery; local smoke has no Resend secret.');
  queryHasPass("SELECT CASE WHEN (SELECT COUNT(*) FROM users WHERE email = 'invitee@example.test') = 0 AND (SELECT COUNT(*) FROM email_otp_challenges WHERE email = 'invitee@example.test') = 0 AND (SELECT COUNT(*) FROM tenant_invitations WHERE token_hash = '" + hash(teamInviteToken) + "' AND used_at IS NULL AND revoked_at IS NULL) = 1 THEN 'PASS' ELSE 'FAIL' END;");

  const revokeTeamInvite = await smokeFetch(baseUrl + '/api/manufacturer/users/invitations/' + pendingInviteId, {
    method: 'DELETE',
    headers: sessionHeaders(manufacturerToken, true),
  });
  assert.equal(revokeTeamInvite.status, 200, 'Manufacturer owner may revoke an unused invitation from its own tenant.');
  queryHasPass("SELECT CASE WHEN (SELECT revoked_at FROM tenant_invitations WHERE id = '" + pendingInviteId + "') IS NOT NULL THEN 'PASS' ELSE 'FAIL' END;");
  const revokedInviteRequest = await smokeFetch(baseUrl + '/api/auth/request-code', {
    method: 'POST',
    headers: { Origin: baseUrl, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'invitee@example.test', name: 'QA Invitee', invitationToken: teamInviteToken }),
  });
  assert.equal(revokedInviteRequest.status, 404, 'A revoked invitation must no longer issue email verification codes.');


  const manufacturerSummary = await smokeFetch(baseUrl + '/api/manufacturer/summary', {
    headers: sessionHeaders(manufacturerToken),
  });
  assert.equal(manufacturerSummary.status, 200, 'Manufacturer admin may read its summary.');
  const manufacturerStats = await manufacturerSummary.json();
  assert.equal(manufacturerStats.businessesCount, 2, 'Manufacturer summary counts only linked businesses.');
  assert.equal(manufacturerStats.activeCartelesCount, 2, 'Manufacturer summary counts only its active cartels.');
  assert.equal(manufacturerStats.scans30d, 2, 'Manufacturer analytics count real scans from its own network only.');
  assert.equal(manufacturerStats.qrScans30d, 1, 'Manufacturer analytics separate QR scans.');
  assert.equal(manufacturerStats.nfcScans30d, 1, 'Manufacturer analytics separate NFC scans.');
  assert.equal(manufacturerStats.topCartel?.name, 'QA Manufacturer Cartel', 'Manufacturer analytics identify the most scanned cartel.');
  assert.ok(manufacturerStats.scansByDay.length >= 1, 'Manufacturer analytics include a daily scan series.');
  assert.equal(manufacturerStats.mrr, null, 'Manufacturer MRR must remain unavailable until billing data exists.');

  const manufacturerBusinesses = await smokeFetch(baseUrl + '/api/manufacturer/businesses?manufacturerId=qa-other-tenant', {
    headers: sessionHeaders(manufacturerToken),
  });
  assert.equal(manufacturerBusinesses.status, 200, 'Manufacturer admin may list linked businesses.');
  const manufacturerBusinessRows = await manufacturerBusinesses.json();
  assert.deepEqual(manufacturerBusinessRows.map((business) => business.id).sort(), ['qa-risk-tenant', 'qa-smoke-tenant'], 'Client-supplied manufacturerId must not override authenticated tenant scope.');


  const pauseLinkedBusiness = await smokeFetch(baseUrl + '/api/manufacturer/businesses/qa-smoke-tenant', {
    method: 'PATCH',
    headers: sessionHeaders(manufacturerToken, true),
    body: JSON.stringify({ status: 'paused' }),
  });
  assert.equal(pauseLinkedBusiness.status, 200, 'Manufacturer may pause a business in its own network.');
  assert.equal((await pauseLinkedBusiness.json()).isPaused, true, 'Paused state must be persisted and returned.');

  const restoreLinkedBusiness = await smokeFetch(baseUrl + '/api/manufacturer/businesses/qa-smoke-tenant', {
    method: 'PATCH',
    headers: sessionHeaders(manufacturerToken, true),
    body: JSON.stringify({ status: 'active' }),
  });
  assert.equal(restoreLinkedBusiness.status, 200, 'Manufacturer may reactivate a business in its own network.');
  assert.equal((await restoreLinkedBusiness.json()).isPaused, false, 'Active state must be persisted and returned.');

  const cannotPauseForeignBusiness = await smokeFetch(baseUrl + '/api/manufacturer/businesses/qa-other-tenant', {
    method: 'PATCH',
    headers: sessionHeaders(manufacturerToken, true),
    body: JSON.stringify({ status: 'paused' }),
  });
  assert.equal(cannotPauseForeignBusiness.status, 404, 'Manufacturer cannot pause a business outside its network.');

  const manufacturerStands = await smokeFetch(baseUrl + '/api/manufacturer/stands', {
    headers: sessionHeaders(manufacturerToken),
  });
  assert.equal(manufacturerStands.status, 200, 'Manufacturer admin may list its own produced cartels.');
  assert.deepEqual((await manufacturerStands.json()).map((cartel) => cartel.id).sort(), ['qa-mfg-cartel', 'qa-risk-cartel'], 'Manufacturer cartel list must include every cartel in its authenticated network and exclude foreign manufacturers.');

  const manufacturerAtRisk = await smokeFetch(baseUrl + '/api/manufacturer/businesses/at-risk?manufacturerId=qa-other-tenant', {
    headers: sessionHeaders(manufacturerToken),
  });
  assert.equal(manufacturerAtRisk.status, 200, 'Manufacturer admin may read at-risk business metrics.');
  assert.deepEqual((await manufacturerAtRisk.json()).map((item) => item.business.id), ['qa-risk-tenant'], 'At-risk metrics must use authenticated manufacturer scope and exclude recently scanned businesses.');
  const dismissManufacturerRisk = await smokeFetch(baseUrl + '/api/manufacturer/businesses/qa-risk-tenant/dismiss-risk', {
    method: 'POST', headers: sessionHeaders(manufacturerToken, true),
  });
  assert.equal(dismissManufacturerRisk.status, 204, 'Paid manufacturer may dismiss a risk alert.');
  const dismissedManufacturerRisk = await smokeFetch(baseUrl + '/api/manufacturer/businesses/at-risk', {
    headers: sessionHeaders(manufacturerToken),
  });
  assert.deepEqual(await dismissedManufacturerRisk.json(), [], 'Dismissed risk stays hidden until a newer scan makes the inactivity period restart.');
  queryHasPass("UPDATE tenants SET plan = 'free' WHERE id = 'qa-manufacturer'; SELECT 'PASS';");
  const unpaidManufacturerRisk = await smokeFetch(baseUrl + '/api/manufacturer/businesses/at-risk', {
    headers: sessionHeaders(manufacturerToken),
  });
  assert.deepEqual(await unpaidManufacturerRisk.json(), [], 'Free manufacturer plans must not receive risk alerts.');
  queryHasPass("UPDATE tenants SET plan = 'pro' WHERE id = 'qa-manufacturer'; SELECT 'PASS';");

  const businessCannotReadManufacturer = await smokeFetch(baseUrl + '/api/manufacturer/businesses', {
    headers: sessionHeaders(otherToken),
  });
  assert.equal(businessCannotReadManufacturer.status, 403, 'Business owner must not access manufacturer endpoints.');

  const invalidManufacturerBusiness = await smokeFetch(baseUrl + '/api/manufacturer/businesses', {
    method: 'POST',
    headers: sessionHeaders(manufacturerToken, true),
    body: JSON.stringify({ name: 'X', email: 'invalid', phone: '1', category: '', reviewUrl: 'https://example.com' }),
  });
  assert.equal(invalidManufacturerBusiness.status, 400, 'Manufacturer onboarding must validate business details and Google destination.');

  const createManufacturerBusiness = await smokeFetch(baseUrl + '/api/manufacturer/businesses', {
    method: 'POST',
    headers: sessionHeaders(manufacturerToken, true),
    body: JSON.stringify({
      name: 'QA Newly Onboarded Business',
      email: 'new-business@example.test',
      phone: '+54 11 5555-0101',
      category: 'Restaurante',
      reviewUrl: targetUrl,
      manufacturerId: 'qa-other-tenant',
    }),
  });
  assert.equal(createManufacturerBusiness.status, 201, 'Manufacturer may create a linked business and its first cartel.');
  const createdBusiness = await createManufacturerBusiness.json();
  assert.equal(createdBusiness.business.manufacturerId, 'qa-manufacturer', 'Business ownership must use the authenticated manufacturer, not client input.');
  assert.equal(createdBusiness.cartel.manufacturerId, 'qa-manufacturer', 'The initial cartel must be attributed to the authenticated manufacturer.');
  assert.match(createdBusiness.inviteToken, /^[A-Za-z0-9_-]{40,50}$/, 'The invitation must be a high-entropy magic-link token.');

  const reissuedInvitation = await smokeFetch(baseUrl + '/api/manufacturer/businesses/' + createdBusiness.business.id + '/invite', {
    method: 'POST',
    headers: sessionHeaders(manufacturerToken, true),
  });
  assert.equal(reissuedInvitation.status, 200, 'Manufacturer may issue a fresh invitation for its own business.');
  const reissuedInvitationBody = await reissuedInvitation.json();
  assert.match(reissuedInvitationBody.inviteToken, /^[A-Za-z0-9_-]{40,50}$/, 'Reissued invitation must be a high-entropy magic-link token.');

  const foreignInvitation = await smokeFetch(baseUrl + '/api/manufacturer/businesses/qa-other-tenant/invite', {
    method: 'POST',
    headers: sessionHeaders(manufacturerToken, true),
  });
  assert.equal(foreignInvitation.status, 404, 'Manufacturer must not invite a business outside its network.');

  const invitedBusinessLogin = await smokeFetch(baseUrl + '/api/auth/callback', {
    method: 'POST',
    headers: { Origin: baseUrl, 'Content-Type': 'application/json' },
    body: JSON.stringify({ token: reissuedInvitationBody.inviteToken }),
  });
  assert.equal(invitedBusinessLogin.status, 200, 'Business invitation token must activate the invited account.');
  const invitedIdentity = await invitedBusinessLogin.json();
  assert.equal(invitedIdentity.tenant.type, 'business', 'Invitation must authenticate into the new business tenant.');
  assert.equal(invitedIdentity.user.email, 'new-business@example.test', 'Invitation must authenticate the invited email.');

  const adminDenied = await smokeFetch(baseUrl + '/api/admin/tenants', {
    headers: sessionHeaders(ownerToken),
  });
  assert.equal(adminDenied.status, 403, 'Business owner must not access platform administration.');

  const adminStatsDenied = await smokeFetch(baseUrl + '/api/admin/stats', {
    headers: sessionHeaders(ownerToken),
  });
  assert.equal(adminStatsDenied.status, 403, 'Business owner must not access platform-wide metrics.');

  const adminStatsResponse = await smokeFetch(baseUrl + '/api/admin/stats', {
    headers: sessionHeaders(adminToken),
  });
  assert.equal(adminStatsResponse.status, 200, 'Platform admin may read real platform metrics.');
  const platformStats = await adminStatsResponse.json();
  assert.ok(platformStats.totalScans >= 2, 'Platform scan totals must include real non-test scans.');
  assert.ok(platformStats.qrScans >= 1 && platformStats.nfcScans >= 1, 'Platform metrics must split QR and NFC scans.');
  assert.ok(platformStats.activeUsers >= 1, 'Platform metrics must count users with access to active spaces.');
  assert.ok(platformStats.businessCarteles >= 1, 'Platform metrics must count posters generated for businesses.');
  assert.ok(platformStats.manufacturerCarteles >= 1, 'Platform metrics must count posters generated by manufacturers.');
  assert.equal(platformStats.monthlyRevenueArs, null, 'Platform revenue must remain unavailable without a billing ledger.');
  assert.equal(platformStats.annualizedRevenueArs, null, 'ARR must remain unavailable without a billing ledger.');
  assert.equal(platformStats.uptimePercentage, null, 'Historical uptime must remain unavailable without monitoring data.');
  assert.equal(platformStats.linkHealthPercentage, null, 'Link health must remain unavailable without a real crawler metric.');
  assert.equal(platformStats.manufacturers[0]?.monthlyFeeArs, null, 'Manufacturer fees must not be fabricated.');

  const adminHealthDenied = await smokeFetch(baseUrl + '/api/admin/health/details', {
    headers: sessionHeaders(ownerToken),
  });
  assert.equal(adminHealthDenied.status, 403, 'Business owner must not access platform health diagnostics.');

  const adminHealthResponse = await smokeFetch(baseUrl + '/api/admin/health/details', {
    headers: sessionHeaders(adminToken),
  });
  assert.equal(adminHealthResponse.status, 200, 'Platform admin may run read-only health checks.');
  const platformHealth = await adminHealthResponse.json();
  assert.equal(platformHealth.find((item) => item.category === 'database')?.status, 'operational', 'D1 health check must execute a real query.');
  assert.equal(platformHealth.find((item) => item.name === 'Almacenamiento KV')?.status, 'operational', 'KV health check must execute a real read.');
  assert.equal(platformHealth[0]?.uptime90d, null, 'Health checks must not invent historical uptime.');

  const adminHealthSummary = await smokeFetch(baseUrl + '/api/admin/health', {
    headers: sessionHeaders(adminToken),
  });
  assert.equal(adminHealthSummary.status, 200);
  assert.equal((await adminHealthSummary.json()).uptime, null, 'Admin health summary must not claim historical uptime.');

  const adminDiagnostic = await smokeFetch(baseUrl + '/api/admin/health/diagnostic', {
    method: 'POST',
    headers: sessionHeaders(adminToken, true),
  });
  assert.equal(adminDiagnostic.status, 200, 'Platform admin may execute the read-only diagnostics endpoint.');


  const adminTenants = await smokeFetch(baseUrl + '/api/admin/tenants', {
    headers: sessionHeaders(adminToken),
  });
  assert.equal(adminTenants.status, 200, 'Platform admin may list tenants.');
  const tenants = await adminTenants.json();
  assert.ok(tenants.some((tenant) => tenant.id === 'qa-smoke-tenant'), 'Admin list must include tenant records.');

  const suspendTenant = await smokeFetch(baseUrl + '/api/admin/tenants/qa-other-tenant/suspend', {
    method: 'POST',
    headers: sessionHeaders(adminToken, true),
  });
  assert.equal(suspendTenant.status, 200, 'Platform admin may suspend a business tenant.');

  const restoreTenant = await smokeFetch(baseUrl + '/api/admin/tenants/qa-other-tenant/restore', {
    method: 'POST',
    headers: sessionHeaders(adminToken, true),
  });
  assert.equal(restoreTenant.status, 200, 'Platform admin may restore a suspended tenant.');

  const cannotSuspendPlatform = await smokeFetch(baseUrl + '/api/admin/tenants/qa-platform-tenant/suspend', {
    method: 'POST',
    headers: sessionHeaders(adminToken, true),
  });
  assert.equal(cannotSuspendPlatform.status, 404, 'Platform tenant itself must never be suspendable.');

  queryHasPass("SELECT CASE WHEN (SELECT COUNT(*) FROM platform_audit_logs WHERE target_tenant_id = 'qa-other-tenant') = 2 THEN 'PASS' ELSE 'FAIL' END;");

  const googleConnectionUnauthenticated = await smokeFetch(baseUrl + '/api/business/google/connection');
  assert.equal(googleConnectionUnauthenticated.status, 401, 'Google connection must require an authenticated business owner.');
  const googleOAuthStaffDenied = await smokeFetch(baseUrl + '/api/business/google/oauth/start', {
    method: 'POST', headers: sessionHeaders(staffToken, true), body: JSON.stringify({}),
  });
  assert.equal(googleOAuthStaffDenied.status, 401, 'Business staff must not start Google OAuth.');
  const googleOAuthMissingConfig = await smokeFetch(baseUrl + '/api/business/google/oauth/start', {
    method: 'POST', headers: sessionHeaders(ownerToken, true), body: JSON.stringify({}),
  });
  assert.equal(googleOAuthMissingConfig.status, 503, 'OAuth must fail closed until secrets are configured.');

  queryHasPass("INSERT INTO google_business_connections (tenant_id, connected_by_user_id, refresh_token_ciphertext, scopes) VALUES ('qa-smoke-tenant', 'qa-owner', 'v1.invalid.invalid', 'https://www.googleapis.com/auth/business.manage'); SELECT 'PASS';");
  const googleOwnerConnection = await smokeFetch(baseUrl + '/api/business/google/connection', { headers: sessionHeaders(ownerToken) });
  assert.equal(googleOwnerConnection.status, 200);
  assert.equal((await googleOwnerConnection.json()).isConnected, true);
  const googleOtherTenantConnection = await smokeFetch(baseUrl + '/api/business/google/connection', { headers: sessionHeaders(otherToken) });
  assert.equal(googleOtherTenantConnection.status, 200);
  assert.equal((await googleOtherTenantConnection.json()).isConnected, false, 'Another tenant cannot see this connection.');
  const googleOtherTenantDisconnect = await smokeFetch(baseUrl + '/api/business/google/connection', {
    method: 'DELETE', headers: sessionHeaders(otherToken, true),
  });
  assert.equal(googleOtherTenantDisconnect.status, 200);
  queryHasPass("SELECT CASE WHEN EXISTS (SELECT 1 FROM google_business_connections WHERE tenant_id = 'qa-smoke-tenant') THEN 'PASS' ELSE 'FAIL' END;");
  const googleStaffConnection = await smokeFetch(baseUrl + '/api/business/google/connection', { headers: sessionHeaders(staffToken) });
  assert.equal(googleStaffConnection.status, 401, 'Business staff cannot read the Google connection.');

  const oauthState = randomBytes(32).toString('base64url');
  queryHasPass("INSERT INTO google_oauth_states (state_hash, user_id, tenant_id, code_verifier_ciphertext, expires_at) VALUES ('" + hash(oauthState) + "', 'qa-owner', 'qa-smoke-tenant', 'v1.test.test', datetime('now', '+10 minutes')); SELECT 'PASS';");
  const oauthCallbackFirstUse = await smokeFetch(baseUrl + '/api/oauth/google/callback?state=' + oauthState + '&code=fake-code', {
    headers: sessionHeaders(ownerToken), redirect: 'manual',
  });
  assert.equal(oauthCallbackFirstUse.status, 303, 'A valid OAuth state is consumed once.');
  const oauthCallbackReplay = await smokeFetch(baseUrl + '/api/oauth/google/callback?state=' + oauthState + '&code=fake-code', {
    headers: sessionHeaders(ownerToken), redirect: 'manual',
  });
  assert.equal(oauthCallbackReplay.status, 400, 'A consumed OAuth state cannot be reused.');
  queryHasPass("DELETE FROM google_business_connections WHERE tenant_id = 'qa-smoke-tenant'; DELETE FROM google_oauth_states WHERE tenant_id = 'qa-smoke-tenant'; SELECT 'PASS';");

  const ownerList = await smokeFetch(baseUrl + '/api/business/stands', {
    headers: sessionHeaders(ownerToken),
  });
  assert.equal(ownerList.status, 200, 'Business owner must be able to list their cartels.');

  const staffList = await smokeFetch(baseUrl + '/api/business/stands', {
    headers: sessionHeaders(staffToken),
  });
  assert.equal(staffList.status, 200, 'Business staff must be able to read cartels.');

  const staffCreate = await smokeFetch(baseUrl + '/api/business/stands', {
    method: 'POST',
    headers: sessionHeaders(staffToken, true),
    body: JSON.stringify({ name: 'Forbidden', targetUrl }),
  });
  assert.equal(staffCreate.status, 403, 'Staff must not create cartels.');

  const staffEdit = await smokeFetch(baseUrl + '/api/business/stands/qa-smoke-cartel', {
    method: 'PATCH',
    headers: sessionHeaders(staffToken, true),
    body: JSON.stringify({ name: 'Forbidden edit' }),
  });
  assert.equal(staffEdit.status, 403, 'Staff must not edit cartels.');

  const staffTrash = await smokeFetch(baseUrl + '/api/business/stands/qa-smoke-cartel', {
    method: 'PATCH',
    headers: sessionHeaders(staffToken, true),
    body: JSON.stringify({ status: 'trash' }),
  });
  assert.equal(staffTrash.status, 403, 'Staff must not trash or restore cartels.');

  const staffReplace = await smokeFetch(baseUrl + '/api/business/stands/qa-smoke-cartel/replace', {
    method: 'POST',
    headers: sessionHeaders(staffToken, true),
    body: JSON.stringify({ name: 'Forbidden replacement' }),
  });
  assert.equal(staffReplace.status, 403, 'Staff must not replace cartels.');

  const crossTenant = await smokeFetch(baseUrl + '/api/business/stands/qa-smoke-cartel', {
    headers: sessionHeaders(otherToken),
  });
  assert.equal(crossTenant.status, 404, 'A different tenant must not access this cartel.');

  const ownerCreate = await smokeFetch(baseUrl + '/api/business/stands', {
    method: 'POST',
    headers: sessionHeaders(ownerToken, true),
    body: JSON.stringify({
      name: 'Owner-created QA cartel',
      locationDescription: 'Local test',
      targetUrl,
      nfcEnabled: true,
      qrEnabled: true,
    }),
  });
  assert.equal(ownerCreate.status, 403, 'A business linked to a manufacturer must receive its new posters through that manufacturer.');

  const ownerEdit = await smokeFetch(baseUrl + '/api/business/stands/qa-smoke-cartel', {
    method: 'PATCH',
    headers: sessionHeaders(ownerToken, true),
    body: JSON.stringify({ name: 'QA Smoke Cartel Updated' }),
  });
  assert.equal(ownerEdit.status, 200, 'Business owner must be able to edit a cartel.');

  const testScan = await smokeFetch(baseUrl + '/api/business/stands/qa-smoke-cartel/test-scan', {
    method: 'POST',
    headers: sessionHeaders(staffToken, true),
    body: JSON.stringify({ channel: 'nfc' }),
  });
  assert.equal(testScan.status, 200, 'Staff may run a test scan without recording a real visitor.');

  const detail = await smokeFetch(baseUrl + '/api/business/stands/qa-smoke-cartel/detail', {
    headers: sessionHeaders(ownerToken),
  });
  assert.equal(detail.status, 200, 'Owner must be able to read cartel metrics and timeline.');

  const summary = await smokeFetch(baseUrl + '/api/business/summary', {
    headers: sessionHeaders(ownerToken),
  });
  assert.equal(summary.status, 200, 'Owner must be able to read business metrics.');

  const qr = await smokeFetch(baseUrl + '/api/business/stands/qa-smoke-cartel/qr', {
    headers: sessionHeaders(staffToken),
  });
  assert.equal(qr.status, 200, 'Staff may retrieve the QR destination for printing.');

  const linkTest = await smokeFetch(baseUrl + '/api/business/stands/qa-smoke-cartel/test-link', {
    method: 'POST',
    headers: sessionHeaders(ownerToken, true),
  });
  assert.equal(linkTest.status, 200, 'Owner must be able to test a cartel link without creating a scan.');

  for (const channel of ['qr', 'nfc']) {
    const response = await smokeFetch(baseUrl + '/r/' + shortCode + '?via=' + channel, { redirect: 'manual' });
    assert.equal(response.status, 302, channel.toUpperCase() + ' link should redirect.');
    assert.equal(response.headers.get('location'), targetUrl, 'Redirect destination must match the stored Google URL.');
    assert.equal(response.headers.get('cache-control'), 'no-store', 'Redirect must not be cached.');
    assert.equal(response.headers.get('referrer-policy'), 'no-referrer', 'Redirect must not leak referrers.');
  }

  let firstScanAlert;
  for (let attempt = 0; attempt < 10; attempt += 1) {
    const alertsResponse = await smokeFetch(baseUrl + '/api/business/alerts', {
      headers: sessionHeaders(ownerToken),
    });
    assert.equal(alertsResponse.status, 200, 'Owner must be able to list business alerts.');
    const alerts = await alertsResponse.json();
    firstScanAlert = alerts.find((alert) => alert.type === 'first_scan');
    if (firstScanAlert) break;
    await delay(100);
  }
  assert.ok(firstScanAlert, 'The first real scan must create a persisted first-scan alert.');
  assert.equal(firstScanAlert.tenantId, 'qa-smoke-tenant', 'Alert must belong to the authenticated business tenant.');
  assert.equal(firstScanAlert.read, false, 'New alert must be unread.');
  assert.equal((await (await smokeFetch(baseUrl + '/api/business/alerts', { headers: sessionHeaders(ownerToken) })).json()).filter((alert) => alert.type === 'first_scan').length, 1, 'Repeated real scans must not duplicate the first-scan alert.');

  const otherAlerts = await smokeFetch(baseUrl + '/api/business/alerts', {
    headers: sessionHeaders(otherToken),
  });
  assert.equal(otherAlerts.status, 200, 'Other tenant may read its own alert inbox.');
  assert.deepEqual(await otherAlerts.json(), [], 'Alerts must not leak across tenants.');

  const markRead = await smokeFetch(baseUrl + '/api/business/alerts', {
    method: 'PATCH',
    headers: sessionHeaders(ownerToken, true),
    body: JSON.stringify({ alertId: firstScanAlert.id, read: true }),
  });
  assert.equal(markRead.status, 204, 'Owner must be able to mark their own alert as read.');

  const alertsAfterRead = await smokeFetch(baseUrl + '/api/business/alerts', {
    headers: sessionHeaders(ownerToken),
  });
  const updatedAlerts = await alertsAfterRead.json();
  assert.equal(updatedAlerts.find((alert) => alert.id === firstScanAlert.id)?.read, true, 'Read state must persist.');

  const crossTenantMarkRead = await smokeFetch(baseUrl + '/api/business/alerts', {
    method: 'PATCH',
    headers: sessionHeaders(otherToken, true),
    body: JSON.stringify({ alertId: firstScanAlert.id, read: true }),
  });
  assert.equal(crossTenantMarkRead.status, 404, 'A tenant must not mark another tenant alert as read.');

  const reportPreview = await smokeFetch(baseUrl + '/api/business/reports/weekly-preview', {
    headers: sessionHeaders(ownerToken),
  });
  assert.equal(reportPreview.status, 200, 'Owner must receive a real weekly report preview.');
  const preview = await reportPreview.json();
  assert.match(preview.line1, /interacciones reales/, 'Weekly preview must describe measured interactions.');
  assert.match(preview.line3, /no están conectadas/, 'Weekly preview must not invent Google review estimates.');
  assert.equal(typeof preview.suggestedAction, 'string');

  const monthlyReports = await smokeFetch(baseUrl + '/api/business/reports', {
    headers: sessionHeaders(ownerToken),
  });
  assert.equal(monthlyReports.status, 200, 'Owner must receive monthly aggregates.');
  const reportRows = await monthlyReports.json();
  assert.ok(reportRows.some((report) => report.totalScans >= 1), 'Monthly reports must include the real QR/NFC redirect.');

  const staffListBefore = await smokeFetch(baseUrl + '/api/business/staff', { headers: sessionHeaders(ownerToken) });
  assert.equal(staffListBefore.status, 200, 'Owner may list staff.');
  assert.deepEqual(await staffListBefore.json(), [], 'New tenant starts with an empty staff roster.');
  const staffAddDenied = await smokeFetch(baseUrl + '/api/business/staff', {
    method: 'POST', headers: sessionHeaders(staffToken, true),
    body: JSON.stringify({ name: 'Staff forbidden', role: 'Atención' }),
  });
  assert.equal(staffAddDenied.status, 403, 'Staff cannot add other staff members.');
  const staffRosterCreate = await smokeFetch(baseUrl + '/api/business/staff', {
    method: 'POST', headers: sessionHeaders(ownerToken, true),
    body: JSON.stringify({ name: 'QA Colaborador', role: 'Barista' }),
  });
  assert.equal(staffRosterCreate.status, 201, 'Owner may create a staff member.');
  const staffMember = await staffRosterCreate.json();
  assert.match(staffMember.shortCode, /^[a-z0-9]{7}$/);
  assert.equal(staffMember.scansThisMonth, 0);
  const staffRosterEdit = await smokeFetch(baseUrl + '/api/business/staff/' + staffMember.id, {
    method: 'PATCH', headers: sessionHeaders(ownerToken, true),
    body: JSON.stringify({ name: 'QA Colaborador Editado', role: 'Encargado' }),
  });
  assert.equal(staffRosterEdit.status, 200, 'Owner may edit staff details.');
  const staffRedirect = await smokeFetch(baseUrl + '/r/' + staffMember.shortCode, { redirect: 'manual' });
  assert.equal(staffRedirect.status, 302, 'Staff QR link redirects to the business Google destination.');
  assert.equal(staffRedirect.headers.get('location'), targetUrl);
  await delay(100);
  const staffScan = await wrangler(['d1', 'execute', 'tabora-reviews-db', '--local', '--json', '--command',
    "SELECT COUNT(*) AS count FROM scans WHERE staff_id = '" + staffMember.id + "' AND is_test = 0;"]);
  assert.match(staffScan, /"count":\s*1/, 'Staff QR scan must be attributed to that staff member.');
  const staffListAfter = await smokeFetch(baseUrl + '/api/business/staff', { headers: sessionHeaders(ownerToken) });
  const staffMembers = await staffListAfter.json();
  assert.equal(staffMembers[0].scansThisMonth, 1, 'Staff monthly count must come from real scans.');
  const staffDelete = await smokeFetch(baseUrl + '/api/business/staff/' + staffMember.id, {
    method: 'DELETE', headers: sessionHeaders(ownerToken, true),
  });
  assert.equal(staffDelete.status, 200, 'Owner may deactivate staff without deleting historical scans.');
  const inactiveStaffRedirect = await smokeFetch(baseUrl + '/r/' + staffMember.shortCode, { redirect: 'manual' });
  assert.equal(inactiveStaffRedirect.status, 404, 'Inactive staff QR must stop redirecting.');

  const defaultReportSettings = await smokeFetch(baseUrl + '/api/business/reports/settings', {
    headers: sessionHeaders(ownerToken),
  });
  assert.equal(defaultReportSettings.status, 200, 'Owner may read report preferences.');
  assert.equal((await defaultReportSettings.json()).deliveryDay, 'monday');

  const staffReportSettings = await smokeFetch(baseUrl + '/api/business/reports/settings', {
    method: 'PATCH',
    headers: sessionHeaders(staffToken, true),
    body: JSON.stringify({ deliveryDay: 'friday' }),
  });
  assert.equal(staffReportSettings.status, 403, 'Staff must not change report delivery preferences.');

  const updateReportSettings = await smokeFetch(baseUrl + '/api/business/reports/settings', {
    method: 'PATCH',
    headers: sessionHeaders(ownerToken, true),
    body: JSON.stringify({ deliveryDay: 'friday', deliveryHour: '10:30', channel: 'email', emailRecipient: 'reports@example.test' }),
  });
  assert.equal(updateReportSettings.status, 200, 'Owner may save report preferences. Response: ' + await updateReportSettings.clone().text());
  const savedReportSettings = await updateReportSettings.json();
  assert.equal(savedReportSettings.deliveryDay, 'friday');
  assert.equal(savedReportSettings.deliveryHour, '10:30');

  const invalidReportSettings = await smokeFetch(baseUrl + '/api/business/reports/settings', {
    method: 'PATCH',
    headers: sessionHeaders(ownerToken, true),
    body: JSON.stringify({ channel: 'whatsapp', whatsappPhone: 'not-a-phone' }),
  });
  assert.equal(invalidReportSettings.status, 400, 'Invalid WhatsApp numbers must be rejected.');

  queryHasPass("UPDATE cartels SET nfc_enabled = 0 WHERE id = 'qa-smoke-cartel'; " +
    "SELECT CASE WHEN (SELECT nfc_enabled FROM cartels WHERE id = 'qa-smoke-cartel') = 0 THEN 'PASS' ELSE 'FAIL' END;");
  const disabledNfc = await smokeFetch(baseUrl + '/r/' + shortCode + '?via=nfc', { redirect: 'manual' });
  assert.equal(disabledNfc.status, 404, 'Disabled NFC channel must not redirect.');

  queryHasPass("UPDATE cartels SET target_url = 'https://example.invalid/review' WHERE id = 'qa-smoke-cartel'; " +
    "SELECT CASE WHEN (SELECT target_url FROM cartels WHERE id = 'qa-smoke-cartel') = 'https://example.invalid/review' THEN 'PASS' ELSE 'FAIL' END;");
  const unsafeDestination = await smokeFetch(baseUrl + '/r/' + shortCode + '?via=qr', { redirect: 'manual' });
  assert.equal(unsafeDestination.status, 404, 'A non-Google destination must never redirect.');

  const manufacturerReplacement = await smokeFetch(baseUrl + '/api/business/stands/qa-mfg-cartel/replace', {
    method: 'POST',
    headers: sessionHeaders(manufacturerToken, true),
    body: JSON.stringify({ name: 'QA cartel replacement', locationDescription: 'Local test', reason: 'design_update' }),
  });
  assert.equal(manufacturerReplacement.status, 201, 'Manufacturer may replace a physical poster.');
  const replacementPayload = await manufacturerReplacement.json();
  assert.equal(replacementPayload.old.status, 'replaced');
  assert.equal(replacementPayload.new.status, 'active');
  assert.equal(replacementPayload.new.shortCode, 'qaMFG01', 'Replacement must keep the original public short URL.');
  const replacementRedirect = await smokeFetch(baseUrl + '/r/qaMFG01?via=qr', { redirect: 'manual' });
  assert.equal(replacementRedirect.status, 302, 'The original QR URL must keep redirecting after replacement.');
  assert.equal(replacementRedirect.headers.get('location'), targetUrl);

  const deletionResponse = await smokeFetch(baseUrl + '/api/privacy/deletion-request', {
    method: 'POST',
    headers: sessionHeaders(deletionToken, true),
    body: JSON.stringify({}),
  });
  assert.equal(deletionResponse.status, 200, 'Authenticated users may request and complete account deletion.');
  const deletionResult = await deletionResponse.json();
  assert.equal(deletionResult.accountAnonymized, true);
  assert.equal(deletionResult.sessionsRevoked, true);
  assert.equal(deletionResult.googleConnectionsRemoved, 1);
  assert.match(deletionResponse.headers.get('set-cookie') || '', /Max-Age=0/, 'Deletion must clear the browser session cookie.');
  queryHasPass("SELECT CASE WHEN " +
    "(SELECT COUNT(*) FROM users WHERE id = 'qa-delete-user' AND name = 'Usuario eliminado' AND status = 'suspended' AND password_hash IS NULL) = 1 " +
    "AND (SELECT COUNT(*) FROM sessions WHERE user_id = 'qa-delete-user') = 0 " +
    "AND (SELECT COUNT(*) FROM magic_link_tokens WHERE user_id = 'qa-delete-user') = 0 " +
    "AND (SELECT COUNT(*) FROM memberships WHERE user_id = 'qa-delete-user') = 0 " +
    "AND (SELECT COUNT(*) FROM google_business_connections WHERE connected_by_user_id = 'qa-delete-user') = 0 " +
    "AND (SELECT COUNT(*) FROM google_review_metrics WHERE tenant_id = 'qa-delete-tenant') = 0 " +
    "AND (SELECT COUNT(*) FROM google_oauth_states WHERE user_id = 'qa-delete-user') = 0 " +
    "AND (SELECT status FROM tenants WHERE id = 'qa-delete-tenant') = 'paused' " +
    "AND (SELECT COUNT(*) FROM privacy_deletion_audit) = 1 THEN 'PASS' ELSE 'FAIL' END;");

  const unauthenticatedDeletion = await smokeFetch(baseUrl + '/api/privacy/deletion-request', {
    method: 'POST', headers: { Origin: baseUrl, 'Content-Type': 'application/json' }, body: JSON.stringify({}),
  });
  assert.equal(unauthenticatedDeletion.status, 401, 'Deletion must require an authenticated user.');
  const platformDeletion = await smokeFetch(baseUrl + '/api/privacy/deletion-request', {
    method: 'POST', headers: sessionHeaders(adminToken, true), body: JSON.stringify({}),
  });
  assert.equal(platformDeletion.status, 409, 'Platform admin deletion must require manual review.');

  const expiredSessionResponse = await smokeFetch(baseUrl + '/api/me', { headers: sessionHeaders(expiredToken) });
  assert.equal(expiredSessionResponse.status, 401, 'An expired session must not authenticate.');

  const logoutResponse = await smokeFetch(baseUrl + '/api/auth/logout', {
    method: 'POST',
    headers: sessionHeaders(ownerToken, true),
  });
  assert.equal(logoutResponse.status, 204, 'Logout must revoke the current session.');
  assert.match(logoutResponse.headers.get('set-cookie') || '', /Max-Age=0/, 'Logout must clear the browser session cookie.');
  assert.match(logoutResponse.headers.get('set-cookie') || '', /HttpOnly/);
  assert.match(logoutResponse.headers.get('set-cookie') || '', /SameSite=Lax/);
  queryHasPass("SELECT CASE WHEN NOT EXISTS (SELECT 1 FROM sessions WHERE id_hash = '" + hash(ownerToken) + "') THEN 'PASS' ELSE 'FAIL' END;");
  const loggedOutIdentity = await smokeFetch(baseUrl + '/api/me', { headers: sessionHeaders(ownerToken) });
  assert.equal(loggedOutIdentity.status, 401, 'A logged-out session must no longer authenticate.');

  console.log('Worker smoke tests passed: security headers/CSP, public legal routes, consent persistence, privacy deletion, auth, CSRF, tenant isolation, owner/staff/platform-admin permissions, reports, metrics, stable poster replacement URLs and QR/NFC redirects.');
} finally {
  try {
    if (worker.pid) process.kill(-worker.pid, 'SIGTERM');
    else worker.kill('SIGTERM');
  } catch {
    worker.kill('SIGTERM');
  }
  await delay(300);
  rmSync(persistDir, { recursive: true, force: true });
}
