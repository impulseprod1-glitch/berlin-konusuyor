import type { Story } from './editor.ts';
import type { Topic } from './images.ts';

/*
 * Looks of the narrated bulletins (src/render/bulten.ts). An edition keeps one
 * look from start to end, and each edition has its own (config.sabah.looks), so
 * a follower knows from the first second which bulletin is running.
 *
 * - kelime: the spoken words fill the screen
 * - balon: the narration rises as speech bubbles, the story's graphic in one of its own
 * - maket: one unbroken evening flight over a model of Berlin, from place to place
 * - ufuk: one glowing horizon, sunrise or dusk; photos in the sky, words below (src/render/ufuk.ts)
 * - cam: the photo above a neon voice line, the same photo as frosted glass below it, words on the glass (src/render/cam.ts)
 * - durak: the train ride (src/render/durak.ts)
 * - foto: plain photos (src/render/sesli.ts)
 */
export type BulletinLook = 'kelime' | 'balon' | 'maket';
export type VideoLook = BulletinLook | 'cam' | 'ufuk' | 'durak' | 'foto';

/** Places the city model can fly to (src/render/maket.ts). */
export const PLACES_IN_MODEL = ['kule', 'nehir', 'konut', 'ring', 'daire'] as const;
export type Place = (typeof PLACES_IN_MODEL)[number];

const PLACE_OF: Partial<Record<Topic, Place>> = {
  ulasim: 'ring',
  'konut-kira': 'konut',
  'goc-oturum': 'daire',
  'siyaset-berlin': 'daire',
  'siyaset-almanya': 'daire',
  'is-calisma': 'daire',
  'berlin-genel': 'kule',
  'hava-cevre': 'nehir',
};

/** One stop per story: the place of its topic, else a free one. No stop twice while others are free. */
export function flightStops(stories: Pick<Story, 'topic'>[]): Place[] {
  const stops: (Place | undefined)[] = [];
  for (const s of stories) {
    const own = s.topic && PLACE_OF[s.topic];
    stops.push(own && !stops.includes(own) ? own : undefined);
  }
  stops.forEach((p, i) => {
    stops[i] = p ?? PLACES_IN_MODEL.find((x) => !stops.includes(x)) ?? PLACES_IN_MODEL.find((x) => x !== stops[i - 1] && x !== stops[i + 1])!;
  });
  return stops as Place[];
}
