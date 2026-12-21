import { acquireMicStream, releaseMicStream } from './microphoneStream'

/**
 * Opens and closes one detector's microphone. Opening waits for the singer to
 * answer the permission prompt, and a lot can happen meanwhile:
 *
 * - `close()` while it opens (Stop, or leaving the page) drops the stream as
 *   soon as it arrives. Without this the mic came on after the singer had left,
 *   with nothing around to turn it off.
 * - A second `open()` while it opens (a double press) is ignored. Without this
 *   both streams stayed open, and Stop only knew about the last one.
 *
 * Every detector must open its mic through this, never with acquireMicStream.
 */
export function createMicOpener() {
  let stream: MediaStream | null = null
  /* The opening being waited for; close() clears it, which cancels it */
  let pendingOpening: symbol | null = null

  /* The stream, or null when this opening was cancelled or ignored. Throws
   * when the mic can't be opened, unless nobody is waiting for it any more. */
  async function open(
    constraints: MediaStreamConstraints,
  ): Promise<MediaStream | null> {
    if (stream || pendingOpening) return null

    const opening = Symbol('mic opening')
    pendingOpening = opening

    let openedStream: MediaStream
    try {
      openedStream = await acquireMicStream(constraints)
    } catch (error) {
      if (pendingOpening !== opening) return null

      pendingOpening = null
      throw error
    }

    if (pendingOpening !== opening) {
      releaseMicStream(openedStream)

      return null
    }

    pendingOpening = null
    stream = openedStream

    return stream
  }

  function close() {
    pendingOpening = null
    if (!stream) return

    releaseMicStream(stream)
    stream = null
  }

  return { open, close }
}
