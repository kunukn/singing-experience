import {
  compressTake,
  estimateSmallFileBytes,
} from '@/components/song-analyser/compressTake'
import { takeFileName } from '@/components/song-analyser/recorderFormat'
import { useRecordingBitDepth } from '@/components/song-analyser/recordingQuality'
import { encodeWav } from '@/components/song-analyser/wavEncoder'

import {
  mixEndMs,
  mixLayers,
  MIX_SAMPLE_RATE,
  type MixTrack,
} from './mixLayers'

export type MixFormat = 'wav' | 'small'

/* Safari reads the file after the click returns, so its URL lives a while */
const REVOKE_DELAY_MS = 60_000

function saveBlob(blob: Blob) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = takeFileName(blob.type, new Date(), 'layers')
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), REVOKE_DELAY_MS)
}

/* Saves the switched-on tracks as one file, sounding as they do when played */
export function useMixDownload(tracks: () => readonly (MixTrack | null)[]) {
  const isMaking = ref(false)
  const hasFailed = ref(false)
  const bitDepth = useRecordingBitDepth()

  const audibleTracks = computed(() =>
    tracks().filter(
      (track) => track !== null && track.isOn && track.volume > 0,
    ),
  ) as ComputedRef<MixTrack[]>
  const canDownload = computed(() => audibleTracks.value.length > 0)
  const seconds = computed(() => mixEndMs(audibleTracks.value) / 1000)
  const sizes = computed(() => ({
    wav: seconds.value * MIX_SAMPLE_RATE * (bitDepth.value / 8),
    small: estimateSmallFileBytes(seconds.value),
  }))

  async function download(format: MixFormat) {
    if (isMaking.value || !canDownload.value) return

    isMaking.value = true
    hasFailed.value = false
    try {
      const wav = encodeWav(
        mixLayers(audibleTracks.value),
        MIX_SAMPLE_RATE,
        bitDepth.value,
      )
      saveBlob(format === 'wav' ? wav : await compressTake(wav))
    } catch {
      hasFailed.value = true
    } finally {
      isMaking.value = false
    }
  }

  return { isMaking, hasFailed, canDownload, sizes, download }
}
