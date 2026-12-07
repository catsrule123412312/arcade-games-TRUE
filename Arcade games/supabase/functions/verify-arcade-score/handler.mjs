const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

// Server-owned score schema. Each game is restricted to its public score tracks
// and numeric domain before the service role can write a leaderboard row.
const RULES = {
  "nuke-snake": { score: [100_000, true] },
  "sky-ninja": { score: [100_000, true] },
  shardlock: { score: [1_000_000, false] },
  sporeling: { score: [100_000_000, true] },
  "tiny-kingdom": { score: [3600, false] },
  magnetron: { score: [100_000_000, true] },
  "last-light": { score: [100_000_000, true] },
  flipline: { score: [100_000_000, true] },
  ricochet: { score: [1_000_000, true] },
  "ricochet-rush": { score: [100_000_000, true] },
  moogen: { total_money: [1_000_000_000, true], best_cow: [1000, true] },
  tuffborn: { best_horse: [1000, true], best_lap_time: [3600, false], most_money: [1_000_000_000, true] },
};

function reply(body, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
}

function labeledNumber(label, suffix) {
  const match = label.match(new RegExp(`^([\\d,]+)${suffix}`));
  return match ? Number(match[1].replace(/,/g, "")) : NaN;
}

export function createHandler(env, fetchImpl = fetch) {
  return async (request) => {
    if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
    if (request.method !== "POST") return reply({ error: "Use POST." }, 405);
    if (Number(request.headers.get("content-length") || 0) > 8000) return reply({ error: "Score request is too large." }, 413);

    let body;
    try { body = await request.json(); } catch { return reply({ error: "Invalid JSON." }, 400); }
    if (!body || typeof body !== "object" || Array.isArray(body)) return reply({ error: "Invalid request." }, 400);

    const type = typeof body.score_type === "string" ? body.score_type : "score";
    const rule = RULES[body.game_id]?.[type];
    const score = body.score;
    const name = typeof body.player_name === "string" ? body.player_name.replace(/[<>]/g, "").trim().slice(0, 20) : "";
    const label = typeof body.score_label === "string" ? body.score_label.replace(/[<>]/g, "").trim().slice(0, 40) : "";

    if (!name) return reply({ error: "Choose a player name first." }, 400);
    if (!rule) return reply({ error: "Unknown game or score track." }, 400);
    if (body.mode !== "classic") return reply({ error: "Only classic scores can be submitted." }, 400);
    if (!Number.isFinite(score) || score < 0 || score > rule[0] || (rule[1] && !Number.isSafeInteger(score))) {
      return reply({ error: "Score is outside the server limits for this game." }, 400);
    }
    if (!label) return reply({ error: "A score label is required." }, 400);
    if (body.game_id === "nuke-snake" && label !== `${score} apples`) return reply({ error: "Score label does not match the Nuke Snake score." }, 400);
    if (body.game_id === "sky-ninja" && label !== `${score} m`) return reply({ error: "Score label does not match the Sky Ninja height." }, 400);
    if (["sporeling", "magnetron", "last-light", "flipline"].includes(body.game_id)) {
      const labeledScore = labeledNumber(label, "(?: pts)?$");
      if (!Number.isFinite(labeledScore) || Math.abs(labeledScore - score) > (body.game_id === "magnetron" ? 1 : 0)) {
        return reply({ error: "Score label does not match the submitted score." }, 400);
      }
    }
    if (body.game_id === "shardlock") {
      const match = label.match(/^(\d+) stars · Diff ([\d.]+)$/);
      if (!match || Math.abs(Number(match[2]) * 1000 + Number(match[1]) - score) > 0.001) {
        return reply({ error: "Shardlock stars and difficulty do not match the score." }, 400);
      }
    }
    if (body.game_id === "tiny-kingdom") {
      const minutes = Number(label.match(/^([\d.]+) min$/)?.[1]);
      if (!Number.isFinite(minutes) || Math.abs(minutes - score) > 0.051) return reply({ error: "Tiny Kingdom time does not match the score." }, 400);
    }
    if (body.game_id === "ricochet") {
      const proof = body.proof;
      if (!proof || !Number.isInteger(proof.stars) || proof.stars < 1 || proof.stars > 3
        || !Number.isFinite(proof.par) || proof.par < 0 || proof.par > 600
        || !Number.isFinite(proof.time) || proof.time <= 0 || proof.time > 3600) {
        return reply({ error: "Ricochet completion proof is invalid." }, 400);
      }
      const expected = Math.max(0, Math.round(proof.stars * 10000 + Math.max(0, proof.par - proof.time) * 100));
      if (score !== expected) return reply({ error: "Ricochet score does not match the completion proof." }, 400);
    }
    if (body.game_id === "tuffborn" && type === "best_horse") {
      const rating = Number(label.match(/rating\s+(\d+)$/i)?.[1]);
      if (rating !== score) return reply({ error: "Horse rating does not match the score." }, 400);
    }
    if (body.game_id === "tuffborn" && type === "best_lap_time") {
      const lapTime = Number(label.match(/^([\d.]+) sec · /i)?.[1]);
      if (!Number.isFinite(lapTime) || Math.abs(lapTime - score) > 0.011) return reply({ error: "Lap time does not match the score." }, 400);
    }
    if (body.game_id === "tuffborn" && type === "most_money") {
      const money = Number(label.match(/^Most money · \$([\d,]+)/i)?.[1]?.replace(/,/g, ""));
      if (money !== score) return reply({ error: "Money record does not match the score." }, 400);
    }
    if (body.game_id === "moogen" && type === "total_money") {
      const money = Number(label.match(/^Total money · \$([\d,]+)/i)?.[1]?.replace(/,/g, ""));
      if (money !== score) return reply({ error: "Money record does not match the score." }, 400);
    }
    if (body.game_id === "moogen" && type === "best_cow") {
      const perfection = Number(label.match(/^Best cow · ([\d,]+) Perfection$/i)?.[1]?.replace(/,/g, ""));
      if (perfection !== score) return reply({ error: "Cow score does not match the record." }, 400);
    }

    const url = env("SUPABASE_URL");
    let key = env("SUPABASE_SERVICE_ROLE_KEY");
    if (!key) {
      try { key = JSON.parse(env("SUPABASE_SECRET_KEYS") || "{}").default; } catch { key = ""; }
    }
    if (!url || !key) return reply({ error: "Score verifier is not configured." }, 500);

    const response = await fetchImpl(`${url.replace(/\/$/, "")}/rest/v1/arcade_scores`, {
      method: "POST",
      headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json", Prefer: "return=minimal" },
      body: JSON.stringify({
        game_id: body.game_id,
        player_name: name,
        score,
        score_label: label,
        score_type: type,
        mode: "classic",
        verified: true,
        verification_method: "server_rules",
      }),
    });
    if (!response.ok) {
      console.error("Score insert failed:", response.status, (await response.text()).slice(0, 300));
      return reply({ error: "Could not save the score." }, 502);
    }
    return reply({ ok: true, score, verified: true }, 201);
  };
}
