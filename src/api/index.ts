/**
 * Toque — Capa de Datos Unificada
 * Exporta el cliente activo con persistencia real en Google Cloud Firestore.
 */

import { ToqueApi } from './ToqueApi';
import { firestoreApi } from './firestoreApi';
import { mockApi } from './mockApi';
import { httpApi } from './httpApi';

export * from './types';
export * from './ToqueApi';

const apiMode = import.meta.env.VITE_API_MODE;

// Producción siempre usa el backend autenticado. Mock solo se habilita explícitamente para desarrollo.
export const api: ToqueApi = apiMode === 'mock' ? mockApi : httpApi;

export { firestoreApi, mockApi, httpApi };
