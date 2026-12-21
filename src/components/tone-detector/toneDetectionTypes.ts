import type { DetectionControls } from '@/composables/detectionTypes'
import type { NoteInfo } from '@/utils/noteUtils'

export type DetectedTone = NoteInfo & {
  isClean: boolean
}

export type ToneDetectionResult = DetectionControls & {
  detectedTones: Readonly<Ref<readonly DetectedTone[]>>
}
