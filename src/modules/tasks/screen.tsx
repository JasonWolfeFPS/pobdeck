import { MAX_OPEN } from './limits.js'
import { Columns3, Rows3, Settings2 } from 'lucide-react'
import { useState } from 'react'
import { BesidePanel } from '../../app/detail-panel.js'
import { ErrorMessage } from '../../app/action.js'
import { useDeck, type ScreenPlace } from '../../app/deck.js'
import { Empty } from '../../app/empty.js'
import { ViewSegments } from '../../app/filter-group.js'
import { PageHeader } from '../../app/page-header.js'
import { ChangePlace } from '../../app/change-place.js'
import { t, type Message } from '../../app/language.js'
import { Board } from './board.js'
import { SetupDialog } from './setup-dialog.js'
import { AddTask, TaskRows, useTaskEditor } from './task-items.js'
import { TaskResult } from './task-result.js'
import { useTasks, type Task } from './tasks.js'

const DONE_SHOWN = 20
const VIEWS = [
  ['list', 'List', Rows3],
  ['board', 'Board', Columns3],
] as const

export function TasksScreen({ path, place }: { path: string; place: ScreenPlace }) {
  const { today } = useDeck()
  const [picked, setPicked] = useState('')
  const [settingUp, setSettingUp] = useState(false)
  /** The category that this place is for, if it is for one. */
  const own: string = place.settings.category ?? ''
  const open = useTasks({ limit: MAX_OPEN, ...(own && { category: own }) })
  const chosen = own || picked
  const category = open.data?.categories.some(({ id }) => id === chosen) ? chosen : null
  const done = useTasks({
    status: 'done',
    limit: DONE_SHOWN,
    // One that the place is for is known at once, so both can be asked for together.
    ...((own || category) && { category: own || category }),
  })
  const { edit, dialog, panel, current } = useTaskEditor(open.data, [
    ...(open.data?.tasks ?? []),
    ...(done.data?.tasks ?? []),
  ])
  const error = <ErrorMessage error={open.error ?? done.error} />
  if (!open.data || !done.data) return error
  // Showing every task in place of those that were asked for would be wrong.
  if (own && category === null) {
    return (
      <>
        <PageHeader title={place.name}>
          <ChangePlace place={place} />
        </PageHeader>
        <Empty title={t('This category is no longer on the deck.')}>
          {t('Choose what this place shows, or remove it from the side bar.')}
        </Empty>
      </>
    )
  }

  const { columns, categories } = open.data
  const tasks = open.data.tasks.filter((task) => category === null || task.category === category)
  // The counts are always of every task, so a place for one category has its own.
  const counts = own
    ? {
        open: tasks.length,
        overdue: tasks.filter(({ due }) => due !== null && due < today).length,
      }
    : open.data.counts
  const home = `#/${place.id}`
  // The view that it opens as has the address of the place itself.
  const usualView: string = place.settings.view ?? 'list'
  const isTask = path !== '' && path !== 'board' && path !== 'list'
  const view = path === '' || isTask ? usualView : path

  return (
    <>
      {error}
      <PageHeader
        title={place.name}
        description={[
          t('{count} open', { count: counts.open }),
          ...(counts.overdue > 0 ? [t('{count} overdue', { count: counts.overdue })] : []),
        ].join(' · ')}
      >
        <ViewSegments
          label={t('Task views')}
          current={view}
          views={VIEWS.map(([id, label, Icon]) => ({
            id,
            label: t(label),
            icon: <Icon aria-hidden="true" />,
            href: id === usualView ? home : `${home}/${id}`,
          }))}
        />
        {!own && categories.length > 0 && (
          <select
            className="pds-input deck-filter"
            aria-label={t('Category')}
            value={category ?? ''}
            onChange={(event) => setPicked(event.target.value)}
          >
            <option value="">{t('All categories')}</option>
            {categories.map(({ id, name }) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
        )}
        <button
          type="button"
          className="pds-button pds-icon-button"
          aria-label={t('Columns and categories')}
          title={t('Columns and categories')}
          onClick={() => setSettingUp(true)}
        >
          <Settings2 aria-hidden="true" />
        </button>
        <ChangePlace place={place} />
      </PageHeader>
      <BesidePanel panel={panel}>
        {view === 'board' ? (
          <Board
            columns={columns}
            categories={categories}
            tasks={[...tasks, ...done.data.tasks]}
            category={category}
            edit={edit}
          />
        ) : (
          <div className="pds-card pds-card-lg deck-task-list">
            <AddTask label={t('New task')} start={{ category }} categories={categories} />
            {tasks.length === 0 && <p className="pds-hint">{t('Nothing to do.')}</p>}
            {tasks.length > 0 && (
              <div aria-hidden="true" className="deck-task-row deck-task-head pds-hint">
                <span>{t('Task')}</span>
                <div className="deck-task-facts">
                  <span>{t('Due')}</span>
                  <span>{t('Category')}</span>
                  <span>{t('Column')}</span>
                </div>
              </div>
            )}
            {groupByDate(tasks, today).map(([title, group]) => (
              <section key={title}>
                <h2 className="pds-label deck-task-group">
                  {t(title)} <span className="pds-hint">{group.length}</span>
                </h2>
                <TaskRows
                  tasks={group}
                  columns={columns}
                  categories={categories}
                  current={current}
                  edit={edit}
                />
              </section>
            ))}
            {done.data.tasks.length > 0 && (
              <details>
                <summary className="deck-summary">{t('Recently done')}</summary>
                <div className="pt-3">
                  <TaskRows
                    tasks={done.data.tasks}
                    columns={columns}
                    categories={categories}
                    current={current}
                    edit={edit}
                  />
                </div>
              </details>
            )}
          </div>
        )}
      </BesidePanel>
      {settingUp && (
        <SetupDialog
          columns={columns}
          categories={categories}
          onClose={() => setSettingUp(false)}
        />
      )}
      {dialog}
      {isTask && <TaskResult key={path} id={path} onClose={() => (window.location.hash = home)} />}
    </>
  )
}

function groupByDate(tasks: Task[], today: string): [Message, Task[]][] {
  const dated = tasks.filter(({ due }) => due !== null).sort((a, b) => a.due!.localeCompare(b.due!))
  const groups: [Message, Task[]][] = [
    ['Overdue', dated.filter(({ due }) => due! < today)],
    ['Today', dated.filter(({ due }) => due === today)],
    ['Coming up', dated.filter(({ due }) => due! > today)],
    ['No date', tasks.filter(({ due }) => due === null)],
  ]
  return groups.filter(([, group]) => group.length > 0)
}
