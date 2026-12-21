import { beforeEach, describe, expect, test } from 'vitest'
import { acquireMicStream, releaseMicStream } from './microphoneStream'

/* Permission prompts, in the order they were shown, for a test to answer */
let prompts: { allow: () => MediaStream; deny: () => void }[]
const audioSession = { type: 'auto' }

beforeEach(() => {
  prompts = []
  audioSession.type = 'auto'
  Object.defineProperty(navigator, 'audioSession', {
    configurable: true,
    value: audioSession,
  })
  Object.defineProperty(navigator, 'mediaDevices', {
    configurable: true,
    value: {
      getUserMedia: () =>
        new Promise<MediaStream>((resolve, reject) => {
          prompts.push({
            allow: () => {
              const stream = { getTracks: () => [] } as unknown as MediaStream
              resolve(stream)

              return stream
            },
            deny: () => reject(new Error('Permission denied')),
          })
        }),
    },
  })
})

describe('the audio session while a mic is still opening', () => {
  test('should stay able to record when an older mic is released', async () => {
    const leftPageOpening = acquireMicStream({ audio: true })
    const nextPageOpening = acquireMicStream({ audio: true })

    prompts[0].allow()
    releaseMicStream(await leftPageOpening)

    expect(audioSession.type).toBe('play-and-record')

    prompts[1].allow()
    releaseMicStream(await nextPageOpening)

    expect(audioSession.type).toBe('playback')
  })

  test('should stay able to record when another mic is refused', async () => {
    const refusedOpening = acquireMicStream({ audio: true })
    const nextOpening = acquireMicStream({ audio: true })

    prompts[0].deny()
    await expect(refusedOpening).rejects.toThrow('Permission denied')

    expect(audioSession.type).toBe('play-and-record')

    prompts[1].deny()
    await expect(nextOpening).rejects.toThrow('Permission denied')

    expect(audioSession.type).toBe('playback')
  })
})
