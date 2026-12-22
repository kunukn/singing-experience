import { SPEED_AS_SUNG } from '@/components/voice-effects/voiceEffects'

import type { MixRoomSettings } from './mixRoom'
import type { Track } from './tracks'
import { useTracksAtSpeed } from './useTracksAtSpeed'
import { useTracksPlayback } from './useTracksPlayback'
import { useTrackSounds } from './useTrackSounds'

export type TracksPlayer = ReturnType<typeof useTracksPlayer>

/* Everything done with recorded tracks: reading them and playing them. Apart
 * from recording, so the test page needs no microphone. */
export function useTracksPlayer(
  tracks: () => readonly (Track | null)[],
  room: () => MixRoomSettings,
  /* Percent of the speed sung */
  speed: () => number,
) {
  const trackSounds = useTrackSounds(tracks)
  const tracksAtSpeed = useTracksAtSpeed(
    () => trackSounds.mixTracks.value,
    () => speed() / SPEED_AS_SUNG,
  )
  const playback = useTracksPlayback(
    () => trackSounds.mixTracks.value,
    room,
    () => tracksAtSpeed.played.value,
  )

  return { ...trackSounds, ...tracksAtSpeed, ...playback }
}
