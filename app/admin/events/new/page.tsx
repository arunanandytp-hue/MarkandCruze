import EventForm from '../../../../components/event-form';
import { requireAdmin } from '../../../../lib/require-admin';

export default async function NewEventPage() {
  await requireAdmin();
  return (
    <main className="shell py-12">
      <h1 className="mb-6 text-3xl">Create event</h1>
      <EventForm />
    </main>
  );
}
