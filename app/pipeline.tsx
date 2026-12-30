import {Avatar} from './profile';
import { t as trUI } from '@/lib/locale';
import { Count } from './effects';
import { useEffect, useRef, useState } from 'react';
import { GripVertical, Clock, Plus } from 'lucide-react';
import { money, day, stages, type Row } from '@/lib/model';
type PipelineProps = {
  deals: Row[];
  filter: string;
  busy: boolean;
  canMove: (r: Row) => boolean;
  create?: (stage: string) => void;
  onMove: (id: string, stage: string) => void;
  clientName: (id: string) => string;
  ownerName: (email: string) => string;
  setClient: (id: string) => void;
  openDetail: (r: Row) => void;
  grouped: (rows: Row[], value: (r: Row) => number, currency: (r: Row) => string) => string;
};
export function Pipeline({
  deals,
  filter,
  busy,
  canMove,
  create,
  onMove,
  clientName,
  ownerName,
  setClient,
  openDetail,
  grouped,
}: PipelineProps) {
  const today = day();
  const [dragging, setDragging] = useState<string | null>(null),
    [dropTarget, setDropTarget] = useState('');
  const board = useRef<HTMLDivElement>(null);
  const pointerX = useRef(0);
  useEffect(() => {
    if (!dragging) return;
    const timer = setInterval(() => {
      const el = board.current;
      if (!el || !pointerX.current) return;
      const rect = el.getBoundingClientRect();
      const x = pointerX.current;
      if (x < rect.left + 50 && x > rect.left - 10) el.scrollBy(-14, 0);
      else if (x > rect.right - 50 && x < rect.right + 10) el.scrollBy(14, 0);
    }, 24);
    return () => {
      clearInterval(timer);
      pointerX.current = 0;
    };
  }, [dragging]);
  function moveDeal(id: string, stage: string) {
    setDragging(null);
    setDropTarget('');
    onMove(id, stage);
  }
  const visibleStages = filter
    ? [filter, ...(dragging ? stages.filter((s) => s !== filter) : [])]
    : stages;
  return (
    <div
      className="kanban"
      ref={board}
      onDragOver={(e) => {
        pointerX.current = e.clientX;
      }}
    >
      {visibleStages.map((stage, i) => {
        const list = deals.filter((r) => r.data.stage === stage);
        return (
          <section
            className={'kanban-column ' + (dropTarget === stage ? 'drop-active' : '')}
            data-stage={stage}
            key={stage}
            onDragOver={(e) => {
              if (dragging) {
                e.preventDefault();
                setDropTarget(stage);
              }
            }}
            onDrop={(e) => {
              e.preventDefault();
              if (dragging) moveDeal(dragging, stage);
            }}
          >
            <div className="column-heading">
              <span className={'stage-dot stage-' + i} />
              <h2>{trUI(stage)}</h2>
              <span>
                <Count value={list.length} arabic />
              </span>
            </div>
            <div className="column-total">
              {grouped(
                list,
                (r) => r.data.value,
                (r) => r.data.currency,
              )}
            </div>
            {list.map((r) => (
              <article
                className={'deal-card ' + (dragging === r.id ? 'is-dragging' : '')}
                key={r.id}
                draggable={canMove(r) && !busy}
                onDragStart={(e) => {
                  e.dataTransfer.setData('text/plain', r.id);
                  e.dataTransfer.effectAllowed = 'move';
                  setDragging(r.id);
                }}
                onDragEnd={() => {
                  setDragging(null);
                  setDropTarget('');
                }}
              >
                {canMove(r) && (
                  <div className="deal-move" title={trUI("اسحب لنقل الفرصة أو اختار مرحلة")}>
                    <button
                      className="drag-handle"
                      aria-label={trUI('اسحب ') + r.data.title}
                      disabled={busy}
                      onPointerDown={(e) => {
                        e.preventDefault();
                        e.currentTarget.setPointerCapture(e.pointerId);
                        setDragging(r.id);
                      }}
                      onPointerMove={(e) => {
                        if (dragging === r.id) {
                          pointerX.current = e.clientX;
                          const el = document
                            .elementFromPoint(e.clientX, e.clientY)
                            ?.closest('[data-stage]');
                          setDropTarget(el?.getAttribute('data-stage') || '');
                        }
                      }}
                      onPointerCancel={() => {
                        setDragging(null);
                        setDropTarget('');
                      }}
                      onPointerUp={(e) => {
                        const el = document
                          .elementFromPoint(e.clientX, e.clientY)
                          ?.closest('[data-stage]');
                        const stage = el?.getAttribute('data-stage');
                        if (stage && dragging === r.id) moveDeal(r.id, stage);
                        else {
                          setDragging(null);
                          setDropTarget('');
                        }
                      }}
                    >
                      <GripVertical size={17} />
                    </button>
                    <select
                      disabled={busy}
                      aria-label={trUI('نقل ') + r.data.title + trUI(' إلى مرحلة')}
                      value={r.data.stage}
                      onChange={(e) => moveDeal(r.id, e.target.value)}
                    >
                      {stages.map((s) => (
                        <option key={s} value={s}>{trUI(s)}</option>
                      ))}
                    </select>
                  </div>
                )}
                <button className="deal-title" onClick={() => openDetail(r)}>
                  {r.data.title}
                </button>
                <button className="deal-client" onClick={() => setClient(r.clientId)}>
                  {clientName(r.clientId)}
                </button>
                <strong>
                  {r.data.value ? money(r.data.value, r.data.currency) : trUI('بدون قيمة محددة')}
                </strong>
                {r.data.nextAction && (
                  <div className="deal-next">
                    <Clock size={13} />
                    {r.data.nextAction}
                  </div>
                )}
                <div className="deal-bottom">
                  <span className="mini-avatar" title={ownerName(r.owner)}>
                    <Avatar email={r.owner} name={ownerName(r.owner)} size={27}/>
                  </span>
                  <small
                    className={
                      !['مكتسبة', 'مفقودة'].includes(stage) && r.data.due && r.data.due < today
                        ? 'late'
                        : ''
                    }
                  >
                    {r.data.due || trUI('بدون موعد')}
                  </small>
                </div>
              </article>
            ))}
            {create && (
              <button className="column-add" onClick={() => create(stage)}>
                <Plus size={15} /> {trUI("إضافة فرصة")}
              </button>
            )}
          </section>
        );
      })}
    </div>
  );
}
