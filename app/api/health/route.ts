import { emailSettings } from '../../../lib/email';
import { razorpaySettings, razorpayWebhookSecret } from '../../../lib/razorpay';
import { privilegedDataClient } from '../../../lib/supabase/data';
import { supabaseSettings } from '../../../lib/supabase/settings';

export const dynamic = 'force-dynamic';

export async function GET() {
  const supabaseConfigured = Boolean(supabaseSettings() && privilegedDataClient());
  const paymentsConfigured = Boolean(razorpaySettings());
  const webhookConfigured = Boolean(razorpayWebhookSecret());
  const emailConfigured = Boolean(emailSettings());

  return Response.json({
    ok: supabaseConfigured,
    checks: {
      supabase: supabaseConfigured,
      payments: paymentsConfigured,
      webhook: webhookConfigured,
      email: emailConfigured,
    },
  }, { status: supabaseConfigured ? 200 : 503 });
}
