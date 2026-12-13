import React, { useEffect, useState } from 'react';
import { ArrowRight, Check, X } from 'lucide-react';

export type StartTodoItem = { id: string; label: string; hint?: string; to: string; done: boolean };

type Saved = { closed: boolean; done: string[] };

/**
 * "Para empezar": la misma lista corta del panel de Tábora.
 * Reemplaza la ventana que pedía todos los datos al entrar: cada paso lleva a su sección,
 * se tacha solo cuando está hecho y la lista se puede cerrar.
 */
export const StartTodo: React.FC<{ storeKey: string; todos: StartTodoItem[]; onNavigate: (to: string) => void; onClose?: () => void }> = ({ storeKey, todos, onNavigate, onClose }) => {
  const read = (): Saved => {
    try { return { closed: false, done: [], ...JSON.parse(window.localStorage.getItem(storeKey) || '{}') }; } catch { return { closed: false, done: [] }; }
  };
  const [saved, setSaved] = useState<Saved>(read);
  useEffect(() => { setSaved(read()); }, [storeKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const write = (next: Saved) => { setSaved(next); try { window.localStorage.setItem(storeKey, JSON.stringify(next)); } catch { /* sin almacenamiento */ } };
  // Lo que ya se hizo una vez queda hecho (por ejemplo, el primer toque aunque esta semana no haya).
  const fresh = todos.filter(t => t.done && !saved.done.includes(t.id)).map(t => t.id);
  useEffect(() => { if (fresh.length) write({ ...saved, done: [...saved.done, ...fresh] }); }); // eslint-disable-line react-hooks/exhaustive-deps
  const isDone = (t: StartTodoItem) => t.done || saved.done.includes(t.id);
  const doneCount = todos.filter(isDone).length;
  if (saved.closed || !todos.length || doneCount === todos.length) return null;
  return (
    <section className="cd start-todo" aria-labelledby="start-todo-title">
      <div className="hd">
        <h2 id="start-todo-title">Para empezar</h2>
        <span className="flex items-center gap-2">
          <span className="bd vi">{doneCount} de {todos.length}</span>
          <button type="button" className="btn s" onClick={() => { write({ ...saved, closed: true }); onClose?.(); }} aria-label="Cerrar esta lista"><X size={14} /></button>
        </span>
      </div>
      <progress className="start-todo-bar" max={todos.length} value={doneCount} aria-label={`${doneCount} de ${todos.length} pasos hechos`} />
      {todos.map(t => {
        const done = isDone(t);
        return (
          <button key={t.id} type="button" className="row" onClick={() => onNavigate(t.to)} disabled={done}>
            <span className={`av ${done ? 'is-done' : ''}`}>{done ? <Check size={16} /> : <ArrowRight size={16} />}</span>
            <span className="t"><b className={done ? 'is-done' : ''}>{t.label}</b>{t.hint && !done && <small>{t.hint}</small>}</span>
          </button>
        );
      })}
    </section>
  );
};
