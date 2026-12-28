import type { Message } from '../../app/language.js'

export interface TaskValidationInput {
  title: string
  subtasks: { text: string }[]
}

export interface TaskValidation {
  titleInvalid: boolean
  invalidSteps: boolean[]
  hasInvalidSteps: boolean
  isWhole: boolean
  statusMessage: Message
}

/** Checks whether a task has a title and text for every step, for auto-save and live feedback. */
export function taskValidation({ title, subtasks }: TaskValidationInput): TaskValidation {
  const titleInvalid = !title.trim()
  const invalidSteps = subtasks.map(({ text }) => !text.trim())
  const hasInvalidSteps = invalidSteps.some(Boolean)
  const isWhole = !titleInvalid && !hasInvalidSteps
  const statusMessage: Message = isWhole
    ? 'Changes save by themselves.'
    : titleInvalid && hasInvalidSteps
      ? 'A task needs a title, and every step needs text.'
      : titleInvalid
        ? 'A task needs a title.'
        : 'Every step needs text.'
  return { titleInvalid, invalidSteps, hasInvalidSteps, isWhole, statusMessage }
}

/** ARIA attributes for a required text input linked to a validation status element. */
export function fieldValidationProps(invalid?: boolean, errorId?: string) {
  return {
    'aria-invalid': invalid || undefined,
    'aria-describedby': invalid ? errorId : undefined,
  } as const
}
