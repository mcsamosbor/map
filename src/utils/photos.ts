import type { PreparedPhoto } from "@/types/photo";

/** Длинная сторона скрина и миниатюры после сжатия. */
const FULL_SIDE = 1920;
const THUMB_SIDE = 480;
const MIN_SIDE = 200;
/** Предел бакета — 1 МБ, оставляем запас. */
const MAX_BYTES = 950_000;
const MAX_SOURCE_BYTES = 40 * 1024 * 1024;

const encode = (canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob | null> =>
  new Promise((resolve) => canvas.toBlob(resolve, type, quality));

/** Перерисовать в нужном размере. Заодно пропадают метаданные файла (место съёмки, имя устройства). */
const render = async (
  source: ImageBitmap,
  side: number,
  qualities: readonly number[],
): Promise<{ blob: Blob; width: number; height: number }> => {
  const scale = Math.min(1, side / Math.max(source.width, source.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(source.width * scale));
  canvas.height = Math.max(1, Math.round(source.height * scale));
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Не удалось обработать картинку");
  context.imageSmoothingQuality = "high";
  // У JPEG нет прозрачности: без подложки она стала бы чёрной
  context.fillStyle = "#121212";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(source, 0, 0, canvas.width, canvas.height);
  for (const quality of qualities) {
    let blob = await encode(canvas, "image/webp", quality);
    // Старые Safari не умеют сохранять WebP и молча отдают PNG
    if (blob?.type !== "image/webp") blob = await encode(canvas, "image/jpeg", quality);
    if (blob && blob.size <= MAX_BYTES) {
      return { blob, width: canvas.width, height: canvas.height };
    }
  }
  throw new Error("Картинка слишком большая");
};

/** Сжать выбранный файл и сделать миниатюру. */
export const preparePhoto = async (file: File): Promise<PreparedPhoto> => {
  if (file.size > MAX_SOURCE_BYTES) throw new Error("Файл больше 40 МБ");
  let source: ImageBitmap;
  try {
    source = await createImageBitmap(file);
  } catch {
    throw new Error("Этот файл не похож на картинку");
  }
  try {
    if (Math.min(source.width, source.height) < MIN_SIDE) {
      throw new Error("Картинка слишком маленькая");
    }
    const full = await render(source, FULL_SIDE, [0.82, 0.7, 0.55, 0.4]);
    const thumb = await render(source, THUMB_SIDE, [0.72]);
    return { image: full.blob, thumb: thumb.blob, width: full.width, height: full.height };
  } finally {
    source.close();
  }
};

/** «до 03.01.2027» или «навсегда». */
export const formatMuteEnd = (until: string): string =>
  until === "infinity"
    ? "навсегда"
    : `до ${new Date(until).toLocaleString("ru-RU", { dateStyle: "short", timeStyle: "short" })}`;
