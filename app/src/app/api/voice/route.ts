import { NextResponse } from "next/server";

/**
 * Spoken terms, in the member's language.
 *
 * A rotating savings circle is a verbal contract in most of the world; a member
 * who cannot read the on-chain record still needs to hear the terms. ElevenLabs
 * does the speaking. The client falls back to the device voice when this
 * deployment has no key, so the button never dead-ends.
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const DEFAULT_VOICE = "21m00Tcm4TlvDq8ikWAM";

export async function POST(request: Request) {
  const key = process.env.ELEVENLABS_API_KEY;
  if (!key) {
    return NextResponse.json(
      {
        error: "no_key",
        message: "This deployment has no ELEVENLABS_API_KEY. The interface will use the device voice instead.",
      },
      { status: 501 }
    );
  }

  let text = "";
  let voiceId = process.env.ELEVENLABS_VOICE_ID ?? DEFAULT_VOICE;

  try {
    const body = (await request.json()) as { text?: string; voiceId?: string };
    text = (body.text ?? "").trim().slice(0, 900);
    if (typeof body.voiceId === "string" && body.voiceId.trim()) voiceId = body.voiceId.trim();
  } catch {
    return NextResponse.json({ message: "Send { text }." }, { status: 400 });
  }

  if (!text) {
    return NextResponse.json({ message: "Nothing to say." }, { status: 400 });
  }

  try {
    const upstream = await fetch(
      `https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voiceId)}?output_format=mp3_44100_128`,
      {
        method: "POST",
        headers: {
          "xi-api-key": key,
          "content-type": "application/json",
          accept: "audio/mpeg",
        },
        body: JSON.stringify({
          text,
          model_id: "eleven_multilingual_v2",
          voice_settings: { stability: 0.45, similarity_boost: 0.8 },
        }),
        signal: AbortSignal.timeout(20_000),
      }
    );

    if (!upstream.ok) {
      const detail = await upstream.text().catch(() => "");
      return NextResponse.json(
        { message: `ElevenLabs returned ${upstream.status}. ${detail.slice(0, 200)}` },
        { status: 502 }
      );
    }

    const audio = await upstream.arrayBuffer();
    return new Response(audio, {
      headers: {
        "content-type": "audio/mpeg",
        "cache-control": "no-store",
        "content-length": String(audio.byteLength),
      },
    });
  } catch {
    return NextResponse.json({ message: "ElevenLabs is unreachable right now." }, { status: 502 });
  }
}
