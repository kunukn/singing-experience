import {
  runPitchJob,
  transferablesOf,
  type PitchJob,
  type PitchJobResult,
} from './pitchJob'

export type PitchJobRequest = { id: number; job: PitchJob }
export type PitchJobResponse =
  | { id: number; result: PitchJobResult }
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
    const result = runPitchJob(job)
    /* Handed over, not copied: the worker has no further use for it */
    workerScope.postMessage({ id, result }, transferablesOf(result))
  } catch (error) {
    workerScope.postMessage({ id, error: String(error) }, [])
  }
})
