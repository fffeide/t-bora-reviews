/**
 * Toque — Interfaz de la Capa de Datos (ToqueApi)
 * Contrato estricto para adaptadores mockApi y httpApi.
 * Cumple rigurosamente con el CONTRATO DE API (Anexo A).
 */

import {
  Tenant,
  User,
  UserRole,
  Cartel,
  Scan,
  ScanTelemetry,
  Alert,
  Report,
  StatsSummary,
  GoogleReviewsProfile,
  GoogleBusinessConnection,
  GoogleBusinessAccount,
  GoogleBusinessLocation,
  CartelDetailStats,
  ChannelMetric,
  StaffMember,
  WeeklyReportPreview,
  ReportConfig,
  ReplacementOrder,
  ManufacturerStaffUser,
  ManufacturerPlan,
  InvoiceItem,
  BusinessAtRisk,
  BatchImportRow,
  PlatformStats,
  SystemHealthItem,
} from './types';

export interface TenantMembershipOption {
  id: string;
  type: Tenant['type'];
  name: string;
  slug: string;
  role: UserRole;
}

export interface ToqueApi {
  // --- Autenticación (Directa, Credenciales & Sesión) ---
  requestEmailCode(email: string, options?: { invitationToken?: string; name?: string; businessName?: string }): Promise<{ success: boolean; message?: string }>;
  getInvitationInfo?(token: string): Promise<{ valid: boolean; tenantName: string; tenantType: string; role: string; roleLabel: string; expiresAt: string }>;
  acceptExistingInvitation?(token: string): Promise<{ user: User; tenant: Tenant }>; 
  verifyEmailCode(email: string, code: string, invitationToken?: string): Promise<{ user: User; tenant: Tenant }>;
  verifyMagicLink(token: string): Promise<{ user: User; tenant: Tenant }>;
  createTenant(data: { type: 'business' | 'manufacturer'; name: string; phone?: string }): Promise<{ user: User; tenant: Tenant }>;
  registerUser(data: {
    name: string;
    businessName?: string;
    email: string;
    whatsapp?: string;
    activity: 'fabricante' | 'negocio';
    volume?: string;
    plan?: string;
  }): Promise<{ user: User; tenant: Tenant } | { pendingVerification: true } | { accountExists: true }>;
  markUserOnboarded(userId: string): Promise<User>;
  getCurrentUser(): Promise<{ user: User; tenant: Tenant } | null>;
  listMyTenants?(): Promise<{ activeTenantId: string | null; tenants: TenantMembershipOption[] }>;
  switchActiveTenant?(tenantId: string): Promise<{ user: User; tenant: Tenant }>;
  logout(): Promise<void>;

  // --- Tenants y Marca Blanca ---
  getTenant(id: string): Promise<Tenant>;
  updateTenant(id: string, patch: Partial<Tenant>): Promise<Tenant>;
  updateTenantBrand(id: string, brand: { brandColor?: string; brandLogo?: string; name?: string }): Promise<Tenant>;
  listBusinesses(manufacturerId?: string): Promise<Tenant[]>;
  listManufacturers(): Promise<Tenant[]>;
  listManufacturerReviews(manufacturerId: string): Promise<import('./types').ManufacturerReview[]>;
  addManufacturerReview(data: {
    manufacturerId: string;
    businessId: string;
    businessName: string;
    rating: number;
    comment: string;
  }): Promise<import('./types').ManufacturerReview>;
  upgradeBusinessPlan?(businessId: string, plan: 'free' | 'pro'): Promise<Tenant>;
  updateManufacturerNetwork?(manufacturerId: string, profile: Partial<Tenant>): Promise<Tenant>;
  verifyManufacturer?(manufacturerId: string, verified: boolean, notes?: string): Promise<Tenant>;

  // --- Carteles (stands en backend) ---
  listCarteles(businessId?: string, includeTrash?: boolean): Promise<Cartel[]>;
  listManufacturerCarteles?(): Promise<Cartel[]>;
  getCartel(id: string): Promise<Cartel | null>;
  createCartel(data: {
    businessId: string;
    name: string;
    locationDescription: string;
    targetUrl: string;
    nfcEnabled?: boolean;
    qrEnabled?: boolean;
  }): Promise<Cartel>;
  createCartelFromLink?(data: {
    targetUrl: string;
    name?: string;
    quantity?: number;
    manufacturerId?: string;
  }): Promise<Cartel[]>;
  claimCartelesByGoogleMapsUrl(
    businessId: string,
    googleMapsUrl: string,
    shortCode?: string,
    businessName?: string
  ): Promise<{ claimedCount: number; carteles: Cartel[] }>;
  updateCartel(id: string, patch: Partial<Cartel>): Promise<Cartel>;
  deleteCartel(id: string): Promise<void>; // Papelera / Retirado
  restoreCartel(id: string): Promise<void>; // Deshacer borrado
  replaceCartel(oldCartelId: string, newCartelData: {
    name: string;
    locationDescription: string;
    targetUrl?: string;
    reason?: string;
  }): Promise<{ oldCartel: Cartel; newCartel: Cartel }>;
  testCartelLink?(cartelId: string): Promise<{ valid: boolean; httpStatus: number; finalUrl: string }>;
  getCartelQr?(cartelId: string, size?: number): Promise<{ qrUrl: string }>;

  // --- Analíticas y Escaneos ---
  getStats(businessId: string, days?: number): Promise<StatsSummary>;
  listRecentScans(businessId: string, limit?: number): Promise<Scan[]>;
  recordScan(shortCode: string, channelOrTelemetry?: 'nfc' | 'qr' | ScanTelemetry): Promise<{ targetUrl: string; cartel: Cartel }>;

  // --- Alertas del Sistema ---
  listAlerts(tenantId: string): Promise<Alert[]>;
  markAlertRead(alertId: string): Promise<void>;

  // --- Reportes y Configuración de Envíos ---
  listReports(businessId: string): Promise<Report[]>;
  getWeeklyReportPreview(businessId: string): Promise<WeeklyReportPreview>;
  getReportConfig(businessId: string): Promise<ReportConfig>;
  updateReportConfig(businessId: string, config: Partial<ReportConfig>): Promise<ReportConfig>;

  // --- Reseñas de Google y Calibración ---
  getGoogleReviewsProfile(businessId: string): Promise<GoogleReviewsProfile>;
  startGoogleBusinessOAuth?(): Promise<{ authorizationUrl: string }>;
  getGoogleBusinessConnection?(): Promise<GoogleBusinessConnection>;
  listGoogleBusinessAccounts?(): Promise<GoogleBusinessAccount[]>;
  selectGoogleBusinessAccount?(accountName: string): Promise<{ success: boolean }>;
  listGoogleBusinessLocations?(): Promise<GoogleBusinessLocation[]>;
  selectGoogleBusinessLocation?(locationName: string): Promise<{ success: boolean; locationName: string; locationTitle: string }>;
  disconnectGoogleBusiness?(): Promise<void>;

  // --- Detalle Extendido de Cartel ---
  getCartelDetail(cartelId: string): Promise<CartelDetailStats | null>;

  // --- Canales y Personal (Feature flags) ---
  listChannels(businessId: string): Promise<ChannelMetric[]>;
  listStaff(businessId: string): Promise<StaffMember[]>;
  addStaff?(businessId: string, member: { name: string; role: string }): Promise<StaffMember>;
  updateStaff?(businessId: string, staffId: string, patch: { name?: string; role?: string }): Promise<StaffMember>;
  deleteStaff?(businessId: string, staffId: string): Promise<void>;

  // --- Panel del Fabricante ---
  getManufacturerSummary?(): Promise<{
    businessesCount: number;
    activeCartelesCount: number;
    atRiskCount: number;
    scans30d: number;
    qrScans30d: number;
    nfcScans30d: number;
    scansByDay: Array<{ day: string; scans: number }>;
    topCartel: { id: string; name: string; scans: number } | null;
    mrr: number | null;
  }>;
  getBusinessesAtRisk(manufacturerId: string): Promise<BusinessAtRisk[]>;
  dismissManufacturerRisk?(manufacturerId: string, businessId: string): Promise<void>;
  createManufacturerBusinessInvite?(manufacturerId: string): Promise<{ success: boolean; invitationId: string; inviteUrl: string; expiresAt: string }>;
  acceptManufacturerBusinessInvite?(token: string): Promise<{ success: boolean; manufacturerName: string; cartel: Cartel }>; 
    createBusinessQuick(data: {
    manufacturerId: string;
    name: string;
    email: string;
    phone: string;
    category: string;
    reviewUrl: string;
  }): Promise<{ business: Tenant; cartel: Cartel; shortCode: string; inviteToken: string }>;
  batchCreateBusinesses(
    manufacturerId: string,
    rows: BatchImportRow[]
  ): Promise<{ createdCount: number; errors: { row: number; error: string }[] }>;
  updateBusinessStatus(businessId: string, status: 'active' | 'paused' | 'transferred'): Promise<Tenant>;
  inviteBusiness?(businessId: string): Promise<{ success: boolean; inviteToken: string }>;
  getPrintKit?(businessId: string): Promise<{ pdfUrl: string; csvUrl: string }>;
  listReplacementOrders(manufacturerId: string): Promise<ReplacementOrder[]>;
  updateReplacementOrderStatus(orderId: string, status: ReplacementOrder['status']): Promise<ReplacementOrder>;
  getManufacturerPlan(manufacturerId: string): Promise<ManufacturerPlan>;
  subscribeManufacturer?(plan: string): Promise<{ checkoutUrl: string; status: string }>;
  addCartelesPack(manufacturerId: string, packSize: number): Promise<ManufacturerPlan>;
  listManufacturerStaff(manufacturerId: string): Promise<ManufacturerStaffUser[]>;
  addManufacturerStaff(
    manufacturerId: string,
    user: { name: string; email: string; role: 'owner' | 'admin' | 'viewer'; isBackupAdmin?: boolean }
  ): Promise<ManufacturerStaffUser>;
  removeManufacturerStaff(manufacturerId: string, staffId: string): Promise<void>;
  createManufacturerInvite?(manufacturerId: string, data: { role: 'admin' | 'viewer'; expiresInHours: number }): Promise<{ success: boolean; inviteUrl: string; expiresAt: string; role: string }>;
  listManufacturerInvites?(_manufacturerId: string): Promise<Array<{ id: string; role: 'admin' | 'viewer'; expiresAt: string; createdAt: string }>>;
  revokeManufacturerInvite?(_manufacturerId: string, invitationId: string): Promise<void>;
  createBusinessInvite?(data: { expiresInHours: number }): Promise<{ success: boolean; inviteUrl: string; expiresAt: string; role: string }>;
  listBusinessInvites?(): Promise<Array<{ id: string; role: 'staff'; expiresAt: string; createdAt: string }>>;
  revokeBusinessInvite?(invitationId: string): Promise<void>;
  listInvoices(manufacturerId: string): Promise<InvoiceItem[]>;

  // --- Plataforma / Administración Interna & Estado del Sistema ---
  getPlatformStats(): Promise<PlatformStats>;
  getSystemHealth(): Promise<SystemHealthItem[]>;
  runSystemDiagnostic(): Promise<SystemHealthItem[]>;
  adminListTenants?(): Promise<Tenant[]>;
  adminSuspendTenant?(id: string): Promise<{ success: boolean }>;
  adminRestoreTenant?(id: string): Promise<{ success: boolean }>;
  adminHealth?(): Promise<{ status: string; kv: boolean; d1: boolean; uptime: number | null }>;
}
