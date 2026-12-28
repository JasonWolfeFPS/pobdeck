import { ErrorMessage } from '../../app/action.js'
import type { Widget } from '../../app/api.js'
import { useDeck, type ModuleUi } from '../../app/deck.js'
import { locale, plural, t, type PluralMessage } from '../../app/language.js'
import { Stat } from '../../app/stat.js'
import { addDays } from '../../shared/dates.js'
import { AddTask, columnName, TaskItems, useTaskEditor } from './task-items.js'
import { TaskResult } from './task-result.js'
import { MAX_OPEN } from './limits.js'
import { useTasks, type NewTask, type TaskList } from './tasks.js'

const SHOWN = 50

const lacks = (data: TaskList | null, category: string) =>
  data !== null && category !== '' && !data.categories.some(({ id }) => id === category)
const NoCategory = () => <p className="pds-hint">{t('This category is no longer on the deck.')}</p>

/** The tasks due on a date, beside the calendar. */
function DueOn({ date }: { date: string }) {
  const { data } = useTasks({ dueBy: date, limit: MAX_OPEN })
  const { edit, dialog } = useTaskEditor(data)
  const tasks = data?.tasks.filter(({ due }) => due === date) ?? []
  if (!data || tasks.length === 0) return dialog
  return (
    <section className="grid gap-3">
      <h3 className="pds-label">{t('Tasks due')}</h3>
      <TaskItems tasks={tasks} categories={data.categories} edit={edit} />
      {dialog}
    </section>
  )
}

function DueWidget({ widget }: { widget: Widget<{ days: number; category: string }> }) {
  const { today } = useDeck()
  const { days, category } = widget.settings
  const { data, error } = useTasks({
    dueBy: addDays(today, days),
    limit: SHOWN,
    ...(category && { category }),
  })
  if (lacks(data, category)) return <NoCategory />
  return (
    <TasksWidget
      data={data}
      error={error}
      label={t('Add for today')}
      start={{ due: today, category: category || null }}
      empty={
        days === 0
          ? t('Nothing due today.')
          : days === 1
            ? t('Nothing due today or tomorrow.')
            : plural(
                days,
                'Nothing due in the next {count} day.',
                'Nothing due in the next {count} days.',
              )
      }
    />
  )
}

function ColumnWidget({ widget }: { widget: Widget<{ column: string; category: string }> }) {
  const { column, category } = widget.settings
  const { data, error } = useTasks({
    column,
    status: column === 'done' ? 'done' : 'open',
    limit: SHOWN,
    ...(category && { category }),
  })
  const name = data && columnName(data.columns, column)
  if (data && !name)
    return <p className="pds-hint">{t('This column is no longer on the board.')}</p>
  if (lacks(data, category)) return <NoCategory />
  return (
    <TasksWidget
      data={data}
      error={error}
      label={t('Add to {column}', { column: name ?? '' })}
      start={column === 'done' ? null : { column, category: category || null }}
      empty={t('Nothing in {column}.', { column: name ?? '' })}
    />
  )
}

function TasksWidget({
  data,
  error,
  label,
  start,
  empty,
}: {
  data: TaskList | null
  error: string | null
  label: string
  /** Null if tasks cannot be added here. */
  start: NewTask | null
  empty: string
}) {
  const { edit, dialog } = useTaskEditor(data)
  return (
    <div className="grid gap-4">
      <ErrorMessage error={error} />
      {data && (
        <>
          {data.tasks.length === 0 && <p className="pds-hint">{empty}</p>}
          <TaskItems tasks={data.tasks} categories={data.categories} edit={edit} />
          {data.total > data.tasks.length && (
            <p className="pds-hint">
              {t('Showing {shown} of {total} tasks.', {
                shown: data.tasks.length,
                total: data.total,
              })}
            </p>
          )}
          {start && <AddTask label={label} start={start} categories={data.categories} />}
        </>
      )}
      {dialog}
    </div>
  )
}

const COUNTS: Record<keyof TaskList['counts'], [one: string, other: PluralMessage]> = {
  open: ['Task open', 'Tasks open'],
  overdue: ['Task overdue', 'Tasks overdue'],
  today: ['Task due today', 'Tasks due today'],
  doneToday: ['Task done today', 'Tasks done today'],
}

function CountWidget({ widget }: { widget: Widget<{ count: keyof typeof COUNTS }> }) {
  const { count } = widget.settings
  const { data, error } = useTasks({ limit: 1 })
  if (!data) return <ErrorMessage error={error} />
  return (
    <Stat href="#/tasks" label={plural(data.counts[count], ...COUNTS[count])}>
      {data.counts[count].toLocaleString(locale())}
    </Stat>
  )
}

export default {
  dayItems: DueOn,
  widgets: { tasks_due: DueWidget, tasks_column: ColumnWidget, tasks_count: CountWidget },
  dialogs: { task: TaskResult },
} satisfies ModuleUi
