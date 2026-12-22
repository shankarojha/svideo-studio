import fs from "node:fs/promises";
import path from "node:path";

export type SubtitleMode = "none" | "soft" | "burn";

export interface SubtitleCue {
  startMs: number;
  endMs: number;
  text: string;
}

export interface GenerateSubtitlesOptions {
  text: string;
  durationMs: number;
  offsetMs?: number;
  outputDir: string;
  baseName?: string;
  cues?: SubtitleCue[];
}

export interface GeneratedSubtitlesResult {
  srtPath: string;
  vttPath: string;
  srtContent: string;
  vttContent: string;
  cues: SubtitleCue[];
}

const MAX_CHARS_PER_CUE = 48;
const MIN_CUE_MS = 900;

function formatTimestamp(ms: number, separator: "," | "."): string {
  const clamped = Math.max(0, Math.round(ms));
  const hours = Math.floor(clamped / 3_600_000);
  const minutes = Math.floor((clamped % 3_600_000) / 60_000);
  const seconds = Math.floor((clamped % 60_000) / 1_000);
  const millis = clamped % 1_000;
  const pad2 = (n: number) => String(n).padStart(2, "0");
  const pad3 = (n: number) => String(n).padStart(3, "0");
  return `${pad2(hours)}:${pad2(minutes)}:${pad2(seconds)}${separator}${pad3(millis)}`;
}

/**
 * Splits dialogue text (including Devanagari danda `।` and standard punctuation)
 * into balanced subtitle chunks, then distributes timing proportionally by character length.
 */
export function buildSubtitleCues(
  text: string,
  durationMs: number,
  offsetMs = 0,
): SubtitleCue[] {
  const cleaned = text.replace(/\s+/g, " ").trim();
  if (!cleaned) {
    return [];
  }

  const safeDuration = Math.max(MIN_CUE_MS, Math.round(durationMs));
  const rawSentences = cleaned
    .split(/(?<=[।.!?\n])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const chunks: string[] = [];
  for (const sentence of rawSentences) {
    if (sentence.length <= MAX_CHARS_PER_CUE) {
      chunks.push(sentence);
      continue;
    }

    const words = sentence.split(/\s+/);
    let current = "";
    for (const word of words) {
      if (!current) {
        current = word;
      } else if (current.length + 1 + word.length <= MAX_CHARS_PER_CUE) {
        current += ` ${word}`;
      } else {
        chunks.push(current);
        current = word;
      }
    }
    if (current) {
      chunks.push(current);
    }
  }

  if (chunks.length === 0) {
    return [];
  }

  const totalWeight = chunks.reduce((sum, chunk) => sum + Math.max(1, chunk.length), 0);
  const cues: SubtitleCue[] = [];
  let cursor = Math.max(0, Math.round(offsetMs));
  const endLimit = cursor + safeDuration;

  for (let i = 0; i < chunks.length; i += 1) {
    const chunk = chunks[i];
    if (!chunk) continue;
    const isLast = i === chunks.length - 1;
    const weight = Math.max(1, chunk.length);
    const sliceMs = isLast
      ? Math.max(300, endLimit - cursor)
      : Math.max(300, Math.round((weight / totalWeight) * safeDuration));
    const endMs = isLast ? endLimit : Math.min(endLimit, cursor + sliceMs);

    cues.push({
      startMs: cursor,
      endMs: Math.max(cursor + 250, endMs),
      text: chunk,
    });
    cursor = endMs;
  }

  return cues;
}

export function formatSrt(cues: SubtitleCue[]): string {
  return cues
    .map(
      (cue, idx) =>
        `${idx + 1}\n${formatTimestamp(cue.startMs, ",")} --> ${formatTimestamp(cue.endMs, ",")}\n${cue.text}`,
    )
    .join("\n\n") + (cues.length > 0 ? "\n" : "");
}

export function formatVtt(cues: SubtitleCue[]): string {
  const body = cues
    .map(
      (cue) =>
        `${formatTimestamp(cue.startMs, ".")} --> ${formatTimestamp(cue.endMs, ".")}\n${cue.text}`,
    )
    .join("\n\n");
  return `WEBVTT\n\n${body}${cues.length > 0 ? "\n" : ""}`;
}

export class SubtitleService {
  async generateSubtitles(options: GenerateSubtitlesOptions): Promise<GeneratedSubtitlesResult> {
    const cues =
      options.cues && options.cues.length > 0
        ? options.cues
        : buildSubtitleCues(options.text, options.durationMs, options.offsetMs ?? 0);

    if (cues.length === 0) {
      throw new Error("Cannot generate subtitles from empty text.");
    }

    await fs.mkdir(options.outputDir, { recursive: true });
    const baseName = options.baseName ?? `subtitles-${Date.now()}`;
    const srtPath = path.join(options.outputDir, `${baseName}.srt`);
    const vttPath = path.join(options.outputDir, `${baseName}.vtt`);

    const srtContent = formatSrt(cues);
    const vttContent = formatVtt(cues);

    await Promise.all([
      fs.writeFile(srtPath, srtContent, "utf8"),
      fs.writeFile(vttPath, vttContent, "utf8"),
    ]);

    return {
      srtPath,
      vttPath,
      srtContent,
      vttContent,
      cues,
    };
  }
}

export const subtitleService = new SubtitleService();
