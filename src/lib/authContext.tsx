/**
 * Toque — Proveedor de Autenticación y Tenant (AuthContext)
 * Manejo de sesión autenticada mediante códigos de correo.
 */

import React, { createContext, useContext, useState, useEffect, ReactNode, useCallback } from 'react';
import { User, Tenant } from '../api/types';
import { TenantMembershipOption } from '../api/ToqueApi';
import { api } from '../api';

interface AuthContextType {
  user: User | null;
  tenant: Tenant | null;
  tenantOptions: TenantMembershipOption[];
  switchTenant: (tenantId: string) => Promise<void>;
  isLoading: boolean;
  isAuthenticated: boolean;
  requestEmailCode: (email: string, options?: { invitationToken?: string; name?: string; businessName?: string }) => Promise<{ message?: string }>;
  verifyEmailCode: (email: string, code: string, invitationToken?: string) => Promise<void>;
  verifyMagicLink: (token: string) => Promise<void>;
  createTenant: (data: { type: 'business' | 'manufacturer'; name: string; phone?: string }) => Promise<void>;
  registerUser: (data: {
    name: string;
    businessName?: string;
    email: string;
    whatsapp?: string;
    activity: 'fabricante' | 'negocio';
    volume?: string;
    plan?: string;
  }) => Promise<{ user: User; tenant: Tenant } | { pendingVerification: true } | { accountExists: true }>;
  updateTenantState: (patch: Partial<Tenant>) => void;
  markUserOnboarded: (userId?: string) => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [tenant, setTenant] = useState<Tenant | null>(null);
  const [tenantOptions, setTenantOptions] = useState<TenantMembershipOption[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);

  const refreshTenantOptions = useCallback(async () => {
    if (!api.listMyTenants) {
      setTenantOptions([]);
      return;
    }
    const result = await api.listMyTenants();
    setTenantOptions(result.tenants || []);
  }, []);

  const initAuth = useCallback(async () => {
    try {
      setIsLoading(true);
      const current = await api.getCurrentUser();
      if (current) {
        setUser(current.user);
        setTenant(current.tenant);
        await refreshTenantOptions();
      } else {
        // Una respuesta 401 significa que no hay sesión: nunca conservar identidad previa.
        setUser(null);
        setTenant(null);
        setTenantOptions([]);
      }
    } catch {
      setUser(null);
      setTenant(null);
      setTenantOptions([]);
    } finally {
      setIsLoading(false);
    }
  }, [refreshTenantOptions]);

  useEffect(() => {
    initAuth();
  }, [initAuth]);

  const createTenant = async (data: { type: 'business' | 'manufacturer'; name: string; phone?: string }) => {
    setIsLoading(true);
    try {
      const result = await api.createTenant(data);
      setUser(result.user);
      setTenant(result.tenant);
      await refreshTenantOptions();
    } finally {
      setIsLoading(false);
    }
  };

  const requestEmailCode = async (email: string, options?: { invitationToken?: string; name?: string; businessName?: string }) => {
    const res = await api.requestEmailCode(email, options);
    return { message: res.message };
  };

  const verifyMagicLink = async (token: string) => {
    setIsLoading(true);
    try {
      const result = await api.verifyMagicLink(token);
      setUser(result.user);
      setTenant(result.tenant);
      await refreshTenantOptions();
    } finally {
      setIsLoading(false);
    }
  };

  const verifyEmailCode = async (email: string, code: string, invitationToken?: string) => {
    setIsLoading(true);
    try {
      const result = await api.verifyEmailCode(email, code, invitationToken);
      setUser(result.user);
      setTenant(result.tenant);
      await refreshTenantOptions();
    } finally {
      setIsLoading(false);
    }
  };

  const markUserOnboarded = async (userId?: string) => {
    const idToMark = userId || user?.id;
    if (!idToMark) return;
    const updatedUser = await api.markUserOnboarded(idToMark);
    setUser(updatedUser);
  };

  const logout = async () => {
    // Cerrar la sesión visual local incluso si el servidor no responde.
    // La cookie se revoca en el backend; si falla, la próxima carga vuelve a validar /me.
    setUser(null);
    setTenant(null);
    setTenantOptions([]);
    setIsLoading(true);
    try {
      await api.logout();
    } finally {
      setIsLoading(false);
    }
  };

  const registerUser = async (data: {
    name: string;
    businessName?: string;
    email: string;
    password?: string;
    whatsapp?: string;
    activity: 'fabricante' | 'negocio';
    volume?: string;
    plan?: string;
  }) => {
    setIsLoading(true);
    try {
      const res = await api.registerUser(data);
      if ('user' in res) {
        setUser(res.user);
        setTenant(res.tenant);
        await refreshTenantOptions();
      }
      return res;
    } finally {
      setIsLoading(false);
    }
  };

  const switchTenant = async (tenantId: string) => {
    if (!api.switchActiveTenant) throw new Error('El cambio de comercio no está disponible en este entorno.');
    setIsLoading(true);
    try {
      const result = await api.switchActiveTenant(tenantId);
      setUser(result.user);
      setTenant(result.tenant);
      await refreshTenantOptions();
    } finally {
      setIsLoading(false);
    }
  };

  const updateTenantState = (patch: Partial<Tenant>) => {
    if (tenant) {
      setTenant({ ...tenant, ...patch });
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        tenant,
        tenantOptions,
        switchTenant,
        isLoading,
        isAuthenticated: !!user,
        requestEmailCode,
        verifyEmailCode,
        verifyMagicLink,
        createTenant,
        registerUser,
        updateTenantState,
        markUserOnboarded,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth debe ser usado dentro de un AuthProvider');
  return context;
};
