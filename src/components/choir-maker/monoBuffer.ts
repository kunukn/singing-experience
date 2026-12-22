/* Samples made in the pitch worker, ready to play. Recorded takes are mono. */
export function createMonoBuffer(
  samples: Float32Array,
  sampleRate: number,
): AudioBuffer {
  const buffer = new AudioBuffer({ length: samples.length, sampleRate })
  /* The worker's samples are never in shared memory, which is all the wider
   * type leaves open */
  buffer.copyToChannel(samples as Float32Array<ArrayBuffer>, 0)

  return buffer
}
