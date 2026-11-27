import { useMemo, useState } from 'react'
import { DndContext, DragOverlay, PointerSensor, closestCorners, useDraggable, useDroppable, useSensor, useSensors, type DragEndEvent, type DragStartEvent } from '@dnd-kit/core'
import { format, isBefore, isValid, parseISO, startOfDay } from 'date-fns'
import { CalendarDays, Flag, Plus, UserRound } from 'lucide-react'
import type { CrmRecord, Field } from '#/types'
import { recordTitle, valueOf } from '#/utils/records'
import { EmptyState, Avatar } from '#/components/ui/misc'
import { FieldValue } from '#/components/fields/FieldValue'
import { InlineField } from '#/components/fields/InlineField'
import { usePerms } from '#/hooks/useData'
import { useModuleStore } from '#/stores/moduleStore'
import { promptDialog } from '#/utils/toast'
import { cn, slug } from '#/utils/id'
import { OPTION_COLORS } from '#/utils/fieldTypes'
import { PRIORITY_CLASS, TONE_DOT, TONE_PILL, priorityTone, statusTone } from './boardStatus'
import { RowDelete } from './ViewShared'
import type { ViewProps } from './viewTypes'

const NONE = '__none'

/** the fields a card shows as small icon chips instead of label/value rows */
function chipFields(fields: Field[], groupBy?: string) {
  const rest = fields.filter((f) => f.id !== groupBy)
  return {
    assignee: rest.find((f) => f.type === 'user'),
    due: rest.find((f) => f.type === 'date' || f.type === 'datetime'),
    priority: rest.find((f) => (f.type === 'dropdown' || f.type === 'radio') && /priority|urgency/i.test(f.label + f.name)),
  }
}

const chip = 'inline-flex h-6 items-center gap-1 rounded-md border border-line px-1.5 text-[11px] text-muted'

function Card({ record, props, overlay }: { record: CrmRecord; props: ViewProps; overlay?: boolean }) {
  const { module, ctx, fields, config } = props
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: record.id, disabled: !props.canEdit || overlay })
  const chips = chipFields(fields, config.groupBy)
  const used = new Set([config.groupBy, chips.assignee?.id, chips.due?.id, chips.priority?.id])
  const show = fields.filter((f) => !used.has(f.id)).slice(1, 3)

  const assignee = chips.assignee ? ctx.users.get(String(record.data[chips.assignee.id] ?? '')) : undefined
  const dueRaw = chips.due ? String(record.data[chips.due.id] ?? '') : ''
  const due = dueRaw ? parseISO(dueRaw) : undefined
  const dueValid = !!due && isValid(due)
  const overdue = dueValid && isBefore(due, startOfDay(new Date()))
  const priOpt = chips.priority?.options?.find((o) => o.id === String(record.data[chips.priority!.id] ?? ''))
  const priTone = priOpt ? priorityTone(priOpt.label) : undefined

  return (
    <div
      ref={overlay ? undefined : setNodeRef}
      {...(overlay ? {} : attributes)}
      {...(overlay ? {} : listeners)}
      onClick={() => !overlay && props.onOpen(record.id)}
      className={cn('group/row cursor-pointer touch-none rounded-lg border border-line bg-surface p-3 text-[13px] transition hover:border-line-strong focus-visible:outline-2 focus-visible:outline-primary', isDragging && 'opacity-40', overlay && 'rotate-1 shadow-pop')}
    >
      <div className="mb-2 flex items-start gap-1">
        <div className="min-w-0 flex-1 font-medium leading-snug">{recordTitle(module, record, ctx)}</div>
        {!overlay && <span onPointerDown={(e) => e.stopPropagation()}><RowDelete id={record.id} onDelete={props.onDelete} /></span>}
      </div>
      {show.length > 0 && (
        <div className="mb-2 space-y-1">
          {show.map((f) => (
            <div key={f.id} className="flex items-center gap-1.5 text-xs">
              <span className="w-16 shrink-0 truncate text-muted">{f.label}</span>
              <span className="min-w-0 flex-1 truncate">{overlay ? <FieldValue field={f} value={valueOf(module, record, f, ctx)} ctx={ctx} compact /> : <InlineField module={module} record={record} field={f} ctx={ctx} surface="card" />}</span>
            </div>
          ))}
        </div>
      )}
      {(chips.assignee || chips.due || chips.priority) && (
        <div className="flex flex-wrap items-center gap-1.5">
          {chips.assignee && (
            <span className={cn(chip, 'px-1', assignee && 'text-fg')} title={assignee ? `Assignee: ${assignee.name}` : 'Unassigned'}>
              {assignee ? <Avatar name={assignee.name} size={16} /> : <UserRound size={12} />}
              {assignee && <span className="max-w-[80px] truncate">{assignee.name.split(' ')[0]}</span>}
            </span>
          )}
          {chips.due && (
            <span className={cn(chip, dueValid && overdue && 'border-danger/40 text-danger')} title={dueValid ? `Due ${format(due, 'PP')}` : 'No due date'}>
              <CalendarDays size={12} />
              {dueValid && format(due, 'MMM d')}
            </span>
          )}
          {chips.priority && (
            <span className={cn(chip, priTone && PRIORITY_CLASS[priTone])} title={priOpt ? `Priority: ${priOpt.label}` : 'No priority'}>
              <Flag size={12} />
              {priOpt && <span>{priOpt.label}</span>}
            </span>
          )}
        </div>
      )}
    </div>
  )
}

function Column({ id, label, color, records, props, addLabel }: { id: string; label: string; color?: string; records: CrmRecord[]; props: ViewProps; addLabel: string }) {
  const { setNodeRef, isOver } = useDroppable({ id })
  const [limit, setLimit] = useState(40)
  const tone = statusTone(label)
  const add = () => props.onAdd(props.config.groupBy ? { [props.config.groupBy]: id === NONE ? '' : id } : undefined)
  return (
    <div className="flex w-[290px] shrink-0 flex-col rounded-xl bg-subtle/60" data-column={id}>
      <div className="flex items-center gap-2 px-3 py-2.5">
        <span className={cn('inline-flex min-w-0 items-center gap-1.5 rounded-md px-2 py-0.5 text-[11px] font-semibold tracking-wide uppercase', tone ? TONE_PILL[tone] : 'bg-surface text-fg')}>
          <span className={cn('size-2 shrink-0 rounded-full', tone && TONE_DOT[tone])} style={tone ? undefined : { background: color ?? 'var(--muted-2)' }} />
          <span className="truncate">{label}</span>
        </span>
        <span className="text-[12px] text-muted">{records.length}</span>
        {props.canCreate && (
          <button type="button" aria-label={`Add to ${label}`} onClick={add} className="ml-auto rounded-md p-1 text-muted hover:bg-surface hover:text-fg focus-visible:outline-2 focus-visible:outline-primary">
            <Plus size={14} />
          </button>
        )}
      </div>
      <div ref={setNodeRef} className={cn('scroll-thin min-h-[80px] flex-1 space-y-2 overflow-y-auto px-2 pb-1 transition', isOver && 'rounded-xl bg-primary-soft')} style={{ maxHeight: 'calc(100vh - 340px)' }}>
        {records.slice(0, limit).map((r) => <Card key={r.id} record={r} props={props} />)}
        {records.length > limit && <button type="button" onClick={() => setLimit((l) => l + 40)} className="w-full rounded-lg py-1.5 text-center text-xs font-medium text-link hover:bg-surface">Show more ({records.length - limit})</button>}
        {records.length === 0 && <div className="rounded-lg border border-dashed border-line py-6 text-center text-xs text-muted">Drop cards here</div>}
      </div>
      {props.canCreate && (
        <button type="button" onClick={add} className="m-2 mt-1 flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-left text-[13px] text-muted hover:bg-surface hover:text-fg focus-visible:outline-2 focus-visible:outline-primary">
          <Plus size={14} /> {addLabel}
        </button>
      )}
    </div>
  )
}

export function KanbanView(props: ViewProps) {
  const { module, records, config } = props
  const perms = usePerms()
  const field = module.fields.find((f) => f.id === config.groupBy)
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }))
  const [active, setActive] = useState<CrmRecord | null>(null)

  const cols = useMemo(() => {
    if (!field?.options) return []
    const list = field.options.map((o) => ({ id: o.id, label: o.label, color: o.color, records: [] as CrmRecord[] }))
    const none = { id: NONE, label: 'No value', color: undefined as string | undefined, records: [] as CrmRecord[] }
    for (const r of records) {
      const v = String(r.data[field.id] ?? '')
      ;(list.find((c) => c.id === v) ?? none).records.push(r)
    }
    return none.records.length ? [none, ...list] : list
  }, [field, records])

  if (!field || !(field.type === 'dropdown' || field.type === 'radio')) {
    return <EmptyState icon="Columns3" title="Choose a field to group by" description="Board views need a Dropdown or Radio field. Pick one from the Group menu, or add a status field to this module." />
  }

  const addLabel = /task/i.test(module.name) ? 'Add Task' : `Add ${module.singularName || 'record'}`
  const canAddGroup = perms.can('manageFields')

  const addGroup = async () => {
    const name = await promptDialog({ title: 'Add group', message: `Adds a new ${field.label.toLowerCase()} option, shown as its own column.`, label: 'Group name', placeholder: 'e.g. In review', confirmLabel: 'Add group',
      validate: (v: string) => {
        const t = v.trim()
        if (!t) return 'Give the group a name'
        if (field.options?.some((o) => o.label.toLowerCase() === t.toLowerCase())) return 'A group with that name already exists'
        return undefined
      } })
    const label = name?.trim()
    if (!label) return
    const taken = new Set((field.options ?? []).map((o) => o.id))
    let id = slug(label) || 'group'
    for (let n = 2; taken.has(id); n++) id = `${slug(label) || 'group'}_${n}`
    const color = OPTION_COLORS[(field.options?.length ?? 0) % OPTION_COLORS.length]
    useModuleStore.getState().updateField(module.id, field.id, { options: [...(field.options ?? []), { id, label, color }] })
  }

  const onDragStart = (e: DragStartEvent) => setActive(records.find((r) => r.id === e.active.id) ?? null)
  const onDragEnd = (e: DragEndEvent) => {
    setActive(null)
    if (!e.over) return
    const target = String(e.over.id)
    const rec = records.find((r) => r.id === e.active.id)
    if (!rec) return
    const cur = String(rec.data[field.id] ?? '') || NONE
    if (cur === target) return
    props.onUpdateRecord(rec.id, { [field.id]: target === NONE ? '' : target })
  }

  return (
    <DndContext sensors={sensors} collisionDetection={closestCorners} onDragStart={onDragStart} onDragEnd={onDragEnd} onDragCancel={() => setActive(null)}>
      <div className="scroll-thin flex items-start gap-3 overflow-x-auto pb-3">
        {cols.map((c) => <Column key={c.id} id={c.id} label={c.label} color={c.color} records={c.records} props={props} addLabel={addLabel} />)}
        {canAddGroup && (
          <button type="button" onClick={() => void addGroup()} className="flex h-10 w-[200px] shrink-0 items-center gap-1.5 rounded-xl border border-dashed border-line px-3 text-[13px] text-muted hover:border-line-strong hover:bg-subtle hover:text-fg focus-visible:outline-2 focus-visible:outline-primary">
            <Plus size={14} /> Add group
          </button>
        )}
      </div>
      <DragOverlay>{active ? <Card record={active} props={props} overlay /> : null}</DragOverlay>
    </DndContext>
  )
}
