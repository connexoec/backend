import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../../../core/config/env.schema.js';

export interface VisionImage {
  data: string;
  mediaType: string;
}

/** Puerto hacia el modelo de visión (Gemini). Devuelve el texto de la respuesta. */
export interface CatalogVisionGateway {
  generate(images: VisionImage[], instruction: string): Promise<string>;
}

export const CATALOG_VISION_GATEWAY = Symbol('CATALOG_VISION_GATEWAY');

@Injectable()
export class GeminiCatalogVisionGateway implements CatalogVisionGateway {
  constructor(private readonly config: ConfigService<Env, true>) {}

  async generate(images: VisionImage[], instruction: string): Promise<string> {
    const apiKey = this.config.get('GEMINI_API_KEY', { infer: true });
    if (!apiKey)
      throw new Error('Falta el secreto GEMINI_API_KEY en el proyecto.');
    const model = this.config.get('GEMINI_MODEL', { infer: true });
    const parts: object[] = images.map((img) => ({
      inline_data: { mime_type: img.mediaType, data: img.data },
    }));
    parts.push({ text: instruction });

    const resp = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
      {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-goog-api-key': apiKey,
        },
        body: JSON.stringify({
          contents: [{ parts }],
          generationConfig: {
            temperature: 0,
            maxOutputTokens: 8192,
            responseMimeType: 'application/json',
          },
        }),
      },
    );
    const data = (await resp.json()) as {
      error?: { message?: string };
      candidates?: { content?: { parts?: { text?: string }[] } }[];
    };
    if (!resp.ok)
      throw new Error(
        data?.error?.message || `Gemini API respondió ${resp.status}`,
      );
    return (
      data?.candidates?.[0]?.content?.parts
        ?.map((p) => p?.text ?? '')
        .join('') ?? ''
    );
  }
}
