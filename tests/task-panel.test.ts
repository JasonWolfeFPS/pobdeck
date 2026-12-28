import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import de from '../src/app/languages/de.js'
import es from '../src/app/languages/es.js'
import fr from '../src/app/languages/fr.js'
import { fieldValidationProps, taskValidation } from '../src/modules/tasks/validation.js'

describe('taskValidation', () => {
  it('treats non-empty title and steps as valid', () => {
    expect(
      taskValidation({
        title: 'Buy milk',
        subtasks: [{ text: 'Check fridge' }, { text: 'Walk to shop' }],
      }),
    ).toEqual({
      titleInvalid: false,
      invalidSteps: [false, false],
      hasInvalidSteps: false,
      isWhole: true,
      statusMessage: 'Changes save by themselves.',
    })
  })

  it('flags blank or whitespace-only title and subtask steps separately and together', () => {
    expect(
      taskValidation({
        title: '   ',
        subtasks: [{ text: 'Check fridge' }],
      }),
    ).toEqual({
      titleInvalid: true,
      invalidSteps: [false],
      hasInvalidSteps: false,
      isWhole: false,
      statusMessage: 'A task needs a title.',
    })

    expect(
      taskValidation({
        title: 'Buy milk',
        subtasks: [{ text: 'Check fridge' }, { text: '  ' }],
      }),
    ).toEqual({
      titleInvalid: false,
      invalidSteps: [false, true],
      hasInvalidSteps: true,
      isWhole: false,
      statusMessage: 'Every step needs text.',
    })

    expect(
      taskValidation({
        title: '',
        subtasks: [{ text: '' }],
      }),
    ).toEqual({
      titleInvalid: true,
      invalidSteps: [true],
      hasInvalidSteps: true,
      isWhole: false,
      statusMessage: 'A task needs a title, and every step needs text.',
    })
  })

  it('clears invalid state when text is restored or the blank step is removed', () => {
    const withBlankStep = [{ text: 'Check fridge' }, { text: '' }]
    expect(taskValidation({ title: 'Buy milk', subtasks: withBlankStep }).isWhole).toBe(false)

    expect(
      taskValidation({
        title: 'Buy milk',
        subtasks: withBlankStep.with(1, { text: 'Walk to shop' }),
      }),
    ).toMatchObject({
      titleInvalid: false,
      invalidSteps: [false, false],
      hasInvalidSteps: false,
      isWhole: true,
      statusMessage: 'Changes save by themselves.',
    })

    expect(
      taskValidation({
        title: 'Buy milk',
        subtasks: withBlankStep.toSpliced(1, 1),
      }),
    ).toMatchObject({
      titleInvalid: false,
      invalidSteps: [false],
      hasInvalidSteps: false,
      isWhole: true,
      statusMessage: 'Changes save by themselves.',
    })
  })
})

describe('fieldValidationProps', () => {
  it('sets aria-invalid and aria-describedby on invalid inputs and omits them when valid', () => {
    const invalidHtml = renderToStaticMarkup(
      createElement('input', fieldValidationProps(true, 'task-status')),
    )
    expect(invalidHtml).toBe('<input aria-invalid="true" aria-describedby="task-status"/>')

    const validHtml = renderToStaticMarkup(
      createElement('input', fieldValidationProps(false, 'task-status')),
    )
    expect(validHtml).toBe('<input/>')

    const omittedHtml = renderToStaticMarkup(createElement('input', fieldValidationProps()))
    expect(omittedHtml).toBe('<input/>')
  })

  it('translates the new validation messages in French, German, and Spanish', () => {
    const keys = [
      'Every step needs text.',
      'A task needs a title, and every step needs text.',
    ] as const
    for (const key of keys) {
      expect(fr[key]).toBeTruthy()
      expect(de[key]).toBeTruthy()
      expect(es[key]).toBeTruthy()
    }
  })
})
