<script setup lang="ts">
import {
  createUploadedTake,
  type UploadErrorKey,
} from '@/components/song-analyser/uploadedTake'
import { useVoiceRecorder } from '@/components/song-analyser/useVoiceRecorder'

import { useEffectRender } from './useEffectRender'
import VoiceEffectsDisplay from './VoiceEffectsDisplay.vue'

const store = useVoiceEffectsStore()
const { take, effect, amount, isAutotuneOn, settings } = storeToRefs(store)
const recorder = useVoiceRecorder({ onTake: store.setTake })
const { rendered, isRendering, hasFailed } = useEffectRender(take, settings)

const isOpeningFile = ref(false)
const uploadErrorKey = ref<UploadErrorKey | null>(null)

/* Recording again replaces the take without asking, as in the Song Analyser:
 * most takes are quick tries. */
async function handleRecord() {
  uploadErrorKey.value = null
  store.clear()
  await recorder.start()
}

/* A file that can't be used leaves the current take alone. A recording
 * started while the file was checked wins. */
async function handleUpload(file: File) {
  uploadErrorKey.value = null
  isOpeningFile.value = true
  const result = await createUploadedTake(file)
  isOpeningFile.value = false

  if ('errorKey' in result) {
    uploadErrorKey.value = result.errorKey

    return
  }

  if (recorder.status.value === 'idle') store.setTake(result.take)
}
</script>

<template>
  <VoiceEffectsDisplay
    v-model:effect="effect"
    v-model:amount="amount"
    v-model:isAutotuneOn="isAutotuneOn"
    :status="recorder.status.value"
    :elapsedMs="recorder.elapsedMs.value"
    :take="take"
    :errorKey="uploadErrorKey ?? recorder.errorKey.value"
    :isOpeningFile="isOpeningFile"
    :liveStream="recorder.liveStream.value"
    :rendered="rendered"
    :isRendering="isRendering"
    :hasRenderFailed="hasFailed"
    @record="handleRecord"
    @stop="recorder.stop()"
    @upload="handleUpload"
    @clear="store.clear()"
  />
</template>
