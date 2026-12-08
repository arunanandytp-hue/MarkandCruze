import { expect, test, vi } from 'vitest';
import { saveEvent } from '../app/admin/events/actions';

const { insert, info } = vi.hoisted(() => ({ insert: vi.fn(), info: vi.fn() }));

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('../lib/require-admin', () => ({ requireAdmin: vi.fn() }));
vi.mock('../lib/supabase/data', () => ({
  privilegedDataClient: () => ({
    from: () => ({ insert }),
    storage: { from: (bucket: string) => ({
      getPublicUrl: (path: string) => ({ data: { publicUrl: `https://example.supabase.co/storage/v1/object/public/${bucket}/${path}` } }),
      info,
    }) },
  }),
}));

test('saves a new event with no images without reading or uploading any files', async () => {
  insert.mockReturnValue({ select: () => ({ maybeSingle: async () => ({ data: { id: 'saved-event' } }) }) });
  const form = new FormData();
  for (const [key, value] of Object.entries({
    name: 'Race day', venue_name: 'Track', address: 'Chennai', description: '', event_date: '2028-01-02T12:00',
    lat: '13', lng: '80', price: '499', total_slots: '10', category: 'sports-marathons',
  })) form.set(key, value);

  await expect(saveEvent(null, null, form)).resolves.toEqual({ redirectTo: '/admin' });
  expect(insert).toHaveBeenCalledWith(expect.objectContaining({ images: [], cover_image: null, performers: [] }));
  expect(info).not.toHaveBeenCalled();
});
