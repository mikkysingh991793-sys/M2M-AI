export function extractRateLimitWaitSeconds(message: string): number | null {
  const lower = message.toLowerCase();
  const isTransient =
    lower.includes('429') ||
    lower.includes('rate limit') ||
    lower.includes('quota') ||
    lower.includes('high demand') ||
    lower.includes('temporarily experiencing') ||
    lower.includes('503');
  if (!isTransient) return null;

  const match = message.match(/~?(\d+)\s*seconds?/i);
  if (match?.[1]) {
    const secs = Number.parseInt(match[1], 10);
    if (Number.isFinite(secs) && secs > 0) {
      return Math.min(12, Math.max(2, secs));
    }
  }
  return 6;
}

export function cleanTextForSpeech(rawText: string, maxChars = 1600): string {
  return rawText
    .replace(/###\s*Verified Sources[\s\S]*$/i, '')
    .replace(/```m2m-(?:media|diagram)[\s\S]*?```/gi, ' ')
    .replace(/```[\s\S]*?```/g, ' code snippet ')
    .replace(/https?:\/\/\S+/gi, ' ')
    .replace(/[#*_`>\[\]()]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxChars);
}
