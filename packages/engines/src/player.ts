// Player control and abilities: the four control styles, jump and double jump, dash, phase, shoot,
// facing, level edges, wrap, and the pit. Runs as the player movement phase, before the rules, so
// a toggle_ability or set_gravity takes effect from the next frame.
// Spec: game-schema-and-template-system, task 5.3 (design "Player control and abilities").
// Requirements 9.1 to 9.10.
import { BUTTON, type ButtonName, fxFloor } from "@retrogenie/console";
import { ABILITIES } from "@retrogenie/schema";
import { type BlockDir, isGrounded, moveBox, VELOCITY_MAX, wrapsY, wrapUnits } from "./collide";
import type { GameState } from "./state";

// Engine constants, pinned by engineVersion 1 (design "Engine constants").
export const DASH_COOLDOWN_FRAMES = 20;
export const SHOOT_COOLDOWN_FRAMES = 15;
// The projectile starts this many pixels in front of the player.
export const PROJECTILE_OFFSET_PX = 8;
const PX = 256;

type Control = GameState["def"]["player"]["control"];

function clampVelocity(value: number): number {
  return Math.min(VELOCITY_MAX, Math.max(-VELOCITY_MAX, value));
}

function held(state: GameState, name: ButtonName): boolean {
  return (state.buttons & BUTTON[name]) !== 0;
}

// A button that went down this frame, so holding it does not repeat the action.
function pressed(state: GameState, name: ButtonName): boolean {
  return (state.buttons & ~state.prevButtons & BUTTON[name]) !== 0;
}

function hasAbility(state: GameState, name: (typeof ABILITIES)[number]): boolean {
  return (state.abilityMask & (1 << ABILITIES.indexOf(name))) !== 0;
}

// -1 for Left only, 1 for Right only, 0 for neither or both.
function horizontalIntent(state: GameState): number {
  const left = held(state, "left");
  const right = held(state, "right");
  if (left === right) return 0;
  return right ? 1 : -1;
}

// Up, Down, Left, Right in that order: the first held one wins. Returns a unit step.
function fourWayIntent(state: GameState): { dx: number; dy: number } {
  if (held(state, "up")) return { dx: 0, dy: -1 };
  if (held(state, "down")) return { dx: 0, dy: 1 };
  if (held(state, "left")) return { dx: -1, dy: 0 };
  if (held(state, "right")) return { dx: 1, dy: 0 };
  return { dx: 0, dy: 0 };
}

// Starts and advances a dash. Returns true on a frame the dash moves the player. A press during
// a dash or a cooldown does nothing.
function updateDash(state: GameState): boolean {
  const body = state.player;
  const p = state.def.player;
  if (
    body.dashLeft === 0 &&
    body.dashCooldown === 0 &&
    pressed(state, "b") &&
    hasAbility(state, "dash")
  ) {
    body.dashLeft = p.dashFrames;
  }
  if (body.dashLeft === 0) return false;
  body.dashLeft -= 1;
  if (body.dashLeft === 0) body.dashCooldown = DASH_COOLDOWN_FRAMES;
  return true;
}

// A newly pressed A jumps from the ground with jump, or once in the air with double_jump.
function applyJump(state: GameState, grounded: boolean): void {
  const body = state.player;
  if (!pressed(state, "a")) return;
  const strength = state.def.player.jumpStrength;
  if (grounded && hasAbility(state, "jump")) {
    body.vy = -strength;
  } else if (!grounded && hasAbility(state, "double_jump") && body.airJumpUsed === 0) {
    body.vy = -strength;
    body.airJumpUsed = 1;
  }
}

// Queues the player's projectile one tile ahead of the player. It is created in phase 7, so entity
// movement in phase 3 does not move it on the frame it spawns.
function applyShoot(state: GameState): void {
  const body = state.player;
  const p = state.def.player;
  if (!pressed(state, "b") || !hasAbility(state, "shoot")) return;
  if (body.shotCooldown !== 0 || p.projectileDef < 0) return;
  const shotDef = state.def.entityDefs[p.projectileDef];
  if (p.aim === "up" && shotDef !== undefined) {
    // Straight up from the top edge, centered on the ship, so the laser never overlaps it.
    state.spawnQueue.push({
      def: p.projectileDef,
      x: body.x + (state.def.playerSize - shotDef.size) * (PX / 2),
      y: body.y - PROJECTILE_OFFSET_PX * PX,
      vx: 0,
      vy: 0 - p.projectileSpeed,
      owner: 1,
      dir: body.facing,
    });
  } else {
    state.spawnQueue.push({
      def: p.projectileDef,
      x: body.x + body.facing * PROJECTILE_OFFSET_PX * PX,
      y: body.y,
      vx: body.facing * p.projectileSpeed,
      vy: 0,
      owner: 1,
      dir: body.facing,
    });
  }
  body.shotCooldown = SHOOT_COOLDOWN_FRAMES;
}

// Sets the box's velocity for this frame, by control style. Gravity and jumps are part of it.
function setVelocity(
  state: GameState,
  control: Control,
  dashing: boolean,
  grounded: boolean,
): void {
  const body = state.player;
  const p = state.def.player;
  const intent = horizontalIntent(state);
  const dashVx = body.facing * p.dashSpeed;
  switch (control) {
    case "platform":
      if (intent !== 0) body.facing = intent as 1 | -1;
      body.vx = dashing ? dashVx : intent * p.walkSpeed;
      applyJump(state, grounded);
      body.vy = clampVelocity(body.vy + state.gravity);
      return;
    case "auto_run":
      body.facing = 1;
      body.vx = dashing ? dashVx : p.runSpeed;
      applyJump(state, grounded);
      body.vy = clampVelocity(body.vy + state.gravity);
      return;
    case "flap":
      // One-thumb control: the flapper flies forward by itself, like auto_run (D-108).
      body.facing = 1;
      body.vx = dashing ? dashVx : p.walkSpeed;
      // A flap replaces the gravity step of its frame.
      if (pressed(state, "a")) body.vy = -p.flapStrength;
      else body.vy = clampVelocity(body.vy + state.gravity);
      return;
    case "four_way": {
      // Four-way keeps no velocity. The step is set here and cleared after the move.
      const step = fourWayIntent(state);
      if (step.dx !== 0) body.facing = step.dx as 1 | -1;
      if (dashing) {
        body.vx = dashVx;
        body.vy = 0;
      } else {
        body.vx = step.dx * p.walkSpeed;
        body.vy = step.dy * p.walkSpeed;
      }
      return;
    }
  }
}

// One frame of player movement: cooldowns, grounded, control and abilities, the swept move, the
// wrap, and the pit. Reads the buttons, abilities, and gravity as they are at the start of the frame.
// Returns the directions the move was stopped in, which the collision phase uses for contact.
export function movePlayer(state: GameState): { x: BlockDir; y: BlockDir } {
  const body = state.player;
  const level = state.def.levels[state.levelIndex];
  if (!level) return { x: 0, y: 0 };
  const size = state.def.playerSize;
  const control = state.def.player.control;
  const phase = hasAbility(state, "phase");
  // Edges hold for a phasing player too; only tiles and solid entities are ignored.
  const options = { ignoreBlockers: phase, edges: true };

  if (body.dashCooldown > 0) body.dashCooldown -= 1;
  if (body.shotCooldown > 0) body.shotCooldown -= 1;

  const grounded = isGrounded(state, body, size, options);
  if (grounded) body.airJumpUsed = 0;

  const dashing = updateDash(state);
  setVelocity(state, control, dashing, grounded);
  const push = moveBox(state, body, size, options);
  if (control === "four_way") {
    body.vx = 0;
    body.vy = 0;
  }

  // Wrap, then the pit: with gravity, a player whose top passes the bottom dies, wrap or not.
  const levelWidth = level.width * 8;
  const levelHeight = level.height * 8;
  if (state.def.wrap) body.x = wrapUnits(body.x, levelWidth);
  if (wrapsY(state)) {
    body.y = wrapUnits(body.y, levelHeight);
  } else if (state.gravity > 0 && fxFloor(body.y) >= levelHeight) {
    state.playerHealth = 0;
  }

  applyShoot(state);
  return push;
}
