import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function POST(request) {
  let body;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { status: "error", message: "Permintaan PIN tidak valid." },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  const mode = body?.mode === "emergency" ? "emergency" : "pwa";
  const expectedPin =
    mode === "emergency"
      ? (process.env.SUPERVISOR_EXAM_PIN || "858687").trim()
      : (process.env.PWA_ACCESS_PIN || "293031").trim();

  const pin = typeof body?.pin === "string" ? body.pin.trim() : "";
  if (!pin || pin.length > 32) {
    return NextResponse.json(
      {
        status: "error",
        message:
          mode === "emergency"
            ? "Masukkan PIN Darurat Pengawas."
            : "Masukkan PIN akses PWA.",
      },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  if (pin !== expectedPin) {
    return NextResponse.json(
      {
        status: "error",
        message:
          mode === "emergency"
            ? "PIN Darurat Pengawas tidak sesuai."
            : "PIN akses PWA tidak sesuai.",
      },
      { status: 401, headers: { "Cache-Control": "no-store" } },
    );
  }

  return NextResponse.json(
    { status: "success", mode },
    { headers: { "Cache-Control": "no-store" } },
  );
}
