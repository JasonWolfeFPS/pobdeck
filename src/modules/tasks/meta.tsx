import { ListChecks } from 'lucide-react'
import { runCommand } from '../../app/api.js'
import { useCommand, type ModuleMeta } from '../../app/deck.js'
import { plural } from '../../app/language.js'

/** What is due today or late. */
function useBadge() {
  const { data } = useCommand<{ counts: { today: number; overdue: number } }>('tasks_list', {
    limit: 1,
  })
  if (!data) return null
  const count = data.counts.today + data.counts.overdue
  return { count, label: plural(count, '{count} due', '{count} due') }
}

export default {
  hasDayItems: true,
  widgets: ['tasks_due', 'tasks_column', 'tasks_count'],
  screen: {
    name: 'tasks',
    title: 'Tasks',
    icon: ListChecks,
    load: () => import('./screen.js').then((module) => ({ default: module.TasksScreen })),
    useBadge,
  },
  results: { task: { label: 'Task', hasDialog: true } },
  async makeTask(title, notes) {
    const input = { tasks: [{ title, notes }] }
    const { tasks } = await runCommand<{ tasks: { id: string }[] }>('tasks_add', input)
    return `#/tasks/${tasks[0]!.id}`
  },
  quickAdd: [
    {
      label: 'Add task',
      order: 1,
      maxLength: 200,
      add: (title) => runCommand('tasks_add', { tasks: [{ title }] }),
    },
  ],
} satisfies ModuleMeta
