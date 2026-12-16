/* A plain tone, as a 16-bit mono WAV; with several notes, a tune that changes
 * note every second */
export function createToneWav(seconds: number, notesHz = [440]): Buffer {
  const sampleRate = 8000
  const sampleCount = seconds * sampleRate
  const dataBytes = sampleCount * 2
  const wav = Buffer.alloc(44 + dataBytes)
  wav.write('RIFF', 0)
  wav.writeUInt32LE(36 + dataBytes, 4)
  wav.write('WAVE', 8)
  wav.write('fmt ', 12)
  wav.writeUInt32LE(16, 16) // fmt chunk size
  wav.writeUInt16LE(1, 20) // PCM
  wav.writeUInt16LE(1, 22) // mono
  wav.writeUInt32LE(sampleRate, 24)
  wav.writeUInt32LE(sampleRate * 2, 28) // bytes per second
  wav.writeUInt16LE(2, 32) // bytes per frame
  wav.writeUInt16LE(16, 34) // bits per sample
  wav.write('data', 36)
  wav.writeUInt32LE(dataBytes, 40)
  let phase = 0
  for (let i = 0; i < sampleCount; i++) {
    const second = Math.floor(i / sampleRate)
    phase += (2 * Math.PI * notesHz[second % notesHz.length]) / sampleRate
    const sample = Math.sin(phase) * 0.5 // half scale
    wav.writeInt16LE(Math.round(sample * 32767), 44 + i * 2)
  }

  return wav
}
