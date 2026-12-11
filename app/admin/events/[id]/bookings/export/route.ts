import { findEvent, uuidPattern } from '../../../../../../lib/event-data';
import { requireAdmin } from '../../../../../../lib/require-admin';
import { privilegedDataClient } from '../../../../../../lib/supabase/data';

type ExportBookingRow = {
  booking_ref: string;
  name: string;
  email: string;
  phone: string;
  slots: number;
  amount: number;
  status: string;
  checked_in_slots: number | null;
  razorpay_payment_id: string | null;
  razorpay_refund_id: string | null;
  created_at: string;
};

function csvCell(value: string | number | null | undefined) {
  const text = value === null || value === undefined ? '' : String(value);
  const safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
  return `"${safe.replace(/"/g, '""')}"`;
}

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  await requireAdmin();
  const { id } = await params;
  const client = privilegedDataClient();
  if (!client || !uuidPattern.test(id)) {
    return new Response('Invalid event.', { status: 400 });
  }

  const event = await findEvent(id);
  if (!event) return new Response('Event not found.', { status: 404 });

  const { data: rows, error } = await client
    .from('bookings')
    .select('booking_ref, name, email, phone, slots, amount, status, checked_in_slots, razorpay_payment_id, razorpay_refund_id, created_at')
    .eq('event_id', id)
    .order('created_at', { ascending: false })
    .returns<ExportBookingRow[]>();

  if (error) return new Response('Could not export bookings.', { status: 500 });

  const headers = [
    'Booking Ref', 'Name', 'Email', 'Phone', 'Slots', 'Amount (INR)',
    'Status', 'Checked In Slots', 'Razorpay Payment ID', 'Razorpay Refund ID', 'Created At',
  ];
  const lines = [
    headers.map(csvCell).join(','),
    ...(rows ?? []).map((row) => [
      row.booking_ref,
      row.name,
      row.email,
      row.phone,
      row.slots,
      row.amount,
      row.status,
      row.checked_in_slots ?? 0,
      row.razorpay_payment_id,
      row.razorpay_refund_id,
      row.created_at,
    ].map(csvCell).join(',')),
  ];

  const filename = `${event.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40) || 'event'}-bookings.csv`;
  return new Response(lines.join('\r\n'), {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="${filename}"`,
      'Cache-Control': 'private, no-store',
    },
  });
}
