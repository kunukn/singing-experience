import { runPitchJob, type PitchJob } from './pitchJob'

export type PitchJobRequest = { id: number; job: PitchJob }
export type PitchJobResponse =
  | { id: number; samples: Float32Array }
  | { id: number; error: string }

/* The DOM types describe a window, whose postMessage takes a target origin;
 * a worker's takes the buffers to hand over instead. */
const workerScope = self as unknown as {
  addEventListener: (
    type: 'message',
    listener: (event: MessageEvent<PitchJobRequest>) => void,
  ) => void
  postMessage: (message: PitchJobResponse, transfer: Transferable[]) => void
}

workerScope.addEventListener('message', ({ data: { id, job } }) => {
  try {
    const samples = runPitchJob(job)
    /* Handed over, not copied: the worker has no further use for it */
    workerScope.postMessage({ id, samples }, [samples.buffer])
  } catch (error) {
    workerScope.postMessage({ id, error: String(error) }, [])
  }
})
