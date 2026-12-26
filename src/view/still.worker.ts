/** Packt ein Zeitrafferbild als JPEG. Im Spiel selbst staende das Bild dafuer 40 ms still. */
self.onmessage = async ({ data }: MessageEvent<ImageBitmap>) => {
  const canvas = new OffscreenCanvas(data.width, data.height);
  canvas.getContext('2d')!.drawImage(data, 0, 0);
  data.close();
  self.postMessage(await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.85 }).catch(() => null));
  self.close();
};
