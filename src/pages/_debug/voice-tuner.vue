<route lang="json">
{
  "meta": {
    "debugDescription": "Voice Tuner with one or two simulated singers, set by note, octave, cents and clarity."
  }
}
</route>

<script setup lang="ts"></script>

<template>
  <div data-page="voice-tuner-test">
    <ProgramHeader programKey="voiceTuner" titleSuffix="(Test)" class="mb-4" />
    <VoiceTunerTestPage />
  </div>
</template>
