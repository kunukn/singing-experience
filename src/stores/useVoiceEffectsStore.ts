import type { Take } from '@/components/song-analyser/useVoiceRecorder'
import {
  DEFAULT_AMOUNT,
  type EffectSettings,
  type TrimWindow,
  type VoiceEffect,
} from '@/components/voice-effects/voiceEffects'

/*
 * Voice Effects' one take and the effect on it. In memory only, so it
 * survives moving around the app but not a reload. Shallow because a Blob has
 * nothing to gain from a deep proxy.
 */
export const useVoiceEffectsStore = defineStore('voiceEffects', () => {
  const take = shallowRef<Take | null>(null)
  const effect = ref<VoiceEffect>('echo')
  const amount = ref(DEFAULT_AMOUNT)
  const isAutotuneOn = ref(false)
  /* Belongs to one take: a new take starts whole. */
  const trim = shallowRef<TrimWindow | null>(null)

  const settings = computed<EffectSettings>(() => ({
    effect: effect.value,
    amount: amount.value,
    isAutotuneOn: isAutotuneOn.value,
    trim: trim.value,
  }))

  function setTake(newTake: Take) {
    take.value = newTake
    trim.value = null
  }

  function clear() {
    take.value = null
    trim.value = null
  }

  return {
    take,
    effect,
    amount,
    isAutotuneOn,
    trim,
    settings,
    setTake,
    clear,
  }
})
