import type {
  PitchTrack,
  TakeSource,
} from '@/components/song-analyser/pitchTrack'

import type { RetuneOptions } from './autotune'
import { runPitchJob, type PitchJob, type PitchJobResult } from './pitchJob'
import type { SemitoneCurve } from './pitchShift'
import type { PitchJobRequest, PitchJobResponse } from './pitchWorker'

type PendingJob = {
  job: PitchJob
  resolve: (result: PitchJobResult) => void
  reject: (error: Error) => void
}

let worker: Worker | null = null
/* Set once a worker has failed to start: from then on jobs run on the page */
let isWorkerUnavailable = false
let nextId = 0
const pendingJobs = new Map<number, PendingJob>()

function handleResponse({ data }: MessageEvent<PitchJobResponse>) {
  const pending = pendingJobs.get(data.id)
  if (!pending) return

  pendingJobs.delete(data.id)
  if ('error' in data) pending.reject(new Error(data.error))
  else pending.resolve(data.result)
}

/* The script didn't load or crashed: finish what was sent on the page, so the
 * singer still gets the effect, only with the page stalling while it runs. */
function handleWorkerFailure() {
  isWorkerUnavailable = true
  worker?.terminate()
  worker = null
  for (const [id, pending] of pendingJobs) {
    pendingJobs.delete(id)
    runOnPage(pending.job).then(pending.resolve, pending.reject)
  }
}

function runOnPage(job: PitchJob): Promise<PitchJobResult> {
  try {
    return Promise.resolve(runPitchJob(job))
  } catch (error) {
    return Promise.reject(
      error instanceof Error ? error : new Error(String(error)),
    )
  }
}

function startWorker(): Worker | null {
  if (worker) return worker
  if (isWorkerUnavailable || typeof Worker === 'undefined') return null

  try {
    worker = new Worker(new URL('./pitchWorker.ts', import.meta.url), {
      type: 'module',
    })
  } catch {
    isWorkerUnavailable = true

    return null
  }
  worker.addEventListener('message', handleResponse)
  worker.addEventListener('error', handleWorkerFailure)

  return worker
}

/*
 * Runs pitch work in a worker, off the page's own thread, so the page keeps
 * responding through a long take. The take is copied in, not handed over: the
 * page keeps its decoded copy for the next effect.
 */
function runPitchJobOffPage(job: PitchJob): Promise<PitchJobResult> {
  const activeWorker = startWorker()
  if (!activeWorker) return runOnPage(job)

  const id = nextId++

  return new Promise((resolve, reject) => {
    pendingJobs.set(id, { job, resolve, reject })
    /* Nothing handed over: the take is copied */
    activeWorker.postMessage({ id, job } satisfies PitchJobRequest, [])
  })
}

/* Each job kind has one kind of result: see runPitchJob */
export function shiftPitchOffPage(
  source: TakeSource,
  shift: number | SemitoneCurve,
): Promise<Float32Array> {
  return runPitchJobOffPage({
    kind: 'shift',
    source,
    shift,
  }) as Promise<Float32Array>
}

/* `speed` as a fraction: 0.5 is half speed */
export function stretchTimeOffPage(
  source: TakeSource,
  speed: number,
): Promise<Float32Array> {
  return runPitchJobOffPage({
    kind: 'stretch',
    source,
    speed,
  }) as Promise<Float32Array>
}

export function findPitchTrackOffPage(
  trackSource: TakeSource,
): Promise<PitchTrack> {
  return runPitchJobOffPage({
    kind: 'track',
    trackSource,
  }) as Promise<PitchTrack>
}

export function retuneOffPage(
  source: TakeSource,
  track: PitchTrack,
  options: RetuneOptions,
): Promise<Float32Array> {
  return runPitchJobOffPage({
    kind: 'retune',
    source,
    track,
    options,
  }) as Promise<Float32Array>
}
