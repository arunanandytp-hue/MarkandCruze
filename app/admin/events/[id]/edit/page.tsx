import { notFound } from 'next/navigation';
import EventForm from '../../../../../components/event-form';
import { findEvent } from '../../../../../lib/event-data';
import { requireAdmin } from '../../../../../lib/require-admin';

export default async function EditEventPage({ params }: { params: Promise<{ id: string }> }) {
  await requireAdmin();
  const event = await findEvent((await params).id);
  if (!event) notFound();
  return (
    <main className="shell py-12">
      <h1 className="mb-6 text-3xl">Edit event</h1>
      <EventForm event={event} />
    </main>
  );
}
