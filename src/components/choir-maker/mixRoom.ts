import { createRoomGraph } from '@/components/voice-effects/renderEffect'
import {
  DEFAULT_AMOUNT,
  type EffectSettings,
} from '@/components/voice-effects/voiceEffects'

import { glideTo } from './trackVoices'

/* The room all the tracks sing in, and how much of it is heard */
export type MixRoomSettings = Pick<EffectSettings, 'room' | 'roomAmount'>

export const DEFAULT_MIX_ROOM: Readonly<MixRoomSettings> = {
  room: 'none',
  roomAmount: DEFAULT_AMOUNT,
}

/* Long enough for a room to fade to nothing before it is unplugged */
const UNPLUG_DELAY_MS = 50

/* How long the room rings on after the last sound */
export function roomTailSeconds({ room, roomAmount }: MixRoomSettings): number {
  return room === 'none' ? 0 : createRoomGraph(room, roomAmount).tailSeconds
}

export type MixRoom = {
  /* Connect the tracks here */
  input: AudioNode
  /* Fades over to another room, or to none */
  setRoom: (settings: MixRoomSettings) => void
  /* What the room is turned down by: it can add to the loudest moments */
  setGain: (gain: number) => void
  /* Fades out, ringing and all */
  stop: () => void
}

/* The room the tracks play through while they are heard live. The download
 * renders the same one with renderRoom. */
export function createMixRoom(
  context: AudioContext,
  output: AudioNode,
  settings: MixRoomSettings,
  gain: number,
): MixRoom {
  const input = context.createGain()
  const level = context.createGain()
  level.gain.value = gain
  level.connect(output)

  function plugIn({ room, roomAmount }: MixRoomSettings) {
    const entrance = context.createGain()
    const exit = context.createGain()
    if (room === 'none') entrance.connect(exit)
    else createRoomGraph(room, roomAmount).connect(context, entrance, exit)
    input.connect(entrance)
    exit.connect(level)

    return { entrance, exit }
  }

  let current = plugIn(settings)

  return {
    input,
    setRoom(newSettings) {
      const previous = current
      current = plugIn(newSettings)
      current.exit.gain.value = 0
      glideTo(context, current.exit.gain, 1)
      glideTo(context, previous.exit.gain, 0)
      setTimeout(() => {
        input.disconnect(previous.entrance)
        previous.exit.disconnect()
      }, UNPLUG_DELAY_MS)
    },
    setGain: (newGain) => glideTo(context, level.gain, newGain),
    stop: () => glideTo(context, level.gain, 0),
  }
}
