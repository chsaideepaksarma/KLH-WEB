/**
 * Groq API Client (Server-Side Proxy).
 *
 * Security rules enforced here:
 *   - User-supplied Groq API keys are ONLY used for the outbound HTTPS call.
 *   - Keys are NEVER written to disk, CSV files, session storage, or logs.
 *   - Only allows the official Groq API host (https://api.groq.com).
 */

const GROQ_CHAT_URL = 'https://api.groq.com/openai/v1/chat/completions';
const GROQ_MODELS_URL = 'https://api.groq.com/openai/v1/models';

export const ALLOWED_GROQ_MODELS = [
  'openai/gpt-oss-120b',
  'openai/gpt-oss-20b',
  'llama-3.3-70b-versatile',
  'llama-3.1-8b-instant',
] as const;

export const DEFAULT_GROQ_MODEL = 'openai/gpt-oss-120b';

export interface GroqResponse {
  content: string;
  model: string;
}

/**
 * Validates that a user-supplied Groq API key looks structurally valid
 * and is accepted by Groq's models endpoint (no key is logged or stored).
 */
export async function validateGroqApiKey(apiKey: string): Promise<{
  valid: boolean;
  availableModels: string[];
  error?: string;
}> {
  const cleaned = apiKey.trim();
  if (!cleaned || cleaned.length < 16) {
    return { valid: false, availableModels: [], error: 'API key appears empty or too short.' };
  }

  try {
    const response = await fetch(GROQ_MODELS_URL, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${cleaned}`,
      },
      signal: AbortSignal.timeout(10000),
    });

    if (response.status === 401 || response.status === 403) {
      return { valid: false, availableModels: [], error: 'Groq rejected this API key as invalid.' };
    }
    if (response.status === 429) {
      return {
        valid: false,
        availableModels: [],
        error: 'Groq rate limit reached while validating. Wait a moment and try again.',
      };
    }
    if (!response.ok) {
      return {
        valid: false,
        availableModels: [],
        error: `Groq returned HTTP ${response.status} while validating the key.`,
      };
    }

    const data = (await response.json()) as { data?: Array<{ id?: string }> };
    const ids = Array.isArray(data.data)
      ? data.data.map((m) => String(m.id || '')).filter(Boolean)
      : [];

    return { valid: true, availableModels: ids };
  } catch {
    return {
      valid: false,
      availableModels: [],
      error: 'Could not reach Groq API. Check network access and try again.',
    };
  }
}

/**
 * Calls Groq chat completions with a strict document-grounded system prompt.
 */
export async function callGroqCompletion(options: {
  apiKey: string;
  model?: string;
  systemPrompt: string;
  userPrompt: string;
}): Promise<{ ok: true; data: GroqResponse } | { ok: false; status: number; error: string }> {
  const cleanedKey = options.apiKey.trim();
  if (!cleanedKey) {
    return { ok: false, status: 400, error: 'Missing Groq API key.' };
  }

  const chosenModel = ALLOWED_GROQ_MODELS.includes(options.model as (typeof ALLOWED_GROQ_MODELS)[number])
    ? (options.model as string)
    : DEFAULT_GROQ_MODEL;

  try {
    const response = await fetch(GROQ_CHAT_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${cleanedKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: chosenModel,
        temperature: 0.2,
        max_tokens: 1024,
        messages: [
          { role: 'system', content: options.systemPrompt },
          { role: 'user', content: options.userPrompt },
        ],
      }),
      signal: AbortSignal.timeout(30000),
    });

    if (response.status === 401 || response.status === 403) {
      return {
        ok: false,
        status: 401,
        error: 'Invalid Groq API key. Please check your key and try again.',
      };
    }

    if (response.status === 429) {
      return {
        ok: false,
        status: 429,
        error: 'Groq API rate limit reached. Please wait briefly before sending another question.',
      };
    }

    if (!response.ok) {
      const errorText = await response.text().catch(() => '');
      return {
        ok: false,
        status: response.status,
        error: `Groq API error (HTTP ${response.status})${errorText.includes('model') ? ': selected model may be unavailable on your account.' : '.'}`,
      };
    }

    const payload = (await response.json()) as {
      model?: string;
      choices?: Array<{ message?: { content?: string } }>;
    };
    const content = payload.choices?.[0]?.message?.content?.trim() || '';
    if (!content) {
      return {
        ok: false,
        status: 502,
        error: 'Groq returned an empty response. Try again or switch model.',
      };
    }

    return {
      ok: true,
      data: {
        content,
        model: payload.model || chosenModel,
      },
    };
  } catch {
    return {
      ok: false,
      status: 504,
      error: 'Request to Groq API timed out or failed due to a network error.',
    };
  }
}
