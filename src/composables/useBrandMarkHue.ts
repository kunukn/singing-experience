import type { ProgramIconHue } from '@/components/icons/program/programIconHue'

/* The brand mark's tint: green when the mic is allowed, red when it is blocked */
export function useBrandMarkHue() {
  const { state: micPermission, refreshState } = useMicrophonePermission()

  const hue = computed<ProgramIconHue>(() => {
    if (micPermission.value === 'granted') return 'green'
    if (micPermission.value === 'denied') return 'red'

    return 'surface'
  })

  return { hue, refreshHue: refreshState }
}
