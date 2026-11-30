// Spec: ai-edit-pipeline, task 1.5. Fixed genie lines (design C9) and the pipeline refusal lines.
// Shared by the route and the web app. Every line stays within textLengthMax characters and at
// most two sentences, in the haunted voice. A test checks the length and the sentence count.

// Preset wishes run on the device without the model (design C2).
export const PRESET_LINES = {
  hauntedForest: "Boo! The forest feels haunted now.",
  doubleJump: "Done! Your hero can double jump now.",
  lowGravity: "Whoosh! Everything floats a little more.",
  fasterEnemies: "Eek! The baddies zoom faster now.",
  moreCoins: "Ooh, shiny! More coins are on the way.",
  spookyPalette: "The colors went spooky. Lovely!",
} as const;

export const PENDING_LINE = "Summoning…";

// A model reply with an empty say line.
export const GENIE_DONE_LINE = "Wish granted! Take a look.";

// Shown after the level 3 wish fell back to level 2.
export const SEED_FALLBACK_LINE = "I built it from a ready-made game.";

// Shown when the model gave no usable reply and a keyword in the wish picked a shelf game instead.
export const SHELF_PICK_LINE = "The spirits stumbled. Here's the nearest ready-made game.";
export const OFFLINE_LINE = "The genie is napping. Try a quick wish below!";
export const FAILED_LINE = "The spirits lost the signal. Try again?";
export const OPS_REJECTED_LINE = "My magic fizzled. Try wishing another way?";
export const RATE_LIMITED_LINE = "The genie needs a breather. Try again soon.";
export const TOO_BIG_LINE = "That wish is too big for me. Try a smaller one?";
export const EMPTY_WISH_LINE = "Whisper me a wish first!";

// Used when the pipeline gives up after a reply came back, with no model refusal (design C7).
export const PIPELINE_REFUSAL_REASON = "My powers fizzled on that one.";
export const PIPELINE_REFUSAL_OFFER = "Try asking in a different way?";
// Shown when a wish made inside an open game asks for a different game. The drawer only remixes
// the game on screen; a new game is wished from the home screen (D-125).
export const REMIX_REFUSAL_REASON = "That's a whole new game! I only remix in here.";
export const REMIX_REFUSAL_OFFER = "Wish a new one from the home screen.";
