import EventForm from '../../../../components/event-form';
import { requireAdmin } from '../../../../lib/require-admin';

export default async function NewEventPage() {
  await requireAdmin();
  return <EventForm />;
}
