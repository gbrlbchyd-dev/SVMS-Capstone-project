/**
 * Downscales an uploaded student profile image into a centered square 96x96 WebP/JPEG
 * thumbnail (< 15 KB) before uploading so table rows stay fast to fetch and paint.
 */
export async function resizeStudentPhotoThumbnail(
  file: File,
  targetSize = 96,
  maxBytes = 15 * 1024,
): Promise<File> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("Could not read selected image file."));
      el.src = objectUrl;
    });

    const srcW = img.naturalWidth || 1;
    const srcH = img.naturalHeight || 1;
    const cropSize = Math.min(srcW, srcH);
    const cropX = Math.max(0, Math.floor((srcW - cropSize) / 2));
    const cropY = Math.max(0, Math.floor((srcH - cropSize) / 2));

    const canvas = document.createElement("canvas");
    canvas.width = targetSize;
    canvas.height = targetSize;
    const ctx = canvas.getContext("2d");
    if (!ctx) return file;

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(img, cropX, cropY, cropSize, cropSize, 0, 0, targetSize, targetSize);

    const encode = (mime: string, quality: number) =>
      new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, mime, quality));

    const qualities = [0.84, 0.72, 0.6, 0.48];
    let bestBlob: Blob | null = null;
    for (const mime of ["image/webp", "image/jpeg"]) {
      for (const q of qualities) {
        const candidate = await encode(mime, q);
        if (!candidate) continue;
        if (!bestBlob || candidate.size < bestBlob.size) {
          bestBlob = candidate;
        }
        if (candidate.size <= maxBytes) {
          const ext = mime === "image/webp" ? "webp" : "jpg";
          const baseName = file.name.replace(/\.[^.]+$/, "") || "student-photo";
          return new File([candidate], `${baseName}-96.${ext}`, { type: mime });
        }
      }
    }

    if (bestBlob && bestBlob.size < file.size) {
      const ext = bestBlob.type === "image/webp" ? "webp" : "jpg";
      const baseName = file.name.replace(/\.[^.]+$/, "") || "student-photo";
      return new File([bestBlob], `${baseName}-96.${ext}`, { type: bestBlob.type });
    }
    return file;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
