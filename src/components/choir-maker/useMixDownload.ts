import {
  compressTake,
  estimateSmallFileBytes,
} from '@/components/song-analyser/compressTake'
import { takeFileName } from '@/components/song-analyser/recorderFormat'
import { useRecordingBitDepth } from '@/components/song-analyser/recordingQuality'
import { encodeWav } from '@/components/song-analyser/wavEncoder'
import { limitPeak, renderRoom } from '@/components/voice-effects/renderEffect'

import { mixEndMs, mixDown, MIX_SAMPLE_RATE, type MixTrack } from './mixDown'
import { type MixRoomSettings, roomTailSeconds } from './mixRoom'

export type MixFormat = 'wav' | 'small'

/* Safari reads the file after the click returns, so its URL lives a while */
const REVOKE_DELAY_MS = 60_000

function saveBlob(blob: Blob) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = takeFileName(blob.type, new Date(), 'choir')
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), REVOKE_DELAY_MS)
}

/* The tracks in their room, as loud as they are played */
async function renderMix(
  tracks: readonly MixTrack[],
  { room, roomAmount }: MixRoomSettings,
): Promise<Float32Array> {
  const samples = mixDown(tracks)
  if (room === 'none') return samples

  return limitPeak(
    await renderRoom(
      { samples, sampleRate: MIX_SAMPLE_RATE },
      room,
      roomAmount,
    ),
  )
}

/* Saves the switched-on tracks as one file, sounding as they do when played */
export function useMixDownload(
  tracks: () => readonly (MixTrack | null)[],
  room: () => MixRoomSettings,
) {
  const isMaking = ref(false)
  const hasFailed = ref(false)
  const bitDepth = useRecordingBitDepth()

  const audibleTracks = computed(() =>
    tracks().filter(
      (track) => track !== null && track.isOn && track.volume > 0,
    ),
  ) as ComputedRef<MixTrack[]>
  const canDownload = computed(() => audibleTracks.value.length > 0)
  const seconds = computed(
    () => mixEndMs(audibleTracks.value) / 1000 + roomTailSeconds(room()),
  )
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
        await renderMix(audibleTracks.value, room()),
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
