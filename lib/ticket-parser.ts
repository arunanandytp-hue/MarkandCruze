export type ParsedTicketInput = {
  bookingRef: string;
  slotNumber?: number;
  signature?: string;
};

export function parseTicketInput(raw: string): ParsedTicketInput | null {
  const text = raw.trim();
  if (!text) return null;

  const verifyMatch = text.match(/Verify:\s*(MC-[A-Z0-9]+)\|(\d+)\|([0-9A-F]{16})/i);
  if (verifyMatch) {
    return {
      bookingRef: verifyMatch[1].toUpperCase(),
      slotNumber: Number(verifyMatch[2]),
      signature: verifyMatch[3].toUpperCase(),
    };
  }

  const refSlotMatch = text.match(/\b(MC-[A-Z0-9]{6,20})-(\d{1,3})\b/i);
  if (refSlotMatch) {
    return {
      bookingRef: refSlotMatch[1].toUpperCase(),
      slotNumber: Number(refSlotMatch[2]),
    };
  }

  const refMatch = text.match(/\b(MC-[A-Z0-9]{6,20})\b/i);
  if (refMatch) {
    return { bookingRef: refMatch[1].toUpperCase() };
  }

  return null;
}
