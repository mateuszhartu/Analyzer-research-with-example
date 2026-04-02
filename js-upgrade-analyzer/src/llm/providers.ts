import { GoogleGenAI } from "@google/genai";
type Provider = "openai" | "anthropic" | "google" | "openai-compatible";

type RawResponseMeta = {
  provider: Provider;
  schemaName: string;
  timestamp: string;
  text: string;
  response: unknown;
};

type CallJSONOptions = {
  onRawResponse?: (meta: RawResponseMeta) => void;
};

function parseJsonWithContext(jsonText: string, provider: Provider, schemaName: string): any {
  try {
    return JSON.parse(jsonText);
  } catch (err: any) {
    const msg = err?.message || "Unknown JSON parse error";
    throw new Error(
      `[${provider}] Failed to parse ${schemaName} JSON: ${msg}. ` +
      `Inspect upgrade-out/_debug/*.raw-response.json for raw model output.`
    );
  }
}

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
  schemaName: string,
  opts: CallJSONOptions = {}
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
    opts.onRawResponse?.({
      provider,
      schemaName,
      timestamp: new Date().toISOString(),
      text: content,
      response: j
    });
    const jsonText = coerceToJsonText(content);
    return parseJsonWithContext(jsonText, provider, schemaName);
  }

  if (provider === "anthropic") {
    const model = process.env.ANTHROPIC_MODEL || "claude-3-7-sonnet-latest";
    const key = process.env.ANTHROPIC_API_KEY || "";
    const maxTokens = Number(process.env.ANTHROPIC_MAX_TOKENS || "4096");

    const res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "x-api-key": key,
        "anthropic-version": "2023-06-01",
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        model,
        max_tokens: Number.isFinite(maxTokens) && maxTokens > 0 ? maxTokens : 4096,
        system: `${system}\nReturn ONLY JSON.`,
        messages: [{ role: "user", content: payload }]
      })
    });

    if (!res.ok) {
      const body = await res.text().catch(() => "");
      throw new Error(`Anthropic API error (${res.status}): ${body}`);
    }
    const j: any = await res.json();
    const textBlocks: string = Array.isArray(j?.content)
      ? j.content
          .filter((part: any) => part?.type === "text" && typeof part?.text === "string")
          .map((part: any) => part.text)
          .join("\n")
      : "";
    const text: string = textBlocks || j?.content?.[0]?.text || "{}";
    opts.onRawResponse?.({
      provider,
      schemaName,
      timestamp: new Date().toISOString(),
      text,
      response: j
    });

    if (j?.stop_reason === "max_tokens") {
      throw new Error(
        `[anthropic] Output truncated at max_tokens=${Number.isFinite(maxTokens) && maxTokens > 0 ? maxTokens : 4096}. ` +
        `Increase ANTHROPIC_MAX_TOKENS or reduce prompt/output size. Raw response saved in _debug.`
      );
    }

    const jsonText = coerceToJsonText(text);
    return parseJsonWithContext(jsonText, provider, schemaName);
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
    opts.onRawResponse?.({
      provider,
      schemaName,
      timestamp: new Date().toISOString(),
      text: txt,
      response: {
        text: txt
      }
    });
    const jsonText = coerceToJsonText(txt);
    return parseJsonWithContext(jsonText, provider, schemaName);
  }

  throw new Error(`Unsupported provider: ${provider}`);
}
