'use client';

import { deleteEvent } from '../app/admin/events/actions';

export default function DeleteEvent({ id }: { id: string }) {
  return (
    <form action={deleteEvent.bind(null, id)} onSubmit={(event) => {
      if (!window.confirm('Delete this event?')) event.preventDefault();
    }}>
      <button type="submit" className="card px-3 py-2">Delete</button>
    </form>
  );
}
