import { Inject, Injectable } from '@nestjs/common';
import {
  CATALOG_VISION_GATEWAY,
  type CatalogVisionGateway,
  type VisionImage,
} from './catalog-vision.gateway.js';

const ALLOWED_MEDIA = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
]);

/** Prompt literal de la Edge Function extractCatalog. */
export const CATALOG_INSTRUCTION =
  'Eres un asistente que digitaliza catálogos. Analiza la(s) imagen(es) de una ' +
  'carta física, un menú impreso, una lista de precios o un folleto de servicios y ' +
  'extrae CADA producto o servicio que aparezca.\n\n' +
  'Para cada uno devuelve:\n' +
  '- "name": el nombre del producto o servicio (obligatorio, tal cual aparece).\n' +
  '- "category": la sección/categoría bajo la que está listado (ej. "Entradas", ' +
  '"Bebidas", "Cortes de cabello"). Si no hay secciones, deja "".\n' +
  '- "price": el precio tal como aparece, incluyendo el símbolo si lo tiene ' +
  '(ej. "$12.50", "8,00"). Si no tiene precio visible, deja "".\n' +
  '- "description": la descripción o ingredientes si aparecen; si no, deja "".\n' +
  '- "imageIndex": el número (empezando en 0) de la imagen donde aparece este ' +
  'producto. Si solo se envió una imagen, usa 0.\n' +
  '- "box": si junto al producto hay una FOTO real de ese producto, su recuadro ' +
  'en la forma [ymin, xmin, ymax, xmax] con enteros de 0 a 1000 (proporción ' +
  'respecto al alto y ancho de la imagen, en ese orden exacto). Si el producto ' +
  'NO tiene una foto propia (p.ej. es un menú solo de texto), usa null.\n\n' +
  'Reglas:\n' +
  '- Extrae SOLO lo que realmente se ve; no inventes productos, precios ni descripciones.\n' +
  '- El "box" debe rodear ÚNICAMENTE la fotografía del producto, no su texto ni su precio.\n' +
  '- Respeta el idioma original del texto de la imagen.\n' +
  '- Si un producto tiene varios tamaños/precios, crea una entrada por variante e ' +
  'indícalo en el nombre (ej. "Pizza Margarita (Grande)").\n' +
  '- Ignora encabezados, teléfonos, direcciones, horarios y textos que no sean productos.\n\n' +
  'Responde ÚNICAMENTE con JSON válido con esta forma exacta: ' +
  '{"products":[{"name":"","category":"","price":"","description":"","imageIndex":0,"box":null}]}';

export interface CatalogProduct {
  name: string;
  category: string;
  price: string;
  description: string;
  imageIndex: number;
  box: number[] | null;
}

const text = (v: unknown) =>
  (typeof v === 'string'
    ? v
    : typeof v === 'number' || typeof v === 'boolean'
      ? String(v)
      : v == null
        ? ''
        : JSON.stringify(v)
  ).trim();

/** Recuadro válido: 4 números finitos acotados a 0..1000 y con área real. */
export function sanitizeBox(raw: unknown): number[] | null {
  if (!Array.isArray(raw) || raw.length !== 4) return null;
  const nums = raw.map(Number);
  if (nums.some((n) => !Number.isFinite(n))) return null;
  const [ymin, xmin, ymax, xmax] = nums.map((n) =>
    Math.max(0, Math.min(1000, Math.round(n))),
  );
  if (ymax - ymin < 2 || xmax - xmin < 2) return null;
  return [ymin, xmin, ymax, xmax];
}

/** Port de la Edge Function extractCatalog (mismo contrato de entrada y salida). */
@Injectable()
export class CatalogExtractionService {
  constructor(
    @Inject(CATALOG_VISION_GATEWAY)
    private readonly vision: CatalogVisionGateway,
  ) {}

  /** Siempre responde: ante un error, `{ error, products: [] }` (200, como antes). */
  async extract(
    body: unknown,
  ): Promise<{ products: CatalogProduct[]; error?: string }> {
    try {
      const raw = (body as { images?: unknown })?.images;
      const images: VisionImage[] = (
        Array.isArray(raw) ? (raw as Partial<VisionImage>[]) : []
      )
        .filter(
          (img) => img && typeof img.data === 'string' && img.data.length > 0,
        )
        .map((img) => ({
          data: img.data as string,
          mediaType: ALLOWED_MEDIA.has(img.mediaType ?? '')
            ? (img.mediaType as string)
            : 'image/jpeg',
        }))
        .slice(0, 5);
      if (images.length === 0)
        throw new Error('No se recibió ninguna imagen para analizar.');

      const answer = await this.vision.generate(images, CATALOG_INSTRUCTION);
      let products: Record<string, unknown>[] = [];
      try {
        const match =
          answer.match(/\{[\s\S]*\}/) || answer.match(/\[[\s\S]*\]/);
        const parsed: unknown = JSON.parse(match ? match[0] : answer);
        products = Array.isArray(parsed)
          ? parsed
          : Array.isArray((parsed as { products?: unknown })?.products)
            ? (parsed as { products: Record<string, unknown>[] }).products
            : [];
      } catch {
        products = [];
      }

      const clean = products
        .map((p) => {
          const idx = Number(p?.imageIndex);
          return {
            name: text(p?.name),
            category: text(p?.category),
            price: text(p?.price),
            description: text(p?.description),
            imageIndex:
              Number.isInteger(idx) && idx >= 0 && idx < images.length
                ? idx
                : 0,
            box: sanitizeBox(p?.box),
          };
        })
        .filter((p) => p.name.length > 0)
        .slice(0, 300);
      return { products: clean };
    } catch (error) {
      return {
        error: error instanceof Error ? error.message : String(error),
        products: [],
      };
    }
  }
}
