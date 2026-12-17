import { useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  TouchSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';

/** Sıralanan listede id'lerin yeni sırası (taşınan öğe hedefin yerine geçer). */
export function moveId(ids: string[], from: string, to: string): string[] {
  const a = ids.indexOf(from);
  const b = ids.indexOf(to);
  if (a < 0 || b < 0 || a === b) return ids;
  return arrayMove(ids, a, b);
}

/**
 * 11 Sürükle-bırak liste. Her öğe solundaki ⠿ tutamaktan tutulup sürüklenir; telefonda tutamağa
 * kısa basılı tutunca kalkar (sayfa kaydırması bozulmaz), klavyede tutamağa odaklanıp
 * boşluk + ↑/↓ ile taşınır. Bırakınca `onReorder` yeni sırayı alır; ekran hemen yeni
 * sırayı gösterir (sunucu yanıtı beklenmez).
 */
export function SortableList<T>({
  items,
  getId,
  onReorder,
  render,
  className = '',
  disabled = false,
  controlled = false,
}: {
  items: T[];
  getId: (item: T) => string;
  onReorder: (ids: string[]) => void;
  render: (item: T, handle: ReactNode) => ReactNode;
  className?: string;
  disabled?: boolean;
  /** Ebeveyn sırayı kendisi hemen uygular (ör. sıra numarasıyla anahtarlanan form kalemleri). */
  controlled?: boolean;
}) {
  const ids = useMemo(() => items.map(getId), [items, getId]);
  const key = ids.join(',');
  const [order, setOrder] = useState(ids);
  // Sunucudan yeni liste gelince (ekleme/çıkarma/yeniden sıralama) ona uy.
  useEffect(() => setOrder(key ? key.split(',') : []), [key]);

  const byId = useMemo(() => new Map(items.map((it) => [getId(it), it])), [items, getId]);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 180, tolerance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const onDragEnd = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return;
    const next = moveId(controlled ? ids : order, String(active.id), String(over.id));
    if (!controlled) setOrder(next);
    onReorder(next);
  };

  const current = controlled ? ids : order;
  const shown = current.map((id) => byId.get(id)).filter((x): x is T => x !== undefined);
  return (
    <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
      <SortableContext items={current} strategy={verticalListSortingStrategy} disabled={disabled}>
        <div className={className}>
          {shown.map((it) => (
            <SortableRow key={getId(it)} id={getId(it)} disabled={disabled}>
              {(handle) => render(it, handle)}
            </SortableRow>
          ))}
        </div>
      </SortableContext>
    </DndContext>
  );
}

function SortableRow({
  id,
  disabled,
  children,
}: {
  id: string;
  disabled: boolean;
  children: (handle: ReactNode) => ReactNode;
}) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({
    id,
    disabled,
  });
  const handle = disabled ? null : (
    <button
      type="button"
      ref={setActivatorNodeRef}
      {...attributes}
      {...listeners}
      aria-label="Sırayı değiştirmek için sürükleyin"
      title="Sürükleyerek sırala"
      className="st-drag-handle -ml-1 flex h-8 w-6 shrink-0 cursor-grab items-center justify-center rounded text-lg leading-none text-slate-400 hover:bg-slate-100 hover:text-slate-600 active:cursor-grabbing dark:hover:bg-slate-700"
    >
      ⠿
    </button>
  );
  return (
    <div
      ref={setNodeRef}
      className={isDragging ? 'st-dragging' : undefined}
      style={{ transform: CSS.Transform.toString(transform), transition }}
    >
      {children(handle)}
    </div>
  );
}
