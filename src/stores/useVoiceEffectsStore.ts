import type { Take } from '@/components/song-analyser/useVoiceRecorder'
import {
  DEFAULT_AMOUNT,
  type EffectSettings,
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

  const settings = computed<EffectSettings>(() => ({
    effect: effect.value,
    amount: amount.value,
    isAutotuneOn: isAutotuneOn.value,
  }))

  function setTake(newTake: Take) {
    take.value = newTake
  }

  function clear() {
    take.value = null
  }

  return { take, effect, amount, isAutotuneOn, settings, setTake, clear }
})
