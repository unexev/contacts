import { manipulateAsync, SaveFormat } from 'expo-image-manipulator';
import { PHOTO_MAX_BYTES } from './photoApi';

const MAX_SIDE = 1600;
const QUALITY_STEPS = [0.8, 0.65, 0.5, 0.4];
const SIDE_STEPS = [MAX_SIDE, 1200, 900];

export interface PreparedPhoto { uri: string; name: string; type: string; file?: Blob }

/** Photos taken with a phone camera are several MB: shrink and re-encode as JPEG until it fits the server limit. */
export async function preparePhoto(uri: string): Promise<PreparedPhoto> {
  const base = await manipulateAsync(uri, []);
  const longest = Math.max(base.width, base.height);
  for (const side of SIDE_STEPS) {
    for (const compress of QUALITY_STEPS) {
      const actions = longest > side
        ? [{ resize: base.width >= base.height ? { width: side } : { height: side } }]
        : [];
      const out = await manipulateAsync(uri, actions, { compress, format: SaveFormat.JPEG });
      const bytes = await sizeOf(out.uri);
      if (bytes === null || bytes <= PHOTO_MAX_BYTES) return { uri: out.uri, name: 'photo.jpg', type: 'image/jpeg' };
    }
  }
  throw new Error('photo-too-big');
}

async function sizeOf(uri: string): Promise<number | null> {
  try {
    const res = await fetch(uri);
    return (await res.blob()).size;
  } catch {
    return null;
  }
}
