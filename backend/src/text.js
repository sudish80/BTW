// Same wording OpenCode's own /btw uses (packages/tui/src/feature-plugins/prompt/btw.tsx):
// the question goes through session.generate with these instructions, so no tools run.
export const BTW_INSTRUCTIONS = [
  "The user is asking a quick side question about the conversation so far.",
  "Answer directly and concisely in markdown from what you already know.",
  "Do not call any tools and do not take any actions.",
].join(" ");

export const VOICE_HINT = "Your answer will be read aloud, so keep it to a few short sentences and avoid code blocks.";

export function btwPrompt(question, { voiceHint = true } = {}) {
  return [BTW_INSTRUCTIONS + (voiceHint ? ` ${VOICE_HINT}` : ""), question].join("\n\n");
}

const looksLikeFile = (c) => c.includes("/") || /\.\w{1,5}$/.test(c);

// What the speaker should say: no code blocks, no markup, file names become "that file"
export function speakable(text) {
  return String(text)
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/`([^`\n]+)`/g, (_, c) => (looksLikeFile(c) ? "that file" : c))
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/<[^>]+>/g, " ")
    .replace(/^#{1,6}\s*/gm, "")
    .replace(/^\s*[-*+]\s+/gm, "")
    .replace(/(\*\*|__|\*|_)(.+?)\1/g, "$2")
    .replace(/\|/g, ", ")
    .replace(/[ \t]+/g, " ")
    .replace(/\s*\n\s*/g, " ")
    .trim();
}

export function sentences(text) {
  return String(text)
    .replace(/\r/g, "")
    .split(/(?<=[.!?])\s+|\n{2,}/)
    .map((s) => s.trim())
    .filter(Boolean);
}
