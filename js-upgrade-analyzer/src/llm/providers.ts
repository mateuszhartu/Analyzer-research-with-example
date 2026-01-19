import { GoogleGenAI } from "@google/genai";
type Provider = "openai" | "anthropic" | "google" | "openai-compatible";

function coerceToJsonText(text: string): string { 
  const t = (text ?? "").trim(); 
  // Strip ```json ... ``` or ``` ... ``` 
  const unfenced = t .replace(/^```(?:json)?\s*/i, "") 
    .replace(/\s*```$/i, "") 
    .trim(); 

  if (unfenced.startsWith("{") && unfenced.endsWith("}")) return unfenced; 
  // Fallback: extract the largest JSON object-looking substring 
  const start = unfenced.indexOf("{"); 
  const end = unfenced.lastIndexOf("}"); 
  if (start !== -1 && end !== -1 && end > start) { 
    return unfenced.slice(start, end + 1); 
  } 
  return unfenced; 
}

/**
 * Calls a chat model and expects a single JSON object in the assistant content.
 * - `system`: system prompt text
 * - `user`: payload object (we stringify before sending)
 * - `schemaName`: label for logging (not sent to provider)
 */
export async function callJSON(
  provider: Provider,
  system: string,
  user: unknown,
  schemaName: string
): Promise<any> {
  const payload = JSON.stringify(user);

  if (provider === "openai" || provider === "openai-compatible") {
    const base = process.env.OPENAI_BASE_URL || "https://api.openai.com/v1";
    const model = process.env.OPENAI_MODEL || "gpt-4o-mini";
    const key = process.env.OPENAI_API_KEY || "";

    const res = await fetch(`${base}/chat/completions`, {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${key}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        model,
        temperature: 0.2,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: `${system}\nReturn ONLY JSON.` },
          { role: "user", content: payload }
        ]
      })
    });

    if (!res.ok) {
      const body = await res.text().catch(() => "");
      throw new Error(`OpenAI API error (${res.status}): ${body}`);
    }
    const j: any = await res.json();
    const content: string = j?.choices?.[0]?.message?.content ?? "{}";
    return JSON.parse(content);
  }

  if (provider === "anthropic") {
    const model = process.env.ANTHROPIC_MODEL || "claude-3-7-sonnet-latest";
    const key = process.env.ANTHROPIC_API_KEY || "";

    const res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "x-api-key": key,
        "anthropic-version": "2023-06-01",
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        model,
        max_tokens: 2000,
        system: `${system}\nReturn ONLY JSON.`,
        messages: [{ role: "user", content: payload }]
      })
    });

    if (!res.ok) {
      const body = await res.text().catch(() => "");
      throw new Error(`Anthropic API error (${res.status}): ${body}`);
    }
    const j: any = await res.json();
    const text: string = j?.content?.[0]?.text ?? "{}";
    return JSON.parse(text);
  }

  if (provider === "google") {
    const model = "gemini-2.5-flash";
    const key = process.env.GOOGLE_API_KEY || "";

    const ai = new GoogleGenAI({ apiKey: key });

    const res = await ai.models.generateContent({
      model,
      contents: `${system}\nReturn ONLY  valid minified JSON. Do not wrap in \`\`\` fences. Do not include any extra text.\n\n${payload}`
    })

    const txt: string = res?.text ?? "{}";
    const jsonText = coerceToJsonText(txt);
    return JSON.parse(jsonText);
  }

  throw new Error(`Unsupported provider: ${provider}`);
}
