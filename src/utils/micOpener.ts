import { acquireMicStream, releaseMicStream } from './microphoneStream'

type MicOpening = {
  /* The one request for the mic, shared by every open() that waits for it */
  request: Promise<MediaStream>
  /* The open() call that gets the stream: the newest one */
  taker: symbol
}

/**
 * Opens and closes one detector's microphone. Opening waits for the singer to
 * answer the permission prompt, and a lot can happen meanwhile:
 *
 * - `close()` while it opens (Stop, or leaving the page) drops the stream as
 *   soon as it arrives. Without this the mic came on after the singer had left,
 *   with nothing around to turn it off.
 * - A second `open()` while it opens asks for no second mic: it takes over the
 *   one on its way, and the first call gets null. So a double press starts one
 *   round, and a press that lands while the mic opens for something else (a
 *   preview, the return to the tab) is the one that goes ahead. The mic keeps
 *   the constraints of the first call.
 *
 * Every detector must open its mic through this, never with acquireMicStream.
 */
export function createMicOpener() {
  let stream: MediaStream | null = null
  /* The opening being waited for; close() clears it, which cancels it */
  let pendingOpening: MicOpening | null = null

  function requestMic(constraints: MediaStreamConstraints): MicOpening {
    const opening: MicOpening = {
      request: acquireMicStream(constraints),
      taker: Symbol('mic opening'),
    }
    /* Cancelled: nobody takes the stream, so it is dropped here, once, however
     * many open() calls waited for it */
    opening.request.then(
      (lateStream) => {
        if (pendingOpening !== opening) releaseMicStream(lateStream)
      },
      () => {},
    )

    return opening
  }

  /* The stream, or null when this opening was cancelled, taken over, or the
   * mic is open already. Throws when the mic can't be opened, unless this call
   * no longer waits for it. */
  async function open(
    constraints: MediaStreamConstraints,
  ): Promise<MediaStream | null> {
    if (stream) return null

    const opening = pendingOpening ?? requestMic(constraints)
    const taker = Symbol('mic opening')
    opening.taker = taker
    pendingOpening = opening

    const isTaker = () => pendingOpening === opening && opening.taker === taker

    let openedStream: MediaStream
    try {
      openedStream = await opening.request
    } catch (error) {
      if (!isTaker()) return null

      pendingOpening = null
      throw error
    }

    if (!isTaker()) return null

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
