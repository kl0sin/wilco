import { POSTER_MAX_BYTES, attachmentPath, type AttachmentLook } from '@wilco/contracts';

const WIDTH = 512;

/** The first frame of a video, from the local file the uploader just sent. */
function firstFrame(file: File): Promise<HTMLCanvasElement> {
  return new Promise((resolve, reject) => {
    const video = document.createElement('video');
    const url = URL.createObjectURL(file);
    const done = (canvas: HTMLCanvasElement | null) => {
      URL.revokeObjectURL(url);
      if (canvas) resolve(canvas);
      else reject(new Error('no frame'));
    };
    video.muted = true;
    video.preload = 'auto';
    video.onloadeddata = () => (video.currentTime = Math.min(0.1, video.duration / 2 || 0));
    video.onseeked = () => {
      const canvas = document.createElement('canvas');
      const scale = Math.min(1, WIDTH / (video.videoWidth || WIDTH));
      canvas.width = Math.round(video.videoWidth * scale);
      canvas.height = Math.round(video.videoHeight * scale);
      canvas.getContext('2d')?.drawImage(video, 0, 0, canvas.width, canvas.height);
      done(canvas.width && canvas.height ? canvas : null);
    };
    video.onerror = () => done(null);
    video.src = url;
  });
}

async function pageOne(file: File): Promise<HTMLCanvasElement> {
  const { openPdf, drawPage } = await import('./pdf');
  const pdf = await openPdf(await file.arrayBuffer());
  try {
    return await drawPage(pdf, 1, WIDTH);
  } finally {
    void pdf.loadingTask.destroy();
  }
}

/** After a PDF or a video upload, the uploader's browser draws its poster (page one by pdf.js, or the first frame) and puts it (attachments design, "Routes"). Answers whether it was taken; any failure leaves the glyph tile and says nothing. */
export async function postPoster(file: File, id: string, look: AttachmentLook): Promise<boolean> {
  try {
    const canvas = look === 'pdf' ? await pageOne(file) : await firstFrame(file);
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, 'image/jpeg', 0.85),
    );
    if (!blob || blob.size > POSTER_MAX_BYTES) return false;
    const answer = await fetch(`${attachmentPath(id)}/poster`, {
      method: 'PUT',
      headers: { 'content-type': 'image/jpeg' },
      body: blob,
    });
    return answer.ok;
  } catch {
    return false;
  }
}
