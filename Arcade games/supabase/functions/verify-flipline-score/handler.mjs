import "../_shared/flipline-sim.js";

const sim = globalThis.FliplineSim;
const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

async function readJsonBounded(request, maxBytes) {
  const reader = request.body?.getReader();
  if (!reader) throw new Error("Invalid JSON.");
  const chunks = [];
  let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > maxBytes) {
      await reader.cancel();
      throw new RangeError("Replay is too large.");
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return JSON.parse(new TextDecoder().decode(bytes));
}

export function createHandler({ env, fetchImpl = fetch }) {
  return async (request) => {
    if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
    if (request.method !== "POST") return json({ error: "Use POST." }, 405);

    let body;
    try {
      body = await readJsonBounded(request, 200_000);
    } catch (error) {
      if (error instanceof RangeError) return json({ error: "Replay is too large." }, 413);
      return json({ error: "Invalid JSON." }, 400);
    }
    if (!body || typeof body !== "object" || Array.isArray(body)) return json({ error: "Invalid request body." }, 400);

    const name = typeof body.player_name === "string"
      ? body.player_name.replace(/[<>]/g, "").trim().slice(0, 20)
      : "";
    if (!name) return json({ error: "Choose a player name first." }, 400);

    const result = sim.simulateFliplineReplay(body.proof);
    if (!result.ok) return json({ error: result.error, verifiedScore: result.verifiedScore }, 422);

    const proof = body.proof;
    const normalizedProof = {
      seed: proof.seed,
      diff: proof.diff,
      mode: proof.mode,
      inputs: proof.inputs.map(({ s, a }) => ({ s, a })),
      score: proof.score,
    };
    const proofJson = JSON.stringify(normalizedProof);
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(proofJson));
    const verificationHash = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");

    const projectUrl = env("SUPABASE_URL");
    let serviceRoleKey = env("SUPABASE_SERVICE_ROLE_KEY");
    if (!serviceRoleKey) {
      try {
        serviceRoleKey = JSON.parse(env("SUPABASE_SECRET_KEYS") || "{}").default;
      } catch {
        serviceRoleKey = "";
      }
    }
    if (!projectUrl || !serviceRoleKey) {
      console.error("Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY.");
      return json({ error: "Score verifier is not configured." }, 500);
    }

    const score = result.score;
    const response = await fetchImpl(`${projectUrl.replace(/\/$/, "")}/rest/v1/arcade_scores`, {
      method: "POST",
      headers: {
        apikey: serviceRoleKey,
        Authorization: `Bearer ${serviceRoleKey}`,
        "Content-Type": "application/json",
        Prefer: "return=minimal",
      },
      body: JSON.stringify({
        game_id: "flipline",
        player_name: name,
        score,
        score_label: `${score.toLocaleString("en-US")} pts`,
        score_type: "score",
        mode: "classic",
        verified: true,
        verification_method: "replay",
        verification_hash: verificationHash,
      }),
    });

    if (!response.ok) {
      const detail = await response.text();
      console.error("Verified score insert failed:", response.status, detail.slice(0, 300));
      if (response.status === 409) return json({ error: "This replay was already submitted." }, 409);
      return json({ error: "Could not save the verified score." }, 502);
    }

    return json({ ok: true, score, duration: result.duration }, 201);
  };
}
