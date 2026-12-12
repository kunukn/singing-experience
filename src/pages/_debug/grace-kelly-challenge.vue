<route lang="json">
{
  "meta": {
    "fullWidth": true,
    "debugDescription": "Sing live with a simulated singer that follows the melody, set by how many notes it gets right."
  }
}
</route>

<script setup lang="ts"></script>

<template>
  <div data-page="grace-kelly-test" class="p-0">
    <ProgramHeader programKey="graceKelly" titleSuffix="(Test)" class="mb-2" />
    <GraceKellyTestPage />
  </div>
</template>
