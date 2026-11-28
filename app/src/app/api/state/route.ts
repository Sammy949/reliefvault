import { NextResponse, connection } from "next/server";
import { getState } from "@/lib/server/state";

export async function GET() {
  // Always read live chain state at request time.
  await connection();
  try {
    return NextResponse.json(await getState());
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 502 });
  }
}
