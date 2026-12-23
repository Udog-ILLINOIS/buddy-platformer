// Places in the story where an animation goes. They are empty for now: an empty slot is skipped.
// To add one, put the video in public/cut/ and name it here, e.g. intro: "cut/intro.webm".
export const CUTSCENES: Record<"intro" | "halfway" | "ending", string | null> = {
  intro: null,     // the inn, the mirror, the road, the creature that copies; ends at the tower door
  halfway: null,   // after zone 3
  ending: null,    // after the wave on the roof
};
