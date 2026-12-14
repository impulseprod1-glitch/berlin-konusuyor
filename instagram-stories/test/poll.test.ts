import { describe, expect, it } from 'vitest';
import { checkPoll, pollInstructions } from '../src/poll.ts';
import { pollHtml } from '../src/render/templates.ts';

describe('weekly poll', () => {
  const poll = { question: ' BVG grevinden etkilendin mi? ', options: [' Evet ', 'Hayır'], context: 'Bu hafta BVG iki gün grevdeydi.' };

  it('trims and accepts a two-answer question', () => {
    expect(checkPoll(poll)).toEqual({ question: 'BVG grevinden etkilendin mi?', options: ['Evet', 'Hayır'], context: 'Bu hafta BVG iki gün grevdeydi.' });
  });

  it('rejects a poll without exactly two answers or a question mark', () => {
    expect(() => checkPoll({ ...poll, options: ['Evet'] })).toThrow();
    expect(() => checkPoll({ ...poll, question: 'BVG grevi' })).toThrow();
  });

  it('escapes the sticker text for Telegram and the slide', () => {
    const p = { question: 'A <b> mı?', options: ['x & y', 'z'], context: '<i>' };
    expect(pollInstructions(p)).toContain('A &lt;b&gt; mı?');
    expect(pollHtml(p.question, p.context, '2026-12-13')).toContain('A &lt;b&gt; mı?');
  });
});
