import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
    status, headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
  if (request.method !== "POST") return json({ success: false, error: "Method not allowed." }, 405);

  const authorization = request.headers.get("Authorization");
  if (!authorization) return json({ success: false, error: "Authentication required." }, 401);

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const openAiKey = Deno.env.get("OPENAI_API_KEY");
  if (!supabaseUrl || !anonKey || !serviceKey || !openAiKey) {
    return json({ success: false, error: "Server configuration is incomplete. Set SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY and OPENAI_API_KEY." }, 500);
  }

  try {
    const authClient = createClient(supabaseUrl, anonKey, { global: { headers: { Authorization: authorization } } });
    const { data: authData, error: authError } = await authClient.auth.getUser();
    if (authError || !authData.user) return json({ success: false, error: "Your session is invalid. Sign in again." }, 401);
    const adminRole = authData.user.app_metadata?.role;
    const serviceClient = createClient(supabaseUrl, serviceKey);
    const { data: profile } = await serviceClient.from("profiles").select("*").eq("id", authData.user.id).maybeSingle();
    const profileRole = profile?.role || profile?.account_role;
    const isAdmin = ["admin", "super_admin", "question_admin"].includes(adminRole) ||
      ["admin", "super_admin", "question_admin"].includes(profileRole) ||
      profile?.is_admin === true || profile?.is_super_admin === true || profile?.question_admin === true;
    if (!isAdmin) return json({ success: false, error: "Administrator permission is required." }, 403);

    const body = await request.json();
    const count = Math.max(10, Math.min(100, Number(body.count) || 50));
    const topic = String(body.topic || "general knowledge").trim().slice(0, 80) || "general knowledge";
    const difficulty = ["easy", "medium", "hard", "mixed"].includes(body.difficulty) ? body.difficulty : "mixed";

    const aiResponse = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: { Authorization: `Bearer ${openAiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: "gpt-4o-mini",
        temperature: 0.7,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: "Create original educational multiple-choice questions. Return JSON only in the shape {\"questions\":[{\"question\":string,\"options\":[string,string,string,string],\"answerIndex\":integer,\"topic\":string,\"difficulty\":\"easy\"|\"medium\"|\"hard\"}]}. Ensure exactly four distinct options and one unambiguously correct answer per question. Do not include explanations." },
          { role: "user", content: `Generate ${count} original ${difficulty} questions about ${topic}.` },
        ],
      }),
    });
    const aiPayload = await aiResponse.json();
    if (!aiResponse.ok) throw new Error(aiPayload.error?.message || "The question provider returned an error.");
    const parsed = JSON.parse(aiPayload.choices?.[0]?.message?.content || "{}");
    const generated = Array.isArray(parsed.questions) ? parsed.questions : [];
    const valid = generated.filter((item: any) =>
      typeof item.question === "string" && item.question.trim().length >= 8 &&
      Array.isArray(item.options) && item.options.length === 4 &&
      item.options.every((option: unknown) => typeof option === "string" && option.trim()) &&
      new Set(item.options.map((option: string) => option.trim().toLowerCase())).size === 4 &&
      Number.isInteger(item.answerIndex) && item.answerIndex >= 0 && item.answerIndex <= 3,
    ).slice(0, count);
    if (!valid.length) throw new Error("The provider did not return valid questions. Please try again.");

    const supabase = serviceClient;
    const rows = valid.flatMap((item: any) => ["practice", "competitive"].map((bank) => ({
      question_id: crypto.randomUUID(), bank, q: item.question.trim(), a: item.options,
      correct: item.answerIndex, topic: String(item.topic || topic).slice(0, 80),
      difficulty: ["easy", "medium", "hard"].includes(item.difficulty) ? item.difficulty : (difficulty === "mixed" ? "medium" : difficulty),
      status: "pending", random_key: Math.random(), source: "openai_generated",
    })));
    const { error: insertError } = await supabase.from("zuniqo_questions").insert(rows);
    if (insertError) throw new Error(insertError.message);
    return json({ success: true, inserted: valid.length });
  } catch (error) {
    return json({ success: false, error: error instanceof Error ? error.message : "Question generation failed." }, 400);
  }
});
