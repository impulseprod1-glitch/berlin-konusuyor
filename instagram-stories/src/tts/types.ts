/*
 * One interface for every voice: text in, MP3 and (when the service gives
 * them) word timings out. The morning edition reads its whole script in one
 * call, so the voice flows as one take and the subtitles follow the words.
 */

export type VoiceName = 'elevenlabs' | 'gemini' | 'fake';

export interface WordTiming {
  word: string;
  /** Seconds from the start of the audio. */
  start: number;
  end: number;
}

export interface Speech {
  mp3: Buffer;
  seconds: number;
  /** Null when the service gives no timings: subtitles are then placed by estimate. */
  words: WordTiming[] | null;
  provider: VoiceName;
  /** Voice id or name, for the preview. */
  voice: string;
}

export interface Voice {
  name: VoiceName;
  /** Key (and voice id) present. */
  available(): boolean;
  synthesize(text: string): Promise<Speech>;
}
