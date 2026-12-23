import { createUuid, resolveAppUrl } from '@nocobase/app-client';
import { useCallback, useEffect, useRef, useState } from 'react';

import {
  clockOffset,
  mayResend,
  onServerTime,
  operationKey,
  sampleClock,
} from '#lib/server-clock';
import { recordPath, type CommentFile } from './model.js';

/** Items of one comment (server: `MAX_COMMENT_FILES`). */
export const MAX_ITEMS = 10;
const MAX_VIDEO_BYTES = 100 * 1024 * 1024;
/** The long edge of a picture sent: the writing on a delivery note stays readable. */
const MAX_EDGE = 2000;
const THUMB_EDGE = 360;

export const VIDEO_EXTENSIONS = ['mp4', 'mov', 'webm'];
export const FILE_ACCEPT =
  '.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.odt,.ods,.odp,.rtf,.txt,.csv,.zip,.7z,.rar,.eml,.msg,.png,.jpg,.jpeg,.gif,.webp,.bmp,.tif,.tiff,.heic,.heif,.mp4,.mov,.webm';
export const MEDIA_ACCEPT = 'image/*,video/mp4,video/quicktime,video/webm';

export const extensionOf = (name: string): string => {
  const dot = name.lastIndexOf('.');
  return dot > 0 ? name.slice(dot + 1).toLowerCase() : '';
};

export type UploadError =
  | 'HEIC_UNREADABLE'
  | 'FILE_TOO_LARGE'
  | 'FILE_TYPE_NOT_ALLOWED'
  | 'TOO_MANY_PENDING'
  | 'FAILED';

export interface UploadItem {
  readonly key: string;
  readonly name: string;
  readonly kind: CommentFile['kind'];
  /** A local picture of an image or video while it goes. */
  readonly preview: string | null;
  readonly state: 'sending' | 'done' | 'failed';
  readonly percent: number;
  readonly error?: UploadError;
  /** The largest size in MB, with `FILE_TOO_LARGE`. */
  readonly limit?: number;
  /** The stored file, once sent. */
  readonly file?: CommentFile;
}

interface Prepared {
  readonly blob: File;
  readonly thumb: Blob | null;
  readonly width?: number;
  readonly height?: number;
  readonly duration?: number;
}

const IMAGE_EXTENSIONS = [
  'png',
  'jpg',
  'jpeg',
  'gif',
  'webp',
  'bmp',
  'heic',
  'heif',
];

export function kindOfName(name: string): CommentFile['kind'] {
  const ext = extensionOf(name);
  if (IMAGE_EXTENSIONS.includes(ext)) return 'image';
  return VIDEO_EXTENSIONS.includes(ext) ? 'video' : 'file';
}

function draw(
  source: CanvasImageSource,
  width: number,
  height: number,
  edge: number,
  quality: number,
): Promise<{ blob: Blob | null; width: number; height: number }> {
  const scale = Math.min(1, edge / Math.max(width, height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const context = canvas.getContext('2d');
  if (!context)
    return Promise.resolve({
      blob: null,
      width: canvas.width,
      height: canvas.height,
    });
  // A transparent picture turned to JPEG stands on white, not black.
  context.fillStyle = 'white';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(source, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve) =>
    canvas.toBlob(
      (blob) => resolve({ blob, width: canvas.width, height: canvas.height }),
      'image/jpeg',
      quality,
    ),
  );
}

async function prepareImage(file: File): Promise<Prepared> {
  const ext = extensionOf(file.name);
  const heic = ext === 'heic' || ext === 'heif';
  let bitmap: ImageBitmap;
  try {
    // `from-image` turns the picture as the camera held it.
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    // Most browsers cannot read HEIC: say so rather than send a picture nobody can open.
    if (heic) throw new Error('HEIC_UNREADABLE');
    return { blob: file, thumb: null };
  }
  try {
    const { width, height } = bitmap;
    const thumb = await draw(bitmap, width, height, THUMB_EDGE, 0.75);
    // A small picture, and a moving one, go as they are.
    if (!heic && (ext === 'gif' || Math.max(width, height) <= MAX_EDGE))
      return { blob: file, thumb: thumb.blob, width, height };
    const sized = await draw(bitmap, width, height, MAX_EDGE, 0.85);
    if (!sized.blob) {
      if (heic) throw new Error('HEIC_UNREADABLE');
      return { blob: file, thumb: thumb.blob, width, height };
    }
    return {
      blob: new File([sized.blob], file.name.replace(/\.[^.]+$/u, '.jpg'), {
        type: 'image/jpeg',
      }),
      thumb: thumb.blob,
      width: sized.width,
      height: sized.height,
    };
  } finally {
    bitmap.close();
  }
}

/** The first frame as its picture, and how long the video runs; neither when this browser cannot read it. */
function prepareVideo(file: File): Promise<Prepared> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const video = document.createElement('video');
    let settled = false;
    const finish = (result: Prepared) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      URL.revokeObjectURL(url);
      resolve(result);
    };
    const timer = setTimeout(() => finish({ blob: file, thumb: null }), 8000);
    video.muted = true;
    video.playsInline = true;
    video.preload = 'auto';
    video.onerror = () => finish({ blob: file, thumb: null });
    video.onloadeddata = () => {
      video.currentTime = Math.min(0.1, video.duration || 0);
    };
    video.onseeked = () => {
      const duration = Number.isFinite(video.duration)
        ? Math.max(1, Math.round(video.duration))
        : undefined;
      void draw(
        video,
        video.videoWidth,
        video.videoHeight,
        THUMB_EDGE,
        0.75,
      ).then((frame) =>
        finish({
          blob: file,
          thumb: video.videoWidth ? frame.blob : null,
          width: video.videoWidth || undefined,
          height: video.videoHeight || undefined,
          duration,
        }),
      );
    };
    video.src = url;
  });
}

/** `post`, on the server's clock: the key moved there, and sent once more when it was refused for its time. */
async function post(
  url: string,
  body: FormData,
  key: string | null,
  onProgress: ((percent: number) => void) | null,
  signal: AbortSignal,
): Promise<{ status: number; body: unknown }> {
  const used = clockOffset();
  const answer = await postOnce(
    url,
    body,
    key && onServerTime(key),
    onProgress,
    signal,
  );
  const reason = (answer.body as { error?: { reason?: string } } | null)?.error
    ?.reason;
  if (!key || !mayResend(reason ?? '', used)) return answer;
  return postOnce(url, body, operationKey(), onProgress, signal);
}

/** One multipart POST with its progress, which `fetch` cannot tell. */
function postOnce(
  url: string,
  body: FormData,
  key: string | null,
  onProgress: ((percent: number) => void) | null,
  signal: AbortSignal,
): Promise<{ status: number; body: unknown }> {
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open('POST', url);
    request.withCredentials = true;
    request.setRequestHeader('Accept', 'application/json');
    if (key) request.setRequestHeader('Idempotency-Key', key);
    if (onProgress)
      request.upload.onprogress = (event) => {
        if (event.lengthComputable)
          onProgress(
            Math.min(99, Math.round((event.loaded / event.total) * 100)),
          );
      };
    const sentAt = Date.now();
    request.onload = () => {
      sampleClock(request.getResponseHeader('date'), sentAt);
      let parsed: unknown = null;
      try {
        parsed = JSON.parse(request.responseText) as unknown;
      } catch {
        // A proxy's page, not ours.
      }
      resolve({ status: request.status, body: parsed });
    };
    request.onerror = () => reject(new Error('FAILED'));
    request.onabort = () => reject(new Error('ABORTED'));
    signal.addEventListener('abort', () => request.abort());
    request.send(body);
  });
}

interface Source {
  readonly file: File;
  /** One operation key per file: sending it again after a lost answer stores it once. */
  readonly key: string;
  readonly controller: AbortController;
}

/**
 * The files waiting to go with a comment: each sent on its own with its progress, failed ones sent again one by one.
 * `restored` are files a kept draft had already sent.
 */
export function useCommentUploads(
  type: string,
  recordId: string,
  restored: () => readonly CommentFile[],
) {
  const [items, setItems] = useState<readonly UploadItem[]>(() =>
    restored().map((file) => ({
      key: file.id,
      name: file.filename,
      kind: file.kind,
      preview: file.thumbUrl,
      state: 'done' as const,
      percent: 100,
      file,
    })),
  );
  const sources = useRef(new Map<string, Source>());
  const previews = useRef(new Set<string>());
  const count = useRef(items.length);
  useEffect(() => {
    count.current = items.length;
  }, [items.length]);
  const base = resolveAppUrl(`/api/${recordPath(type, recordId)}/commentFiles`);

  const patch = useCallback((key: string, value: Partial<UploadItem>) => {
    setItems((current) =>
      current.map((item) => (item.key === key ? { ...item, ...value } : item)),
    );
  }, []);

  const send = useCallback(
    async (key: string): Promise<void> => {
      const source = sources.current.get(key);
      if (!source) return;
      patch(key, { state: 'sending', percent: 0, error: undefined });
      const signal = source.controller.signal;
      try {
        const kind = kindOfName(source.file.name);
        if (kind === 'video' && source.file.size > MAX_VIDEO_BYTES) {
          patch(key, { state: 'failed', error: 'FILE_TOO_LARGE', limit: 100 });
          return;
        }
        const prepared =
          kind === 'image'
            ? await prepareImage(source.file)
            : kind === 'video'
              ? await prepareVideo(source.file)
              : { blob: source.file, thumb: null as Blob | null };
        const body = new FormData();
        for (const name of ['width', 'height', 'duration'] as const) {
          const value = prepared[name];
          if (value) body.append(name, String(value));
        }
        body.append('file', prepared.blob);
        const answer = await post(
          base,
          body,
          source.key,
          (percent) => patch(key, { percent }),
          signal,
        );
        const result = answer.body as {
          data?: CommentFile;
          error?: {
            reason?: string;
            metadata?: { maxFileSizeMb?: string };
          };
        } | null;
        if (answer.status >= 300 || !result?.data) {
          const reason = result?.error?.reason;
          patch(key, {
            state: 'failed',
            error:
              reason === 'FILE_TOO_LARGE' || reason === 'BODY_TOO_LARGE'
                ? 'FILE_TOO_LARGE'
                : reason === 'FILE_TYPE_NOT_ALLOWED' ||
                    reason === 'TOO_MANY_PENDING'
                  ? reason
                  : 'FAILED',
            limit: Number(result?.error?.metadata?.maxFileSizeMb) || undefined,
          });
          return;
        }
        let stored = result.data;
        if (prepared.thumb) {
          const small = new FormData();
          small.append('file', prepared.thumb, 'thumb.jpg');
          const thumbed = await post(
            `${base}/${encodeURIComponent(stored.id)}/thumbnail`,
            small,
            null,
            null,
            signal,
          ).catch(() => null);
          const data = (thumbed?.body as { data?: CommentFile } | null)?.data;
          // Without its small picture the file is still sent; lists then show the file itself.
          if (data) stored = data;
        }
        patch(key, { state: 'done', percent: 100, file: stored });
      } catch (error) {
        if (signal.aborted) return;
        patch(key, {
          state: 'failed',
          error:
            error instanceof Error && error.message === 'HEIC_UNREADABLE'
              ? 'HEIC_UNREADABLE'
              : 'FAILED',
        });
      }
    },
    [base, patch],
  );

  /** Adds files up to the limit; answers how many did not fit. */
  const add = useCallback(
    (files: readonly File[]): number => {
      const room = Math.max(0, MAX_ITEMS - count.current);
      const taken = files.slice(0, room);
      count.current += taken.length;
      const made = taken.map((file) => {
        const key = createUuid();
        sources.current.set(key, {
          file,
          key: operationKey(),
          controller: new AbortController(),
        });
        const kind = kindOfName(file.name);
        const preview = kind === 'file' ? null : URL.createObjectURL(file);
        if (preview) previews.current.add(preview);
        return {
          key,
          name: file.name,
          kind,
          preview,
          state: 'sending' as const,
          percent: 0,
        };
      });
      setItems((current) => [...current, ...made]);
      for (const item of made) void send(item.key);
      return files.length - taken.length;
    },
    [send],
  );

  const remove = useCallback(
    (key: string) => {
      const item = items.find((entry) => entry.key === key);
      sources.current.get(key)?.controller.abort();
      sources.current.delete(key);
      setItems((current) => current.filter((entry) => entry.key !== key));
      if (item?.file)
        void fetch(`${base}/${encodeURIComponent(item.file.id)}`, {
          method: 'DELETE',
          credentials: 'include',
        }).catch(() => undefined);
    },
    [base, items],
  );

  /** After the comment took them. */
  const clear = useCallback(() => {
    sources.current.clear();
    for (const url of previews.current) URL.revokeObjectURL(url);
    previews.current.clear();
    count.current = 0;
    setItems([]);
  }, []);

  return { items, add, remove, retry: send, clear };
}
