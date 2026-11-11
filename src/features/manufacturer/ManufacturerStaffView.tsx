/**
 * Toque — Equipo del Taller Fabricante (ManufacturerStaffView)
 * Características:
 * - Usuarios y roles: Dueño, Administrador, Lector
 * - Recomendación clara: "2º administrador de respaldo recomendado"
 * - Alta y baja de colaboradores
 */

import React, { useCallback, useEffect, useState } from 'react';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Dialog } from '../../components/ui/Dialog';
import { ManufacturerStaffUser } from '../../api/types';
import { api } from '../../api';
import { useToast } from '../../components/ui/Toast';
import {
  Users,
  Shield,
  ShieldCheck,
  UserPlus,
  Trash2,
  Copy,
  AlertTriangle,
  Clock,
  XCircle,
} from 'lucide-react';

interface ManufacturerStaffViewProps {
  staff: ManufacturerStaffUser[];
  manufacturerId: string;
  onStaffUpdated?: () => void;
}

export const ManufacturerStaffView: React.FC<ManufacturerStaffViewProps> = ({
  staff,
  manufacturerId,
  onStaffUpdated,
}) => {
  const { success, error: toastError } = useToast();

  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [role, setRole] = useState<'admin' | 'viewer'>('admin');
  const [expiresInHours, setExpiresInHours] = useState(24);
  const [inviteUrl, setInviteUrl] = useState('');
  const [inviteExpiresAt, setInviteExpiresAt] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [pendingInvites, setPendingInvites] = useState<Array<{ id: string; role: 'admin' | 'viewer'; expiresAt: string; createdAt: string }>>([]);
  const [loadingInvites, setLoadingInvites] = useState(false);

  const refreshInvites = useCallback(async () => {
    if (!api.listManufacturerInvites) return;
    setLoadingInvites(true);
    try {
      setPendingInvites(await api.listManufacturerInvites(manufacturerId));
    } catch {
      toastError('No pudimos cargar las invitaciones', 'Actualizá la pantalla e intentá nuevamente.');
    } finally {
      setLoadingInvites(false);
    }
  }, [manufacturerId, toastError]);

  useEffect(() => {
    void refreshInvites();
  }, [refreshInvites]);

  const hasBackupAdmin = staff.some((s) => s.isBackupAdmin || (s.role === 'admin' && staff.length > 1));

  const handleAddMember = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    try {
      if (!api.createManufacturerInvite) throw new Error('La generación de invitaciones no está disponible.');
      const result = await api.createManufacturerInvite(manufacturerId, { role, expiresInHours });
      setInviteUrl(result.inviteUrl);
      setInviteExpiresAt(result.expiresAt);
      await refreshInvites();
      success('Enlace creado', 'Compartilo con la persona que querés sumar al taller.');
    } catch (err) {
      toastError('No se pudo crear el enlace', err instanceof Error ? err.message : 'Error');
    } finally {
      setIsSubmitting(false);
    }
  };

  const copyInvite = async () => {
    if (!inviteUrl) return;
    try {
      await navigator.clipboard.writeText(inviteUrl);
      success('Enlace copiado', 'Ya podés compartirlo por WhatsApp o correo.');
    } catch {
      toastError('No se pudo copiar', 'Seleccioná y copiá el enlace manualmente.');
    }
  };

  const handleRevokeInvite = async (invitationId: string) => {
    try {
      if (!api.revokeManufacturerInvite) throw new Error('La revocación de invitaciones no está disponible.');
      await api.revokeManufacturerInvite(manufacturerId, invitationId);
      setPendingInvites((items) => items.filter((item) => item.id !== invitationId));
      success('Invitación revocada', 'Ese enlace ya no permite ingresar al taller.');
    } catch (err) {
      toastError('No se pudo revocar', err instanceof Error ? err.message : 'Intentá nuevamente.');
    }
  };

  const handleRemoveMember = async (staffId: string, memberName: string) => {
    try {
      await api.removeManufacturerStaff(manufacturerId, staffId);
      success('Acceso revocado', `Se eliminó a ${memberName} del equipo.`);
      if (onStaffUpdated) onStaffUpdated();
    } catch (err) {
      toastError('Error al eliminar', err instanceof Error ? err.message : 'Error');
    }
  };

  const roleLabels: Record<string, string> = {
    owner: 'Dueño / Titular',
    admin: 'Administrador de Taller',
    viewer: 'Lector / Operario',
  };

  return (
    <div className="space-y-6">
      {/* Encabezado */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-title-2 font-bold text-[var(--text-main)]">
            Equipo y Accesos del Taller
          </h2>
          <p className="text-small text-[var(--text-muted)] mt-0.5">
            Gestioná los usuarios con permisos para dar de alta clientes y generar carteles.
          </p>
        </div>

        <Button
          variant="primary"
          onClick={() => setIsAddModalOpen(true)}
          icon={<UserPlus className="w-4 h-4" />}
        >
          Agregar usuario
        </Button>
      </div>

      {/* AVISO DE 2º ADMINISTRADOR DE RESPALDO RECOMENDADO */}
      <div
        className={`p-4 rounded-2xl border flex items-start gap-3 ${
          hasBackupAdmin
            ? 'bg-[var(--menta)]/10 border-[var(--menta)]/30 text-[var(--text-main)]'
            : 'bg-[var(--ambar)]/10 border-[var(--ambar)]/30 text-[var(--text-main)]'
        }`}
      >
        {hasBackupAdmin ? (
          <ShieldCheck className="w-5 h-5 text-[var(--menta)] shrink-0 mt-0.5" />
        ) : (
          <AlertTriangle className="w-5 h-5 text-[var(--ambar)] shrink-0 mt-0.5" />
        )}
        <div className="text-small leading-relaxed">
          <strong className="font-semibold block">
            {hasBackupAdmin
              ? 'Equipo seguro: 2º administrador de respaldo configurado'
              : 'Recomendación importante de Toque: 2º administrador de respaldo'}
          </strong>
          <span className="text-micro text-[var(--text-muted)] mt-0.5 block">
            {hasBackupAdmin
              ? 'Tu cuenta tiene cobertura operativa para que el taller nunca quede bloqueado si un titular no está disponible.'
              : 'Te sugerimos designar a un socio o encargado de confianza como 2º administrador para garantizar la continuidad ante vacaciones o imprevistos.'}
          </span>
        </div>
      </div>

      {/* Lista de Miembros */}
      <div className="space-y-3">
        {staff.map((member) => (
          <Card key={member.id} className="p-5 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3.5 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-[var(--brand)]/10 text-[var(--brand)] font-display font-bold text-small flex items-center justify-center shrink-0">
                {member.name.charAt(0).toUpperCase()}
              </div>

              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-display text-body font-semibold text-[var(--text-main)] truncate">
                    {member.name}
                  </span>
                  {member.isBackupAdmin && (
                    <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-[var(--brand)]/15 text-[var(--brand)]">
                      Admin de respaldo
                    </span>
                  )}
                </div>
                <p className="text-micro text-[var(--text-muted)] font-mono truncate">
                  {member.email}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-3 shrink-0">
              <span className="text-micro font-medium text-[var(--text-muted)] hidden sm:inline">
                {roleLabels[member.role] || member.role}
              </span>

              {member.role !== 'owner' && (
                <button
                  type="button"
                  onClick={() => handleRemoveMember(member.id, member.name)}
                  className="p-1.5 text-[var(--text-muted)] hover:text-[var(--coral)] rounded-lg transition cursor-pointer"
                  title="Eliminar usuario"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              )}
            </div>
          </Card>
        ))}
      </div>

      <section className="space-y-3" aria-label="Invitaciones pendientes">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h3 className="font-semibold text-[var(--text-main)]">Invitaciones pendientes</h3>
            <p className="text-micro text-[var(--text-muted)]">Podés revocar un enlace antes de que sea utilizado.</p>
          </div>
          <button type="button" onClick={() => void refreshInvites()} className="text-xs text-[var(--brand)] hover:underline" disabled={loadingInvites}>
            {loadingInvites ? 'Actualizando…' : 'Actualizar'}
          </button>
        </div>
        {pendingInvites.length === 0 ? (
          <Card className="p-4 text-small text-[var(--text-muted)]">{loadingInvites ? 'Cargando invitaciones…' : 'No hay invitaciones pendientes.'}</Card>
        ) : pendingInvites.map((invite) => (
          <Card key={invite.id} className="p-4 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-small font-semibold text-[var(--text-main)]">
                <Clock className="w-4 h-4 text-[var(--brand)]" />
                {invite.role === 'admin' ? 'Administrador' : 'Lector'}
              </div>
              <p className="text-micro text-[var(--text-muted)] mt-1">Vence: {new Date(invite.expiresAt).toLocaleString('es-AR')}</p>
            </div>
            <button type="button" onClick={() => void handleRevokeInvite(invite.id)} className="inline-flex items-center gap-1.5 text-xs text-[var(--coral)] hover:underline shrink-0">
              <XCircle className="w-4 h-4" /> Revocar
            </button>
          </Card>
        ))}
      </section>

      {/* MODAL AGREGAR USUARIO */}
      <Dialog
        isOpen={isAddModalOpen}
        onClose={() => setIsAddModalOpen(false)}
        title="Invitar Colaborador al Taller"
        description="Elegí qué puede hacer y cuánto tiempo tiene para aceptar. El enlace se cierra automáticamente cuando se usa."
        size="md"
      >
        <form onSubmit={handleAddMember} className="space-y-4 pt-2">
          <div>
            <label className="block text-small font-medium text-[var(--text-main)] mb-1.5">Rol de acceso</label>
            <div className="space-y-2">
              {[
                { id: 'admin', title: 'Administrador', desc: 'Puede gestionar comercios y carteles del taller.' },
                { id: 'viewer', title: 'Lector', desc: 'Puede consultar la información, sin modificarla.' },
              ].map((r) => (
                <label key={r.id} className={`flex items-start gap-3 p-3 rounded-xl border text-small transition cursor-pointer ${
                  role === r.id ? 'border-[var(--brand)] bg-[var(--brand)]/5 font-medium' : 'border-[var(--border-subtle)] hover:bg-black/5 dark:hover:bg-white/5'
                }`}>
                  <input type="radio" name="user_role" checked={role === r.id} onChange={() => setRole(r.id as 'admin' | 'viewer')} className="mt-0.5 text-[var(--brand)]"/>
                  <div><span className="text-[var(--text-main)] font-semibold">{r.title}</span><p className="text-micro text-[var(--text-muted)]">{r.desc}</p></div>
                </label>
              ))}
            </div>
          </div>
          <div>
            <label className="block text-small font-medium text-[var(--text-main)] mb-1.5">El enlace vence en</label>
            <select value={expiresInHours} onChange={e=>setExpiresInHours(Number(e.target.value))} className="w-full rounded-xl border border-[var(--border-subtle)] bg-transparent px-3 py-3 text-small text-[var(--text-main)]">
              <option value={0.25}>15 minutos</option>
              <option value={1}>1 hora</option>
              <option value={24}>24 horas</option>
              <option value={72}>3 días</option>
              <option value={168}>7 días</option>
            </select>
          </div>
          {inviteUrl && <div className="rounded-xl border border-[var(--brand)]/30 bg-[var(--brand)]/5 p-3 space-y-2">
            <p className="text-small font-semibold text-[var(--text-main)]">Enlace listo para compartir</p>
            <p className="text-[11px] text-[var(--text-muted)]">Vence: {new Date(inviteExpiresAt).toLocaleString('es-AR')}</p>
            <div className="flex gap-2">
              <input readOnly value={inviteUrl} className="min-w-0 flex-1 rounded-lg border border-[var(--border-subtle)] bg-transparent px-2 py-2 text-[11px] text-[var(--text-main)]"/>
              <Button type="button" variant="secondary" onClick={copyInvite} icon={<Copy className="w-3.5 h-3.5"/>}>Copiar</Button>
            </div>
            <p className="text-[11px] text-[var(--text-muted)]">Cuando la persona complete el registro y verifique su correo, el enlace queda cerrado al instante.</p>
          </div>}
          <div className="pt-3 border-t border-[var(--border-subtle)] flex items-center justify-end gap-2.5">
            <Button type="button" variant="ghost" onClick={() => {setIsAddModalOpen(false);setInviteUrl('');}}>Cerrar</Button>
            <Button type="submit" variant="primary" isLoading={isSubmitting}>Generar enlace</Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
};
