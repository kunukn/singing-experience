import type { Track } from './tracks'
import { useTracksPlayback } from './useTracksPlayback'
import { useTrackSounds } from './useTrackSounds'

export type TracksPlayer = ReturnType<typeof useTracksPlayer>

/* Everything done with recorded tracks: reading them and playing them. Apart
 * from recording, so the test page needs no microphone. */
export function useTracksPlayer(tracks: () => readonly (Track | null)[]) {
  const trackSounds = useTrackSounds(tracks)
  const playback = useTracksPlayback(() => trackSounds.mixTracks.value)

  return { ...trackSounds, ...playback }
}
