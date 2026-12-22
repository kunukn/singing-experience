import type { Layer } from './layers'
import { useLayersPlayback } from './useLayersPlayback'
import { useLayerSounds } from './useLayerSounds'

export type LayersPlayer = ReturnType<typeof useLayersPlayer>

/* Everything done with recorded tracks: reading them and playing them. Apart
 * from recording, so the test page needs no microphone. */
export function useLayersPlayer(layers: () => readonly (Layer | null)[]) {
  const layerSounds = useLayerSounds(layers)
  const playback = useLayersPlayback(() => layerSounds.tracks.value)

  return { ...layerSounds, ...playback }
}
