import { highlightIcons, isCategory, isFacility, type EventDetails } from './event-details';

export const imageTypes = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

export const maxImageSize = 5 * 1024 * 1024;

const imageLimits = { cover: 1, gallery: 10, performers: 10 };
export type ImageFolder = keyof typeof imageLimits;

export function validateUploadRequests(requests: unknown) {
  if (!Array.isArray(requests) || requests.length > 21) throw new Error('Too many images selected.');
  const counts = { cover: 0, gallery: 0, performers: 0 };
  return requests.map((item: unknown) => {
    if (!item || typeof item !== 'object') throw new Error('Invalid image upload request.');
    const { folder, type, size } = item as Record<string, unknown>;
    if (typeof folder !== 'string' || !Object.hasOwn(imageLimits, folder)) throw new Error('Invalid image folder.');
    const section = folder as ImageFolder;
    if (++counts[section] > imageLimits[section]) {
      throw new Error(`The ${section} section allows up to ${imageLimits[section]} image(s).`);
    }
    if (typeof type !== 'string' || !Object.hasOwn(imageTypes, type)
      || typeof size !== 'number' || !Number.isInteger(size) || size <= 0 || size > maxImageSize) {
      throw new Error('Upload JPEG, PNG or WebP images up to 5 MB each.');
    }
    return { folder: section, extension: imageTypes[type as keyof typeof imageTypes] };
  });
}

export function eventImagePath(url: string, prefix: string, eventId: string, folder?: ImageFolder, legacy = false) {
  if (!url.startsWith(prefix)) return null;
  const suffix = url.slice(prefix.length);
  const parts = suffix.split('/');
  const filename = parts.at(-1) ?? '';
  if (!/^[\w-]+\.(?:jpg|jpeg|png|webp)$/i.test(filename)) return null;
  if (parts.length === 1 && legacy) return `${eventId}/${filename}`;
  if (parts.length !== 2 || !Object.hasOwn(imageLimits, parts[0]) || (folder && parts[0] !== folder)) return null;
  return `${eventId}/${suffix}`;
}

type CurrentMedia = Pick<EventDetails, 'cover_image' | 'performers'> & { images: string[] };

export function validateEventDetails(form: FormData, storage: { prefix: string; eventId: string }, current?: CurrentMedia | null) {
  function checkedText(value: FormDataEntryValue | null, max: number, label: string, required = false) {
    if (typeof value !== 'string' && value !== null) throw new Error(`${label} must be text.`);
    const text = value?.trim() ?? '';
    if (required && !text) throw new Error(`${label} is required.`);
    if ((value?.length ?? 0) > max) throw new Error(`${label} must be ${max} characters or fewer.`);
    return text;
  }

  function media(value: FormDataEntryValue | null, folder: ImageFolder, existing: readonly (string | null)[] = []) {
    if (value === null || value === '') return null;
    if (typeof value !== 'string' || !eventImagePath(value, storage.prefix, storage.eventId, folder, existing.includes(value))) {
      throw new Error('Invalid image. Upload it to this event before saving.');
    }
    return value;
  }

  const category = form.get('category');
  if (!isCategory(category)) throw new Error('Choose a valid event category.');
  const facilityKeys = form.getAll('facilities');
  if (!facilityKeys.every(isFacility)) throw new Error('Select facilities from the preset list.');
  const gallery = form.getAll('gallery');
  if (gallery.length > 10) throw new Error('Add up to 10 gallery photos.');
  if (form.getAll('cover_image').length > 1) throw new Error('Add only one cover image.');

  const icons = form.getAll('highlight_icon');
  const titles = form.getAll('highlight_title');
  const texts = form.getAll('highlight_text');
  if (Math.max(icons.length, titles.length, texts.length) > 3) throw new Error('Add up to 3 highlights.');
  if (icons.length !== titles.length || icons.length !== texts.length) throw new Error('Check the highlight fields.');
  const highlights = icons.map((icon, i) => {
    if (!highlightIcons.some((preset) => preset === icon) || typeof icon !== 'string') throw new Error('Choose a preset highlight icon.');
    return { icon, title: checkedText(titles[i], 40, 'Highlight title', true), text: checkedText(texts[i], 160, 'Highlight text', true) };
  });

  const names = form.getAll('performer_name');
  const roles = form.getAll('performer_role');
  const bios = form.getAll('performer_bio');
  const photos = form.getAll('performer_photo');
  if (Math.max(names.length, roles.length, bios.length, photos.length) > 10) throw new Error('Add up to 10 performers or guests.');
  if (names.length !== roles.length || names.length !== bios.length || names.length !== photos.length) {
    throw new Error('Check the performer fields.');
  }
  const allowedPhotos = current?.performers.map(({ photo }) => photo) ?? [];
  const performers = names.map((name, i) => ({
    name: checkedText(name, 100, 'Performer name', true),
    role: checkedText(roles[i], 60, 'Performer role'),
    bio: checkedText(bios[i], 300, 'Performer bio'),
    photo: media(photos[i], 'performers', allowedPhotos),
  }));

  const things = form.getAll('things_to_know');
  if (things.length > 10) throw new Error('Add up to 10 things to know.');

  return {
    category,
    gates_open: checkedText(form.get('gates_open'), 60, 'Gates open') || null,
    highlights,
    performers,
    facilities: [...new Set(facilityKeys)],
    facilities_note: checkedText(form.get('facilities_note'), 200, 'Facilities note') || null,
    things_to_know: things.map((line) => checkedText(line, 120, 'Things to know')).filter(Boolean),
    terms: checkedText(form.get('terms'), 3000, 'Terms and conditions'),
    cover_image: media(form.get('cover_image'), 'cover', [current?.cover_image ?? null]),
    images: gallery.map((url) => media(url, 'gallery', current?.images)).filter((url): url is string => url !== null),
  };
}
