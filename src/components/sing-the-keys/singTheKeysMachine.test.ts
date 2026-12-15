import { describe, expect, test } from 'vitest'
import { createActor } from 'xstate'
import { singTheKeysMachine } from './singTheKeysMachine'

function createRunningActor() {
  const actor = createActor(singTheKeysMachine).start()

  return actor
}

describe('singTheKeysMachine', () => {
  test('DONE ends the run and START replays it', () => {
    const actor = createRunningActor()

    actor.send({ type: 'START' })
    actor.send({ type: 'DONE' })
    expect(actor.getSnapshot().value).toBe('done')
    actor.send({ type: 'START' })
    expect(actor.getSnapshot().value).toBe('playing')
  })

  test('ignores DONE while idle', () => {
    const actor = createRunningActor()

    actor.send({ type: 'DONE' })
    expect(actor.getSnapshot().value).toBe('idle')
  })
})
