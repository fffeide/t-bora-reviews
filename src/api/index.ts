/**
 * Tábora Reviews — Capa de datos.
 * El adaptador mock existe únicamente para desarrollo local.
 * En producción nunca puede activar autenticación, registros ni cobros simulados,
 * aunque VITE_API_MODE=mock haya quedado configurado en el entorno de build.
 */

import { ToqueApi } from './ToqueApi';
import { mockApi } from './mockApi';
import { httpApi } from './httpApi';

export * from './types';
export * from './ToqueApi';

const apiMode = import.meta.env.VITE_API_MODE;
const useMockApi = import.meta.env.DEV && apiMode === 'mock';

if (import.meta.env.PROD && apiMode === 'mock') {
  console.error('[Tábora Reviews] VITE_API_MODE=mock fue ignorado en producción. Se fuerza el backend autenticado.');
}

export const api: ToqueApi = useMockApi ? mockApi : httpApi;

export { mockApi, httpApi };
