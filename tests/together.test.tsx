import { describe, expect, it } from 'vitest'
import { addAll } from '../src/modules/notes/add.js'
import { together } from '../src/shared/together.js'

const wait = (ms: number) => new Promise((done) => setTimeout(done, ms))

describe('together', () => {
  it('does a few at a time and keeps their order', async () => {
    let [now, most] = [0, 0]
    const results = await together(
      [5, 1, 4, 2, 3, 1, 5, 2],
      async (ms) => {
        most = Math.max(most, ++now)
        await wait(ms)
        now--
        return ms * 2
      },
      3,
    )
    expect(results).toEqual([10, 2, 8, 4, 6, 2, 10, 4])
    expect(most).toBe(3)
    expect(await together([], async () => 1)).toEqual([])
  })

  it('starts no more after a failure, and lets those under way finish', async () => {
    const done: number[] = []
    const run = together(
      [1, 2, 3, 4, 5],
      async (item) => {
        await wait(item)
        if (item === 1) throw new Error('No')
        done.push(item)
      },
      3,
    )
    await expect(run).rejects.toThrow('No')
    expect(done).toEqual([2, 3])
  })
})

describe('adding many notes', () => {
  const note = (id: string, parent: string | null = null, tags: string[] = []) => ({
    id,
    parent,
    tags,
  })

  it('adds a note after the one it is in, and after the first with each of its tags', async () => {
    const [started, finished] = [[] as string[], [] as string[]]
    const before = new Map<string, string[]>()
    const notes = [
      note('a', null, ['work/clients']),
      note('b', 'a'),
      note('c', null, ['Work']),
      note('d', 'b', ['home']),
      note('e', null, ['home/garden']),
      note('f'),
    ]
    await addAll(
      notes,
      (id) => finished.push(id),
      async ({ id }) => {
        started.push(id)
        before.set(id, [...finished])
        await wait(2)
      },
    )
    expect(before.get('b')).toContain('a')
    expect(before.get('c')).toContain('a')
    expect(before.get('d')).toContain('b')
    expect(before.get('e')).toContain('d')
    expect(before.get('f')).toEqual([])
    expect(finished.toSorted()).toEqual(['a', 'b', 'c', 'd', 'e', 'f'])
  })

  it('says what stopped it, and does not add what was to go inside', async () => {
    const added: string[] = []
    const run = addAll(
      [note('a'), note('b', 'a'), note('c')],
      (id) => added.push(id),
      async ({ id }) => {
        if (id === 'a') throw new Error('Offline')
      },
    )
    await expect(run).rejects.toThrow('Offline')
    expect(added).toEqual(['c'])
  })
})
