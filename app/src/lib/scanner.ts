import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { extractTextFromImage } from 'expo-text-extractor';

import { getMatcher } from './catalog';
import { cardKey, type Match } from './matcher';

async function render(uri: string, rotate: number) {
  const ctx = ImageManipulator.manipulate(uri);
  ctx.resize({ width: 1200, height: null });
  if (rotate) ctx.rotate(rotate);
  const image = await ctx.renderAsync();
  const saved = await image.saveAsync({ format: SaveFormat.JPEG, compress: 0.85 });
  return saved.uri;
}

/**
 * Lee el texto de la foto dos veces: derecha (habilidad, número de colección)
 * y rotada 90° (el nombre está impreso en vertical sobre el borde izquierdo).
 */
export async function identify(photoUri: string, limit = 5): Promise<{ matches: Match[]; lines: string[] }> {
  const [upright, rotated] = await Promise.all([render(photoUri, 0), render(photoUri, 90)]);
  const [a, b] = await Promise.all([extractTextFromImage(upright), extractTextFromImage(rotated)]);
  const lines = [...a, ...b];
  return { matches: getMatcher().match(lines, limit), lines };
}

/**
 * La primera candidata es confiable si supera un mínimo y se separa de las demás cartas.
 * Si empata con otro arte de la misma edición, el OCR no leyó la letra (57A/57B/57C).
 */
export function isConfident(matches: Match[]): boolean {
  const [first, ...rest] = matches;
  if (!first || first.score < 14) return false;
  const sameCard = (m: Match) => cardKey(m.printing.name) === cardKey(first.printing.name);
  if (rest.some((m) => sameCard(m) && m.printing.editionId === first.printing.editionId && m.score >= first.score)) {
    return false;
  }
  const rival = rest.find((m) => !sameCard(m));
  return !rival || first.score > rival.score * 1.35;
}
