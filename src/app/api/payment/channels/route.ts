import { NextResponse, connection } from "next/server";
import { getActivePaymentChannels } from "@/lib/payment-channels";

export async function GET() {
  await connection();
  const payload = getActivePaymentChannels();
  return NextResponse.json(
    {
      success: true,
      mode: payload.mode,
      beneficiary: payload.beneficiary,
      channels: payload.channels,
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}
