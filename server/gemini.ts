import { GoogleGenAI } from '@google/genai';
import type { BotSettings, ChatMessage, DetectedLanguage, GeminiModelId, GeminiStatus } from './types.ts';

export interface MediaPayload {
  kind: 'image' | 'document' | 'audio';
  mimeType: string;
  base64Data: string;
  fileName?: string;
}

export class GeminiService {
  private client: GoogleGenAI | null = null;
  private cachedKey = '';
  private status: GeminiStatus;

  constructor(initialModel: GeminiModelId) {
    this.status = {
      configured: this.isConfigured(),
      model: initialModel,
      lastTestAt: null,
      lastTestOk: null,
      lastTestLatencyMs: null,
      lastTestError: null,
      lastReplyAt: null,
      totalReplies: 0,
    };
  }

  public isConfigured(): boolean {
    const key = process.env.GEMINI_API_KEY?.trim() || '';
    return key.length > 0 && key !== 'MY_GEMINI_API_KEY';
  }

  private getClient(): GoogleGenAI {
    const key = process.env.GEMINI_API_KEY?.trim() || '';
    if (!key || key === 'MY_GEMINI_API_KEY') {
      throw new Error(
        'GEMINI_API_KEY is not configured on the server. Add your key in Settings > Secrets (or .env on Windows 11).'
      );
    }
    if (!this.client || this.cachedKey !== key) {
      this.cachedKey = key;
      this.client = new GoogleGenAI({
        apiKey: key,
        httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
      });
    }
    return this.client;
  }

  public getStatus(currentModel: GeminiModelId): GeminiStatus {
    this.status.configured = this.isConfigured();
    this.status.model = currentModel;
    return { ...this.status };
  }

  private buildSystemInstruction(settings: BotSettings, detectedLanguage: DetectedLanguage): string {
    const languageDirective =
      settings.languageMode === 'sw'
        ? 'Language rule: Always reply in natural, polite Kiswahili unless the user explicitly requests another language.'
        : settings.languageMode === 'en'
          ? 'Language rule: Always reply in clear, natural English unless the user explicitly requests another language.'
          : detectedLanguage === 'sw'
            ? 'Language rule: The customer appears to be writing in Kiswahili. Reply naturally in fluent, polite Kiswahili.'
            : detectedLanguage === 'mixed'
              ? 'Language rule: The customer is mixing Kiswahili and English. Reply naturally matching their bilingual style.'
              : 'Language rule: Automatically detect whether the incoming message is in Kiswahili or English, and reply fluently in the exact same language.';

    return [
      settings.personality.trim(),
      `Your assistant name is "${settings.botName}".`,
      languageDirective,
      'WhatsApp formatting rule: Keep replies helpful, concise, and easy to read on a mobile screen. Avoid markdown tables or excessive asterisks.',
    ].join('\n\n');
  }

  private normalizeMimeType(kind: MediaPayload['kind'], rawMime: string): string {
    const clean = rawMime.split(';')[0]?.trim().toLowerCase() || '';
    if (kind === 'image') {
      if (['image/jpeg', 'image/png', 'image/webp', 'image/gif'].includes(clean)) return clean;
      return 'image/jpeg';
    }
    if (kind === 'audio') {
      if (['audio/ogg', 'audio/mp4', 'audio/mpeg', 'audio/wav', 'audio/webm', 'audio/aac'].includes(clean)) {
        return clean;
      }
      return 'audio/ogg';
    }
    // Documents
    if (clean === 'application/pdf') return 'application/pdf';
    if (clean.startsWith('text/')) return clean;
    return clean || 'application/octet-stream';
  }

  public async testConnection(settings: BotSettings): Promise<{
    ok: boolean;
    latencyMs: number;
    replyPreview?: string;
    error?: string;
    status: GeminiStatus;
  }> {
    const start = Date.now();
    this.status.model = settings.geminiModel;
    this.status.configured = this.isConfigured();

    try {
      const ai = this.getClient();
      const interaction = await ai.interactions.create({
        model: settings.geminiModel,
        input: 'Reply with a single short greeting in English and Kiswahili (max 12 words).',
        system_instruction: `You are ${settings.botName}, confirming that the server connection is working.`,
        generation_config: {
          thinking_level: settings.geminiModel === 'gemini-3.5-flash-lite' ? 'minimal' : 'low',
        },
        store: false,
      });

      const latencyMs = Date.now() - start;
      const replyText = interaction.output_text?.trim() || 'Connected';
      this.status.lastTestAt = Date.now();
      this.status.lastTestOk = true;
      this.status.lastTestLatencyMs = latencyMs;
      this.status.lastTestError = null;

      return {
        ok: true,
        latencyMs,
        replyPreview: replyText,
        status: this.getStatus(settings.geminiModel),
      };
    } catch (err) {
      const latencyMs = Date.now() - start;
      const message = formatGeminiError(err);
      this.status.lastTestAt = Date.now();
      this.status.lastTestOk = false;
      this.status.lastTestLatencyMs = latencyMs;
      this.status.lastTestError = message;

      return {
        ok: false,
        latencyMs,
        error: message,
        status: this.getStatus(settings.geminiModel),
      };
    }
  }

  public async generateReply(params: {
    settings: BotSettings;
    history: ChatMessage[];
    incomingText: string;
    detectedLanguage: DetectedLanguage;
    media?: MediaPayload;
  }): Promise<string> {
    const { settings, history, incomingText, detectedLanguage, media } = params;
    const ai = this.getClient();

    // Limit context window cleanly and keep alternating conversation context readable
    const maxHistory = Math.max(0, Math.min(30, settings.maxContextMessages));
    const recentHistory = maxHistory > 0 ? history.slice(-maxHistory) : [];

    const currentParts: Array<
      | { type: 'text'; text: string }
      | { type: 'image'; mime_type: string; data: string }
      | { type: 'document'; mime_type: string; data: string }
      | { type: 'audio'; mime_type: string; data: string }
    > = [];

    if (media) {
      const mimeType = this.normalizeMimeType(media.kind, media.mimeType);
      if (media.kind === 'image') {
        currentParts.push({
          type: 'image',
          mime_type: mimeType,
          data: media.base64Data,
        });
      } else if (media.kind === 'document') {
        if (mimeType === 'application/pdf') {
          currentParts.push({
            type: 'document',
            mime_type: 'application/pdf',
            data: media.base64Data,
          });
        } else if (mimeType.startsWith('text/')) {
          const decodedText = Buffer.from(media.base64Data, 'base64').toString('utf8').slice(0, 12000);
          currentParts.push({
            type: 'text',
            text: `[Attached file: ${media.fileName || 'document.txt'}]\n${decodedText}`,
          });
        } else {
          currentParts.push({
            type: 'text',
            text: `[The user sent a document named "${media.fileName || 'file'}" (${mimeType}). This file format cannot be parsed directly, so politely let them know you can read PDFs, plain text/CSV files, images, and voice notes.]`,
          });
        }
      } else if (media.kind === 'audio') {
        currentParts.push({
          type: 'audio',
          mime_type: mimeType,
          data: media.base64Data,
        });
      }
    }

    const userText = incomingText.trim();
    if (userText) {
      currentParts.push({ type: 'text', text: userText });
    } else if (media?.kind === 'image') {
      currentParts.push({
        type: 'text',
        text: 'Please analyze this image and respond helpfully in the most appropriate language (Kiswahili or English).',
      });
    } else if (media?.kind === 'document') {
      currentParts.push({
        type: 'text',
        text: 'Please summarize or help with this document.',
      });
    } else if (media?.kind === 'audio') {
      currentParts.push({
        type: 'text',
        text: 'Please listen to this voice message and reply helpfully in the same language (Kiswahili or English).',
      });
    }

    const stepsInput: Array<
      | { type: 'user_input'; content: typeof currentParts }
      | { type: 'model_output'; content: Array<{ type: 'text'; text: string }> }
    > = [];

    for (const msg of recentHistory) {
      const content = msg.text.trim();
      if (!content) continue;
      if (msg.direction === 'inbound') {
        stepsInput.push({
          type: 'user_input',
          content: [{ type: 'text', text: content }],
        });
      } else if (msg.sender === 'ai' || msg.sender === 'human') {
        stepsInput.push({
          type: 'model_output',
          content: [{ type: 'text', text: content }],
        });
      }
    }

    stepsInput.push({
      type: 'user_input',
      content: currentParts,
    });

    const systemInstruction = this.buildSystemInstruction(settings, detectedLanguage);
    const model = settings.geminiModel;
    const thinkingLevel =
      model === 'gemini-3.5-flash-lite'
        ? settings.thinkingLevel
        : settings.thinkingLevel;

    // Simple retry with backoff for transient 429/503 responses
    let lastError: unknown;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const interaction = await ai.interactions.create({
          model,
          input: stepsInput,
          system_instruction: systemInstruction,
          generation_config: {
            thinking_level: thinkingLevel,
          },
          store: false,
        });

        const text = interaction.output_text?.trim();
        if (!text) {
          throw new Error('Gemini returned an empty response.');
        }

        this.status.lastReplyAt = Date.now();
        this.status.totalReplies += 1;
        this.status.lastTestError = null;
        return text;
      } catch (err) {
        lastError = err;
        const msg = err instanceof Error ? err.message : String(err);
        if (attempt === 0 && /503|429|timeout|fetch failed/i.test(msg)) {
          await new Promise((r) => setTimeout(r, 900));
          continue;
        }
        break;
      }
    }

    throw new Error(formatGeminiError(lastError));
  }
}

function formatGeminiError(err: unknown): string {
  const e = err as any;
  const details: Record<string, unknown> = {};

  if (e && typeof e === 'object') {
    for (const key of Object.getOwnPropertyNames(e)) {
      if (/request|headers|authorization|api.?key|config/i.test(key)) continue;

      const value = e[key];

      if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
        details[key] = value;
      } else if (value && typeof value === 'object') {
        try {
          details[key] = JSON.parse(JSON.stringify(value));
        } catch {
          details[key] = String(value);
        }
      }
    }
  }

  details.status = e?.status ?? e?.statusCode ?? details.status;
  details.responseStatus = e?.response?.status;
  details.responseBody = e?.response?.data ?? e?.response?.body;

  const output = Object.keys(details).length
    ? JSON.stringify(details)
    : String(err);

  return output.slice(0, 1500);
}
