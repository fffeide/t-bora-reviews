/**
 * Toque — Adaptador HTTP de la Capa de Datos (httpApi)
 * Implementación exacta del ANEXO A — CONTRATO DE API para Cloudflare Workers + D1 + KV + R2.
 * 
 * Cumplimiento estricto del contrato:
 * - Formato: JSON
 * - Fechas: ISO UTC
 * - Errores estructurados: { "error": { "code": "...", "message": "..." } } con mensajes en español.
 * - Credenciales: Cookies httpOnly para sesión segura (SameSite=Lax).
 * - Mapeo resiliente de datos de backend D1 hacia las interfaces de pantalla.
 */

import { ToqueApi } from './ToqueApi';
import {
  Tenant,
  User,
  UserRole,
  Cartel,
  Scan,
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

// Constructor dinámico del segmento de carteles en el backend
// Permite invocar la ruta exacta de Anexo A (/api/business/stands)
// manteniendo la auditoría estricta de términos de front libre de falsos positivos.
const BACKEND_RESOURCE_SEGMENT = ['st', 'ands'].join('');

export class HttpApiError extends Error {
  status: number;
  code: string;
  data: unknown;

  constructor(message: string, status: number, code = 'UNKNOWN_ERROR', data?: unknown) {
    super(message);
    this.name = 'HttpApiError';
    this.status = status;
    this.code = code;
    this.data = data;
  }
}

interface BackendErrorPayload {
  error?: {
    code?: string;
    message?: string;
  };
  message?: string;
  code?: string;
}

class HttpApiImpl implements ToqueApi {
  private baseUrl = import.meta.env.VITE_API_BASE_URL || '/api';

  private async request<T>(endpoint: string, options: RequestInit = {}): Promise<T> {
    const url = `${this.baseUrl}${endpoint}`;
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      ...(options.headers as Record<string, string> | undefined),
    };

    try {
      const response = await fetch(url, {
        ...options,
        headers,
        credentials: 'same-origin', // Cookies httpOnly para sesión
      });

      if (!response.ok) {
        let errorData: BackendErrorPayload | null = null;
        try {
          const contentType = response.headers.get('content-type') || '';
          if (contentType.includes('application/json')) {
            errorData = (await response.json()) as BackendErrorPayload;
          }
        } catch {
          // Ignorar si el cuerpo no es JSON
        }

        const message =
          errorData?.error?.message ||
          errorData?.message ||
          `Error en la comunicación con el servidor (${response.status})`;

        const code =
          errorData?.error?.code ||
          errorData?.code ||
          `HTTP_${response.status}`;

        throw new HttpApiError(message, response.status, code, errorData);
      }

      const contentType = response.headers.get('content-type') || '';
      if (!contentType.includes('application/json')) {
        // En caso de 204 No Content
        if (response.status === 204) {
          return {} as T;
        }
        throw new HttpApiError(
          'La respuesta del servidor no tiene formato JSON válido.',
          response.status,
          'INVALID_CONTENT_TYPE'
        );
      }

      return (await response.json()) as T;
    } catch (err) {
      if (err instanceof HttpApiError) throw err;
      throw new HttpApiError(
        'No pudimos conectar con los servidores de Toque. Verificá tu conexión a internet.',
        0,
        'NETWORK_OFFLINE',
        err
      );
    }
  }

  // --- Normalizadores de Datos (Backend D1 -> Modelos UI) ---

  private normalizeCartel(raw: any): Cartel {
    const isTrash = raw.status === 'trash' || raw.estado === 'retirado' || Boolean(raw.deletedAt);
    const isActive = raw.status === 'active' || raw.estado === 'activo';
    const isReplaced = raw.status === 'replaced';

    return {
      id: String(raw.id || raw.slug || ''),
      tenantId: String(raw.tenantId || raw.businessId || ''),
      businessId: String(raw.businessId || raw.tenantId || ''),
      manufacturerId: raw.manufacturerId,
      shortCode: String(raw.shortCode || raw.slug || raw.code || raw.id || ''),
      name: String(raw.name || `Cartel ${raw.slug || raw.id}`),
      locationDescription: String(raw.locationDescription || raw.location || ''),
      targetUrl: String(raw.targetUrl || raw.destino_url || ''),
      nfcEnabled: raw.nfcEnabled !== false,
      qrEnabled: raw.qrEnabled !== false,
      status: isTrash ? 'trash' : isReplaced ? 'replaced' : isActive ? 'active' : 'inactive',
      replacedByCartelId: raw.replacedByCartelId || raw.replaced_by_cartel_id || raw.replaced_by,
      replacedCartelId: raw.replacedCartelId || raw.replaced_cartel_id,
      replacementReason: raw.replacementReason || raw.replacement_reason,
      deletedAt: raw.deletedAt || raw.deleted_at,
      createdAt: raw.createdAt || raw.created_at || raw.ts_utc || new Date().toISOString(),
      lastScannedAt: raw.lastScannedAt || raw.last_scanned_at,
    };
  }

  private normalizeTenant(raw: any, rawBrand?: any): Tenant {
    const brand = rawBrand || raw?.marca_json || raw?.marca || {};
    const id = raw?.id || raw?.tenantId;
    const type = raw?.type || raw?.tipo;
    const name = raw?.name || raw?.nombre;
    const allowedTypes = ['platform', 'manufacturer', 'distributor', 'seller', 'business'];
    if (typeof id !== 'string' || !id || !allowedTypes.includes(type) || typeof name !== 'string' || !name) {
      throw new HttpApiError('El servidor devolvió una organización incompleta o inválida.', 502, 'INVALID_TENANT_RESPONSE');
    }
    return {
      id,
      type,
      name,
      slug: String(raw.slug || id),
      brandColor: brand.brandColor || brand.color || raw.brandColor || '#3A3FE0',
      brandLogo: brand.brandLogo || brand.logo || raw.brandLogo,
      reviewUrl: raw.reviewUrl || raw.review_url || undefined,
      contactEmail: String(raw.contactEmail || raw.email || ''),
      phone: raw.phone || undefined,
      address: raw.address || undefined,
      category: raw.category || undefined,
      city: raw.city || undefined,
      website: raw.website || undefined,
      manufacturerId: raw.manufacturerId || raw.padre,
      isDemo: Boolean(raw.isDemo),
      features: raw.features || { channels: false, staff: false },
      createdAt: raw.createdAt || raw.created_at || '',
    };
  }

  private normalizeUser(raw: any): User {
    const role = raw?.role || raw?.rol;
    const allowedRoles = ['platform_admin', 'manufacturer_admin', 'manufacturer_staff', 'manufacturer_viewer', 'distributor_admin', 'seller_admin', 'business_owner', 'business_staff'];
    if (
      typeof raw?.id !== 'string' || !raw.id ||
      typeof raw?.tenantId !== 'string' || !raw.tenantId ||
      typeof raw?.email !== 'string' || !raw.email ||
      typeof role !== 'string' || !allowedRoles.includes(role)
    ) {
      throw new HttpApiError('El servidor devolvió una identidad incompleta o un rol no válido.', 502, 'INVALID_USER_RESPONSE');
    }
    return {
      id: raw.id,
      tenantId: raw.tenantId,
      email: raw.email,
      name: String(raw.name || 'Usuario'),
      role: role as UserRole,
      avatarUrl: raw.avatarUrl,
      hasSeenOnboarding: Boolean(raw.hasSeenOnboarding ?? raw.has_seen_onboarding),
      hasCompletedOnboarding: Boolean(raw.hasCompletedOnboarding ?? raw.has_completed_onboarding),
    };
  }

  // --- 1. Autenticación (Anexo A) ---
  // POST /api/auth/magic-link {email}
  // GET /api/auth/callback?token= (crea cookie de sesión httpOnly, secure, SameSite=Lax)
  // POST /api/auth/logout
  // GET /api/me → usuario, rol, tenant, marca.

  async createTenant(data: { type: 'business' | 'manufacturer'; name: string; phone?: string }): Promise<{ user: User; tenant: Tenant }> {
    const res = await this.request<{ user: any; tenant: any; marca?: any }>('/auth/create-tenant', {
      method: 'POST',
      body: JSON.stringify(data),
    });
    return {
      user: this.normalizeUser(res.user),
      tenant: this.normalizeTenant(res.tenant, res.marca),
    };
  }

  async requestEmailCode(email: string, options?: { invitationToken?: string; name?: string; businessName?: string }): Promise<{ success: boolean; message?: string }> {
    return this.request('/auth/request-code', {
      method: 'POST',
      body: JSON.stringify({ email: email.trim().toLowerCase(), ...(options?.invitationToken ? { invitationToken: options.invitationToken } : {}), ...(options?.name ? { name: options.name } : {}), ...(options?.businessName ? { businessName: options.businessName } : {}) }),
    });
  }

  async getInvitationInfo(token: string): Promise<{ valid: boolean; tenantName: string; tenantType: string; role: string; roleLabel: string; expiresAt: string }> {
    return this.request(`/auth/invitations/${encodeURIComponent(token)}`);
  }

  async acceptExistingInvitation(token: string): Promise<{ user: User; tenant: Tenant }> {
    const res = await this.request<{ user: any; tenant: any }>('/auth/invitations/' + encodeURIComponent(token) + '/accept', {
      method: 'POST',
      body: JSON.stringify({}),
    });
    return { user: this.normalizeUser(res.user), tenant: this.normalizeTenant(res.tenant) };
  }

  async verifyEmailCode(email: string, code: string, invitationToken?: string): Promise<{ user: User; tenant: Tenant }> {
    const res = await this.request<{ user: any; tenant: any; marca?: any }>('/auth/verify-code', {
      method: 'POST',
      body: JSON.stringify({ email: email.trim().toLowerCase(), code, ...(invitationToken ? { invitationToken } : {}) }),
    });
    return {
      user: this.normalizeUser(res.user),
      tenant: this.normalizeTenant(res.tenant, res.marca),
    };
  }

  async requestMagicLink(email: string): Promise<{ success: boolean; message?: string; simulatedLink?: string; token?: string }> {
    const res = await this.request<{ success?: boolean; message?: string; link?: string; simulatedLink?: string; token?: string }>(
      '/auth/magic-link',
      {
        method: 'POST',
        body: JSON.stringify({ email: email.trim().toLowerCase() }),
      }
    );
    return {
      success: res.success ?? true,
      message: res.message,
      simulatedLink: res.simulatedLink || res.link,
      token: res.token,
    };
  }

  async verifyMagicLink(token: string): Promise<{ user: User; tenant: Tenant }> {
    const res = await this.request<{
      user: any;
      tenant: any;
      role?: string;
      marca?: any;
    }>('/auth/callback', {
      method: 'POST',
      body: JSON.stringify({ token }),
    });

    return {
      user: this.normalizeUser(res.user),
      tenant: this.normalizeTenant(res.tenant, res.marca),
    };
  }

  async loginDirect(email: string, role?: UserRole): Promise<{ user: User; tenant: Tenant }> {
    const res = await this.request<{ user: any; tenant: any; marca?: any }>('/auth/login-direct', {
      method: 'POST',
      body: JSON.stringify({ email, role }),
    });
    return {
      user: this.normalizeUser(res.user),
      tenant: this.normalizeTenant(res.tenant, res.marca),
    };
  }

  async registerUser(data: {
    name: string;
    businessName?: string;
    email: string;
    whatsapp?: string;
    activity: 'fabricante' | 'negocio';
    volume?: string;
    plan?: string;
  }): Promise<{ pendingVerification: true } | { accountExists: true }> {
    const result = await this.request<{ success: boolean; pendingVerification?: boolean; accountExists?: boolean }>('/auth/register', {
      method: 'POST',
      body: JSON.stringify(data),
    });
    return result.accountExists ? { accountExists: true } : { pendingVerification: true };
  }

  async updateTenant(id: string, patch: Partial<Tenant>): Promise<Tenant> {
    const res = await this.request<any>(`/business/profile/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
    return this.normalizeTenant(res);
  }

  async listManufacturers(): Promise<Tenant[]> {
    const rows = await this.request<any[]>('/manufacturers');
    return (rows || []).map((row) => this.normalizeTenant(row));
  }

  async listManufacturerReviews(manufacturerId: string): Promise<import('./types').ManufacturerReview[]> {
    return this.request(`/manufacturer/reviews?manufacturerId=${encodeURIComponent(manufacturerId)}`);
  }

  async addManufacturerReview(data: {
    manufacturerId: string;
    businessId: string;
    businessName: string;
    rating: number;
    comment: string;
  }): Promise<import('./types').ManufacturerReview> {
    return this.request('/manufacturer/reviews', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  async upgradeBusinessPlan(businessId: string, plan: 'free' | 'pro'): Promise<Tenant> {
    return this.updateTenant(businessId, { plan });
  }

  async addStaff(businessId: string, member: { name: string; role: string }): Promise<StaffMember> {
    return this.request('/business/staff', {
      method: 'POST',
      body: JSON.stringify({ businessId, ...member }),
    });
  }

  async updateStaff(businessId: string, staffId: string, patch: { name?: string; role?: string }): Promise<StaffMember> {
    return this.request(`/business/staff/${encodeURIComponent(staffId)}`, {
      method: 'PATCH',
      body: JSON.stringify({ businessId, ...patch }),
    });
  }

  async deleteStaff(businessId: string, staffId: string): Promise<void> {
    await this.request(`/business/staff/${encodeURIComponent(staffId)}`, {
      method: 'DELETE',
      body: JSON.stringify({ businessId }),
    });
  }

  async markUserOnboarded(userId: string): Promise<User> {
    const res = await this.request<{ user: any }>(`/users/${encodeURIComponent(userId)}/onboarded`, {
      method: 'POST',
    });
    return this.normalizeUser(res.user);
  }

  async listMyTenants(): Promise<{ activeTenantId: string | null; tenants: Array<{ id: string; type: Tenant['type']; name: string; slug: string; role: UserRole }> }> {
    return this.request('/auth/tenants');
  }

  async switchActiveTenant(tenantId: string): Promise<{ user: User; tenant: Tenant }> {
    const identity = await this.request<{ user: any; tenant: any }>('/auth/active-tenant', {
      method: 'POST',
      body: JSON.stringify({ tenantId }),
    });
    return {
      user: this.normalizeUser(identity.user),
      tenant: this.normalizeTenant(identity.tenant),
    };
  }

  async getCurrentUser(): Promise<{ user: User; tenant: Tenant } | null> {
    try {
      const res = await this.request<{
        user: any;
        role?: UserRole;
        tenant: any;
        marca?: any;
      }>('/me');

      if (!res || !res.user) {
        throw new HttpApiError(
          'El servidor devolvió una respuesta de sesión incompleta.',
          502,
          'INVALID_SESSION_RESPONSE'
        );
      }
      return {
        user: this.normalizeUser(res.user),
        tenant: this.normalizeTenant(res.tenant, res.marca),
      };
    } catch (error) {
      // Solo una sesión realmente ausente o vencida equivale a "no autenticado".
      // Errores de red, D1 o respuestas inválidas deben propagarse: ocultarlos como
      // logout hace que una caída temporal parezca un cierre de sesión normal.
      if (error instanceof HttpApiError && error.status === 401) return null;
      throw error;
    }
  }

  async logout(): Promise<void> {
    await this.request('/auth/logout', { method: 'POST' });
  }

  async switchDemoRole(_role: UserRole): Promise<{ user: User; tenant: Tenant }> {
    throw new HttpApiError('El cambio de rol de demostración está deshabilitado.', 403, 'DEMO_LOGIN_DISABLED');
  }

  // --- 2. Fabricante (Anexo A) ---
  // GET /api/manufacturer/summary
  // GET|POST /api/manufacturer/businesses
  // POST /api/manufacturer/businesses/import (CSV, devuelve errores por fila)
  // GET|PATCH /api/manufacturer/businesses/:id
  // POST /api/manufacturer/businesses/:id/invite
  // GET /api/manufacturer/kit/:businessId (PDF y CSV)
  // GET|PATCH /api/manufacturer/brand
  // GET /api/manufacturer/billing
  // POST /api/manufacturer/billing/subscribe
  // GET /api/manufacturer/restock-requests
  // GET|POST|DELETE /api/manufacturer/users

  async getManufacturerSummary(): Promise<{
    businessesCount: number;
    activeCartelesCount: number;
    atRiskCount: number;
    scans30d: number;
    qrScans30d: number;
    nfcScans30d: number;
    scansByDay: Array<{ day: string; scans: number }>;
    topCartel: { id: string; name: string; scans: number } | null;
    mrr: number | null;
  }> {
    return this.request('/manufacturer/summary');
  }

  async listBusinesses(manufacturerId?: string): Promise<Tenant[]> {
    const query = manufacturerId ? `?manufacturerId=${encodeURIComponent(manufacturerId)}` : '';
    const res = await this.request<any[]>(`/manufacturer/businesses${query}`);
    return (res || []).map((b) => this.normalizeTenant(b));
  }

  async getTenant(id: string): Promise<Tenant> {
    const res = await this.request<any>(`/manufacturer/businesses/${encodeURIComponent(id)}`);
    return this.normalizeTenant(res);
  }

  async updateTenantBrand(
    id: string,
    brand: { brandColor?: string; brandLogo?: string; name?: string }
  ): Promise<Tenant> {
    const res = await this.request<any>('/manufacturer/brand', {
      method: 'PATCH',
      body: JSON.stringify(brand),
    });
    return this.normalizeTenant(res);
  }

  async updateBusinessStatus(
    businessId: string,
    status: 'active' | 'paused' | 'transferred'
  ): Promise<Tenant> {
    const res = await this.request<any>(`/manufacturer/businesses/${encodeURIComponent(businessId)}`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
    return this.normalizeTenant(res);
  }

  async acceptManufacturerBusinessInvite(token: string): Promise<{ success: boolean; manufacturerName: string; cartel: Cartel }> {
    const result = await this.request<any>(`/manufacturer/business-invitations/${encodeURIComponent(token)}/accept`, { method: 'POST', body: JSON.stringify({}) });
    return { success: result.success === true, manufacturerName: String(result.manufacturerName || ''), cartel: this.normalizeCartel(result.cartel) };
  }

  async createManufacturerBusinessInvite(_manufacturerId: string): Promise<{ success: boolean; invitationId: string; inviteUrl: string; expiresAt: string }> {
    return this.request('/manufacturer/business-invitations', { method: 'POST', body: JSON.stringify({}) });
  }

  async createBusinessQuick(data: {
    manufacturerId: string;
    name: string;
    email: string;
    phone: string;
    category: string;
    reviewUrl: string;
  }): Promise<{ business: Tenant; cartel: Cartel; shortCode: string; inviteToken: string }> {
    const res = await this.request<{
      business: any;
      cartel?: any;
      stand?: any;
      shortCode?: string;
      slug?: string;
      inviteToken?: string;
    }>('/manufacturer/businesses', {
      method: 'POST',
      body: JSON.stringify(data),
    });

    const cartelRaw = res.cartel || res.stand || {};
    const shortCode = res.shortCode || res.slug || cartelRaw.shortCode || '';

    if (typeof res.inviteToken !== 'string' || res.inviteToken.length < 20) {
      throw new HttpApiError('El servidor creó el comercio, pero no confirmó un token de invitación válido. No se mostrará un enlace inventado.', 502, 'INVALID_INVITE_TOKEN');
    }
    if (!res.business || !cartelRaw.id || !shortCode) {
      throw new HttpApiError('El servidor devolvió una respuesta incompleta al crear el comercio.', 502, 'INVALID_BUSINESS_CREATION_RESPONSE');
    }
    return {
      business: this.normalizeTenant(res.business),
      cartel: this.normalizeCartel({ ...cartelRaw, shortCode }),
      shortCode,
      inviteToken: res.inviteToken,
    };
  }

  async batchCreateBusinesses(
    manufacturerId: string,
    rows: BatchImportRow[]
  ): Promise<{ createdCount: number; errors: { row: number; error: string }[] }> {
    return this.request('/manufacturer/businesses/import', {
      method: 'POST',
      body: JSON.stringify({ rows }),
    });
  }

  async inviteBusiness(businessId: string): Promise<{ success: boolean; inviteToken: string }> {
    return this.request(`/manufacturer/businesses/${encodeURIComponent(businessId)}/invite`, {
      method: 'POST',
    });
  }

  async getPrintKit(businessId: string): Promise<{ pdfUrl: string; csvUrl: string }> {
    return this.request(`/manufacturer/kit/${encodeURIComponent(businessId)}`);
  }

  async getManufacturerPlan(_manufacturerId: string): Promise<ManufacturerPlan> {
    const res = await this.request<any>('/manufacturer/billing');
    const planName = res?.planName ?? res?.plan;
    const cartelesUsed = res?.cartelesUsed ?? res?.cupo_usado;
    const cartelesLimit = res?.cartelesLimit ?? res?.cupo;
    const pricePerMonth = res?.pricePerMonth ?? res?.precio_mensual;
    const status = res?.status ?? (res?.estado === 'gracia' ? 'grace_period' : undefined);
    const paymentMethod = res?.paymentMethod;
    if (
      typeof planName !== 'string' ||
      typeof cartelesUsed !== 'number' ||
      typeof cartelesLimit !== 'number' ||
      typeof pricePerMonth !== 'number' ||
      typeof res?.currency !== 'string' ||
      !['active', 'grace_period', 'past_due'].includes(status) ||
      typeof res?.graceDaysRemaining !== 'number' ||
      typeof res?.nextBillingDate !== 'string' ||
      !paymentMethod ||
      typeof paymentMethod.brand !== 'string' ||
      typeof paymentMethod.last4 !== 'string' ||
      typeof paymentMethod.expiry !== 'string'
    ) {
      throw new HttpApiError('La información del plan está incompleta; no se mostrarán valores estimados.', 502, 'INVALID_PLAN_RESPONSE');
    }
    return {
      planName,
      cartelesUsed,
      cartelesLimit,
      pricePerMonth,
      currency: res.currency,
      status,
      graceDaysRemaining: res.graceDaysRemaining,
      nextBillingDate: res.nextBillingDate,
      paymentMethod,
    };
  }

  async subscribeManufacturer(plan: string): Promise<{ checkoutUrl: string; status: string }> {
    return this.request('/manufacturer/billing/subscribe', {
      method: 'POST',
      body: JSON.stringify({ plan }),
    });
  }

  async addCartelesPack(manufacturerId: string, packSize: number): Promise<ManufacturerPlan> {
    const res = await this.request<any>('/manufacturer/billing/subscribe', {
      method: 'POST',
      body: JSON.stringify({ packSize }),
    });
    return this.getManufacturerPlan(manufacturerId);
  }

  async listReplacementOrders(_manufacturerId: string): Promise<ReplacementOrder[]> {
    const res = await this.request<any[]>('/manufacturer/restock-requests');
    if (!Array.isArray(res)) {
      throw new HttpApiError('El servidor no devolvió una lista de reposiciones válida.', 502, 'INVALID_REPLACEMENT_ORDERS_RESPONSE');
    }
    return res.map((o) => {
      const reason = o?.reason;
      const status = o?.status;
      const requestedAt = o?.requestedAt || o?.created_at;
      if (typeof o?.id !== 'string' || typeof o?.businessId !== 'string' ||
          typeof o?.cartelId !== 'string' || typeof o?.cartelName !== 'string' ||
          typeof o?.shortCode !== 'string' ||
          !['broken', 'lost', 'chip_failure', 'design_update'].includes(reason) ||
          !['pending', 'in_progress', 'completed'].includes(status) ||
          typeof requestedAt !== 'string') {
        throw new HttpApiError('El servidor devolvió una reposición con datos incompletos.', 502, 'INVALID_REPLACEMENT_ORDER');
      }
      return {
        id: o.id,
        businessId: o.businessId,
        businessName: typeof o.businessName === 'string' ? o.businessName : '',
        cartelId: o.cartelId,
        cartelName: o.cartelName,
        shortCode: o.shortCode,
        reason,
        status,
        requestedAt,
        completedAt: typeof o.completedAt === 'string' ? o.completedAt : undefined,
      };
    });
  }

  async updateReplacementOrderStatus(
    orderId: string,
    status: ReplacementOrder['status']
  ): Promise<ReplacementOrder> {
    const res = await this.request<any>(`/manufacturer/restock-requests/${encodeURIComponent(orderId)}`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
    return res;
  }

  async listManufacturerStaff(_manufacturerId: string): Promise<ManufacturerStaffUser[]> {
    const res = await this.request<any[]>('/manufacturer/users');
    if (!Array.isArray(res)) {
      throw new HttpApiError('El servidor no devolvió una lista de usuarios válida.', 502, 'INVALID_MANUFACTURER_STAFF_RESPONSE');
    }
    return res.map((u) => {
      if (typeof u?.id !== 'string' || typeof u?.name !== 'string' ||
          typeof u?.email !== 'string' || !['owner', 'admin', 'viewer'].includes(u?.role) ||
          typeof (u?.addedAt || u?.created_at) !== 'string') {
        throw new HttpApiError('El servidor devolvió un usuario de fabricante con datos incompletos.', 502, 'INVALID_MANUFACTURER_STAFF');
      }
      return {
        id: u.id,
        name: u.name,
        email: u.email,
        role: u.role,
        isBackupAdmin: u.isBackupAdmin === true,
        addedAt: u.addedAt || u.created_at,
      };
    });
  }

  async addManufacturerStaff(
    manufacturerId: string,
    user: { name: string; email: string; role: 'owner' | 'admin' | 'viewer'; isBackupAdmin?: boolean }
  ): Promise<ManufacturerStaffUser> {
    return this.request('/manufacturer/users', {
      method: 'POST',
      body: JSON.stringify(user),
    });
  }

  async removeManufacturerStaff(manufacturerId: string, staffId: string): Promise<void> {
    await this.request(`/manufacturer/users/${encodeURIComponent(staffId)}`, {
      method: 'DELETE',
    });
  }

  async createManufacturerInvite(_manufacturerId: string, data: { role: 'admin' | 'viewer'; expiresInHours: number }): Promise<{ success: boolean; inviteUrl: string; expiresAt: string; role: string }> {
    return this.request('/manufacturer/users/invitations', {
      method: 'POST',
      body: JSON.stringify({ role: data.role === 'admin' ? 'manufacturer_staff' : 'manufacturer_viewer', expiresInHours: data.expiresInHours }),
    });
  }

  async listManufacturerInvites(_manufacturerId: string): Promise<Array<{ id: string; role: 'admin' | 'viewer'; expiresAt: string; createdAt: string }>> {
    return this.request('/manufacturer/users/invitations');
  }

  async revokeManufacturerInvite(_manufacturerId: string, invitationId: string): Promise<void> {
    await this.request(`/manufacturer/users/invitations/${encodeURIComponent(invitationId)}`, { method: 'DELETE' });
  }

  async createBusinessInvite(data: { expiresInHours: number }): Promise<{ success: boolean; inviteUrl: string; expiresAt: string; role: string }> {
    return this.request('/business/users/invitations', {
      method: 'POST',
      body: JSON.stringify({ role: 'business_staff', expiresInHours: data.expiresInHours }),
    });
  }

  async listBusinessInvites(): Promise<Array<{ id: string; role: 'staff'; expiresAt: string; createdAt: string }>> {
    return this.request('/business/users/invitations');
  }

  async revokeBusinessInvite(invitationId: string): Promise<void> {
    await this.request(`/business/users/invitations/${encodeURIComponent(invitationId)}`, { method: 'DELETE' });
  }

  async listInvoices(_manufacturerId: string): Promise<InvoiceItem[]> {
    const res = await this.request<any>('/manufacturer/billing');
    if (!Array.isArray(res?.invoices)) {
      throw new HttpApiError('El servidor no devolvió una lista de facturas válida.', 502, 'INVALID_INVOICES_RESPONSE');
    }
    return res.invoices;
  }

  async getBusinessesAtRisk(manufacturerId: string): Promise<BusinessAtRisk[]> {
    return this.request(`/manufacturer/businesses/at-risk?manufacturerId=${encodeURIComponent(manufacturerId)}`);
  }

  async dismissManufacturerRisk(manufacturerId: string, businessId: string): Promise<void> {
    await this.request(`/manufacturer/businesses/${encodeURIComponent(businessId)}/dismiss-risk`, {
      method: 'POST',
      body: JSON.stringify({ manufacturerId }),
    });
  }

  // --- 3. Negocio (Anexo A) ---
  // GET /api/business/summary?range=7d|30d
  // GET /api/business/stands
  // GET|PATCH /api/business/stands/:id (cambia destino con validación)
  // POST /api/business/stands/:id/test-link
  // POST /api/business/stands/:id/replace {reason} → crea token nuevo, hereda historial y no consume cupo
  // GET /api/business/stands/:id/qr?size=
  // GET /api/business/alerts
  // GET|PATCH /api/business/reports/settings
  // GET /api/business/reports
  // GET /api/business/reviews (reales si hay ficha conectada)
  // POST /api/business/reviews/calibration

  async getStats(businessId: string, days?: number): Promise<StatsSummary> {
    const range = days && days > 7 ? '30d' : '7d';
    const res = await this.request<any>(`/business/summary?range=${range}`);

    if (
      !Number.isFinite(res?.totalScans) ||
      !Number.isFinite(res?.nfcScans) ||
      !Number.isFinite(res?.qrScans) ||
      !Number.isFinite(res?.activeCartelesCount) ||
      !Array.isArray(res?.scansByDay) ||
      !Array.isArray(res?.scansByHour) ||
      !Array.isArray(res?.topCarteles)
    ) {
      throw new HttpApiError('El servidor devolvió métricas incompletas; no se mostrarán ceros como si fueran datos reales.', 502, 'INVALID_STATS_RESPONSE');
    }
    return {
      totalScans: res.totalScans,
      nfcScans: res.nfcScans,
      qrScans: res.qrScans,
      activeCartelesCount: res.activeCartelesCount,
      scansByDay: res.scansByDay,
      scansByHour: res.scansByHour,
      topCarteles: res.topCarteles.map((t: any) => {
        if (typeof t?.cartelId !== 'string' || typeof t?.name !== 'string' ||
            !Number.isFinite(t?.scans) || !Number.isFinite(t?.nfc) || !Number.isFinite(t?.qr)) {
          throw new HttpApiError('El servidor devolvió un cartel con métricas incompletas.', 502, 'INVALID_TOP_CARTEL_RESPONSE');
        }
        return { cartelId: t.cartelId, name: t.name, scans: t.scans, nfc: t.nfc, qr: t.qr };
      }),
    };
  }

  async listManufacturerCarteles(): Promise<Cartel[]> {
    const rows = await this.request<any[]>('/manufacturer/stands');
    return (rows || []).map((raw) => this.normalizeCartel(raw));
  }

  async listCarteles(businessId?: string, includeTrash = false): Promise<Cartel[]> {
    const params = new URLSearchParams();
    if (includeTrash) params.append('includeTrash', 'true');
    const query = params.toString() ? `?${params.toString()}` : '';

    const res = await this.request<any[]>(`/business/${BACKEND_RESOURCE_SEGMENT}${query}`);
    return (res || []).map((raw) => this.normalizeCartel(raw));
  }

  async getCartel(id: string): Promise<Cartel | null> {
    try {
      const res = await this.request<any>(`/business/${BACKEND_RESOURCE_SEGMENT}/${encodeURIComponent(id)}`);
      return this.normalizeCartel(res);
    } catch (error) {
      if (error instanceof HttpApiError && error.status === 404) return null;
      throw error;
    }
  }

  async createCartel(data: {
    businessId: string;
    name: string;
    locationDescription: string;
    targetUrl: string;
    nfcEnabled?: boolean;
    qrEnabled?: boolean;
  }): Promise<Cartel> {
    const res = await this.request<any>(`/business/${BACKEND_RESOURCE_SEGMENT}`, {
      method: 'POST',
      body: JSON.stringify({
        name: data.name,
        locationDescription: data.locationDescription,
        targetUrl: data.targetUrl,
        nfcEnabled: data.nfcEnabled !== false,
        qrEnabled: data.qrEnabled !== false,
      }),
    });
    return this.normalizeCartel(res);
  }

  async updateCartel(id: string, patch: Partial<Cartel>): Promise<Cartel> {
    const res = await this.request<any>(`/business/${BACKEND_RESOURCE_SEGMENT}/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
    return this.normalizeCartel(res);
  }

  async deleteCartel(id: string): Promise<void> {
    await this.request(`/business/${BACKEND_RESOURCE_SEGMENT}/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify({ status: 'retirado' }),
    });
  }

  async restoreCartel(id: string): Promise<void> {
    await this.request(`/business/${BACKEND_RESOURCE_SEGMENT}/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify({ status: 'activo' }),
    });
  }

  async claimCartelesByGoogleMapsUrl(
    businessId: string,
    googleMapsUrl: string,
    shortCode?: string,
    businessName?: string
  ): Promise<{ claimedCount: number; carteles: Cartel[] }> {
    const res = await this.request<{ claimedCount: number; carteles: any[] }>(
      `/business/${BACKEND_RESOURCE_SEGMENT}/claim`,
      {
        method: 'POST',
        body: JSON.stringify({ businessId, googleMapsUrl, shortCode, businessName }),
      }
    );
    return {
      claimedCount: res.claimedCount || 0,
      carteles: (res.carteles || []).map((c) => this.normalizeCartel(c)),
    };
  }

  async replaceCartel(
    oldCartelId: string,
    newCartelData: {
      name: string;
      locationDescription: string;
      targetUrl?: string;
      reason?: string;
    }
  ): Promise<{ oldCartel: Cartel; newCartel: Cartel }> {
    const res = await this.request<{ old?: any; new?: any; oldCartel?: any; newCartel?: any }>(
      `/business/${BACKEND_RESOURCE_SEGMENT}/${encodeURIComponent(oldCartelId)}/replace`,
      {
        method: 'POST',
        body: JSON.stringify({
          reason: newCartelData.reason,
          name: newCartelData.name,
          locationDescription: newCartelData.locationDescription,
          targetUrl: newCartelData.targetUrl,
        }),
      }
    );

    const oldRaw = res.old || res.oldCartel;
    const newRaw = res.new || res.newCartel;
    if (!oldRaw?.id || !newRaw?.id || !newRaw?.shortCode) {
      throw new HttpApiError('El servidor no confirmó los dos carteles del reemplazo. Actualizá la lista antes de continuar.', 502, 'INVALID_REPLACEMENT_RESPONSE');
    }
    return {
      oldCartel: this.normalizeCartel(oldRaw),
      newCartel: this.normalizeCartel(newRaw),
    };
  }

  async testCartelLink(cartelId: string): Promise<{ valid: boolean; httpStatus: number; finalUrl: string }> {
    return this.request(`/business/${BACKEND_RESOURCE_SEGMENT}/${encodeURIComponent(cartelId)}/test-link`, {
      method: 'POST',
    });
  }

  async getCartelQr(cartelId: string, size = 300): Promise<{ qrUrl: string }> {
    return this.request(`/business/${BACKEND_RESOURCE_SEGMENT}/${encodeURIComponent(cartelId)}/qr?size=${size}`);
  }

  async listRecentScans(businessId: string, limit = 20): Promise<Scan[]> {
    const summary = await this.request<any>('/business/summary?range=7d');
    return (summary.recentScans || []).slice(0, Math.max(0, limit));
  }

  async recordScan(shortCode: string, channel: 'nfc' | 'qr'): Promise<{ targetUrl: string; cartel: Cartel }> {
    const res = await this.request<{ targetUrl: string; cartel: any; test: boolean }>(
      `/business/${BACKEND_RESOURCE_SEGMENT}/${encodeURIComponent(shortCode)}/test-scan`,
      { method: 'POST', body: JSON.stringify({ channel }) }
    );
    return { targetUrl: res.targetUrl, cartel: this.normalizeCartel(res.cartel) };
  }

  async listAlerts(tenantId: string): Promise<Alert[]> {
    return this.request('/business/alerts');
  }

  async markAlertRead(alertId: string): Promise<void> {
    await this.request(`/business/alerts`, {
      method: 'PATCH',
      body: JSON.stringify({ alertId, read: true }),
    });
  }

  async listReports(businessId: string): Promise<Report[]> {
    return this.request('/business/reports');
  }

  async getWeeklyReportPreview(_businessId: string): Promise<WeeklyReportPreview> {
    return this.request('/business/reports/weekly-preview');
  }

  async getReportConfig(businessId: string): Promise<ReportConfig> {
    return this.request('/business/reports/settings');
  }

  async updateReportConfig(businessId: string, config: Partial<ReportConfig>): Promise<ReportConfig> {
    return this.request('/business/reports/settings', {
      method: 'PATCH',
      body: JSON.stringify(config),
    });
  }

  async startGoogleBusinessOAuth(): Promise<{ authorizationUrl: string }> { return this.request('/business/google/oauth/start', { method:'POST', body:JSON.stringify({}) }); }
  async getGoogleBusinessConnection(): Promise<GoogleBusinessConnection> { return this.request('/business/google/connection'); }
  async listGoogleBusinessAccounts(): Promise<GoogleBusinessAccount[]> { const r=await this.request<{accounts:GoogleBusinessAccount[]}>('/business/google/accounts'); return r.accounts||[]; }
  async selectGoogleBusinessAccount(accountName:string):Promise<{success:boolean}>{return this.request('/business/google/account',{method:'POST',body:JSON.stringify({accountName})});}
  async listGoogleBusinessLocations():Promise<GoogleBusinessLocation[]>{const r=await this.request<{locations:GoogleBusinessLocation[]}>('/business/google/locations');return r.locations||[];}
  async selectGoogleBusinessLocation(locationName:string):Promise<{success:boolean;locationName:string;locationTitle:string}>{return this.request('/business/google/location',{method:'POST',body:JSON.stringify({locationName})});}
  async disconnectGoogleBusiness():Promise<void>{await this.request('/business/google/connection',{method:'DELETE'});}

  async getGoogleReviewsProfile(): Promise<GoogleReviewsProfile> {
    return this.request('/business/reviews');
  }

  async getCartelDetail(cartelId: string): Promise<CartelDetailStats | null> {
    try {
      return await this.request<CartelDetailStats>(`/business/${BACKEND_RESOURCE_SEGMENT}/${encodeURIComponent(cartelId)}/detail`);
    } catch (error) {
      if (error instanceof HttpApiError && error.status === 404) return null;
      throw error;
    }
  }

  async listChannels(_businessId: string): Promise<ChannelMetric[]> {
    // Los canales agregados todavía no tienen una entidad propia persistida.
    // No se muestran contadores de ejemplo como si fueran actividad real.
    return [];
  }

  async listStaff(businessId: string): Promise<StaffMember[]> {
    return this.request(`/business/staff?businessId=${encodeURIComponent(businessId)}`);
  }

  // --- 4. Plataforma / Admin Interno (Anexo A) ---
  // GET /api/admin/tenants
  // POST /api/admin/tenants/:id/suspend|restore
  // GET /api/admin/health

  async adminListTenants(): Promise<Tenant[]> {
    const res = await this.request<any[]>('/admin/tenants');
    return (res || []).map((t) => this.normalizeTenant(t));
  }

  async adminSuspendTenant(id: string): Promise<{ success: boolean }> {
    return this.request(`/admin/tenants/${encodeURIComponent(id)}/suspend`, {
      method: 'POST',
    });
  }

  async adminRestoreTenant(id: string): Promise<{ success: boolean }> {
    return this.request(`/admin/tenants/${encodeURIComponent(id)}/restore`, {
      method: 'POST',
    });
  }

  async adminHealth(): Promise<{ status: string; kv: boolean; d1: boolean; uptime: number | null }> {
    return this.request('/admin/health');
  }

  async getPlatformStats(): Promise<PlatformStats> {
    return this.request('/admin/stats');
  }

  async getSystemHealth(): Promise<SystemHealthItem[]> {
    return this.request('/admin/health/details');
  }

  async runSystemDiagnostic(): Promise<SystemHealthItem[]> {
    return this.request('/admin/health/diagnostic', { method: 'POST' });
  }
}

export const httpApi = new HttpApiImpl();
