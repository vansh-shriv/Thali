const LONGEST_SIDE = 1280;
export type PreparedPhoto = { type: 'image/jpeg'; data: string };

/**
 * Shrinks a photo before it leaves the phone. Redrawing it also drops the location and camera details that phones store
 * inside pictures.
 */
export async function preparePhoto(photo: Blob): Promise<PreparedPhoto> {
  const bitmap = await createImageBitmap(photo, { imageOrientation: 'from-image' }).catch(() => {
    throw new Error('That photo could not be opened here. Try another one.');
  });
  const scale = Math.min(1, LONGEST_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const context = canvas.getContext('2d')!;
  context.fillStyle = '#fff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return { type: 'image/jpeg', data: canvas.toDataURL('image/jpeg', 0.82).split(',')[1] };
}
