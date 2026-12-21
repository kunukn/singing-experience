import { beforeEach, describe, expect, test, vi } from 'vitest'
import { createMicOpener } from './micOpener'
import { acquireMicStream, releaseMicStream } from './microphoneStream'

vi.mock('./microphoneStream', () => ({
  acquireMicStream: vi.fn(),
  releaseMicStream: vi.fn(),
}))

/* Permission prompts, in the order they were shown, for a test to answer */
let prompts: {
  allow: (stream: MediaStream) => void
  deny: (error: Error) => void
}[]

function fakeStream(name: string) {
  return { id: name } as MediaStream
}

beforeEach(() => {
  prompts = []
  vi.mocked(releaseMicStream).mockClear()
  vi.mocked(acquireMicStream).mockReset()
  vi.mocked(acquireMicStream).mockImplementation(
    () =>
      new Promise((allow, deny) => {
        prompts.push({ allow, deny })
      }),
  )
})

describe('createMicOpener', () => {
  test('should hand over the stream and release it on close', async () => {
    const mic = createMicOpener()
    const stream = fakeStream('mic')

    const opening = mic.open({ audio: true })
    prompts[0].allow(stream)

    expect(await opening).toBe(stream)
    expect(releaseMicStream).not.toHaveBeenCalled()

    mic.close()

    expect(releaseMicStream).toHaveBeenCalledExactlyOnceWith(stream)
  })

  test('should drop a mic that opens after it was closed', async () => {
    const mic = createMicOpener()
    const stream = fakeStream('late')

    const opening = mic.open({ audio: true })
    mic.close()
    prompts[0].allow(stream)

    expect(await opening).toBeNull()
    expect(releaseMicStream).toHaveBeenCalledExactlyOnceWith(stream)
  })

  test('should not report a denied mic nobody waits for any more', async () => {
    const mic = createMicOpener()

    const opening = mic.open({ audio: true })
    mic.close()
    prompts[0].deny(new Error('Permission denied'))

    expect(await opening).toBeNull()
  })

  test('should ask for the mic once and give it to the newest of two openings', async () => {
    const mic = createMicOpener()
    const stream = fakeStream('mic')

    const first = mic.open({ audio: true })
    const second = mic.open({ audio: true })
    prompts[0].allow(stream)

    expect(await first).toBeNull()
    expect(await second).toBe(stream)
    expect(prompts).toHaveLength(1)
    expect(releaseMicStream).not.toHaveBeenCalled()
  })

  test('should report a denied mic to the newest of two openings only', async () => {
    const mic = createMicOpener()

    const first = mic.open({ audio: true })
    const second = mic.open({ audio: true })
    prompts[0].deny(new Error('Permission denied'))

    expect(await first).toBeNull()
    await expect(second).rejects.toThrow('Permission denied')
  })

  test('should drop a mic once when two openings were closed', async () => {
    const mic = createMicOpener()
    const stream = fakeStream('late')

    const first = mic.open({ audio: true })
    const second = mic.open({ audio: true })
    mic.close()
    prompts[0].allow(stream)

    expect(await first).toBeNull()
    expect(await second).toBeNull()
    expect(releaseMicStream).toHaveBeenCalledExactlyOnceWith(stream)
  })

  test('should keep only the newest mic when closed and opened again while opening', async () => {
    const mic = createMicOpener()
    const oldStream = fakeStream('old')
    const newStream = fakeStream('new')

    const oldOpening = mic.open({ audio: true })
    mic.close()
    const newOpening = mic.open({ audio: true })
    prompts[1].allow(newStream)
    prompts[0].allow(oldStream)

    expect(await oldOpening).toBeNull()
    expect(await newOpening).toBe(newStream)
    expect(releaseMicStream).toHaveBeenCalledExactlyOnceWith(oldStream)
  })

  test('should open again after the mic was denied', async () => {
    const mic = createMicOpener()
    const stream = fakeStream('mic')

    const denied = mic.open({ audio: true })
    prompts[0].deny(new Error('Permission denied'))
    await expect(denied).rejects.toThrow('Permission denied')

    const allowed = mic.open({ audio: true })
    prompts[1].allow(stream)

    expect(await allowed).toBe(stream)
  })
})
