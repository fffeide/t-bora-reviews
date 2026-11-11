import React, { useCallback, useEffect, useState } from 'react';
import { api } from '../../api';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { useToast } from '../../components/ui/Toast';

type PendingInvite = { id: string; role: 'staff'; expiresAt: string; createdAt: string };

export const BusinessTeamInvitations: React.FC = () => {
  const { success, error: toastError } = useToast();
  const [invites, setInvites] = useState<PendingInvite[]>([]);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [expiresInHours, setExpiresInHours] = useState(24);
  const [newInviteUrl, setNewInviteUrl] = useState('');

  const loadInvites = useCallback(async () => {
    if (!api.listBusinessInvites) {
      setLoading(false);
      return;
    }
    try {
      setInvites(await api.listBusinessInvites());
    } catch (err) {
      toastError('No pudimos cargar las invitaciones', err instanceof Error ? err.message : 'Intentá nuevamente.');
    } finally {
      setLoading(false);
    }
  }, [toastError]);

  useEffect(() => { void loadInvites(); }, [loadInvites]);

  const createInvite = async () => {
    if (!api.createBusinessInvite) {
      toastError('Función no disponible', 'Actualizá la aplicación para crear invitaciones.');
      return;
    }
    setCreating(true);
    try {
      const result = await api.createBusinessInvite({ expiresInHours });
      setNewInviteUrl(result.inviteUrl);
      success('Invitación creada', 'Copiá el enlace y compartilo con la persona que querés sumar.');
      await loadInvites();
    } catch (err) {
      toastError('No pudimos crear la invitación', err instanceof Error ? err.message : 'Intentá nuevamente.');
    } finally {
      setCreating(false);
    }
  };

  const copyInvite = async () => {
    if (!newInviteUrl) return;
    try {
      await navigator.clipboard.writeText(newInviteUrl);
      success('Enlace copiado', 'Ya podés compartirlo.');
    } catch {
      toastError('No pudimos copiar el enlace', 'Seleccioná y copiá el enlace manualmente.');
    }
  };

  const revokeInvite = async (id: string) => {
    if (!api.revokeBusinessInvite) return;
    try {
      await api.revokeBusinessInvite(id);
      setInvites(current => current.filter(invite => invite.id !== id));
      success('Invitación revocada', 'El enlace ya no se puede utilizar.');
    } catch (err) {
      toastError('No pudimos revocar la invitación', err instanceof Error ? err.message : 'Intentá nuevamente.');
    }
  };

  return (
    <Card className="p-6 border-cyan-300/20 bg-white/5 backdrop-blur-md space-y-4">
      <div>
        <h2 className="text-lg font-bold text-white">Equipo del comercio</h2>
        <p className="text-sm text-white/65 mt-1">Invitá colaboradores para que puedan trabajar con los carteles y la actividad del comercio. El titular conserva el control de la cuenta.</p>
      </div>
      <div className="flex flex-col sm:flex-row gap-3 sm:items-end">
        <label className="text-xs text-white/70 flex-1">
          El enlace vence
          <select value={expiresInHours} onChange={event => setExpiresInHours(Number(event.target.value))} className="mt-2 w-full rounded-xl border border-white/15 bg-slate-900 px-3 py-2.5 text-white">
            <option value={1}>En 1 hora</option>
            <option value={24}>En 24 horas</option>
            <option value={72}>En 3 días</option>
            <option value={168}>En 7 días</option>
          </select>
        </label>
        <Button onClick={createInvite} disabled={creating}>{creating ? 'Creando…' : 'Crear invitación'}</Button>
      </div>
      {newInviteUrl && (
        <div className="rounded-xl border border-cyan-300/20 bg-cyan-300/10 p-3 space-y-2">
          <p className="text-xs font-semibold text-cyan-100">Enlace de invitación</p>
          <p className="break-all text-xs text-white/80">{newInviteUrl}</p>
          <Button onClick={copyInvite}>Copiar enlace</Button>
        </div>
      )}
      <div className="border-t border-white/10 pt-4 space-y-3">
        <h3 className="text-sm font-semibold text-white">Invitaciones pendientes</h3>
        {loading ? <p className="text-xs text-white/55">Cargando…</p> :
          invites.length === 0 ? <p className="text-xs text-white/55">No hay invitaciones pendientes.</p> :
          invites.map(invite => (
            <div key={invite.id} className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-xl bg-black/15 p-3">
              <div>
                <p className="text-sm text-white">Colaborador</p>
                <p className="text-xs text-white/55">Vence: {new Date(invite.expiresAt).toLocaleString('es-AR')}</p>
              </div>
              <button type="button" onClick={() => void revokeInvite(invite.id)} className="text-xs font-semibold text-rose-300 hover:text-rose-200">Revocar</button>
            </div>
          ))}
      </div>
    </Card>
  );
};
