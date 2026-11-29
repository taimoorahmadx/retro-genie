#!/usr/bin/env python3
"""Validate RetroGenie vault sprites for schema, tags, padding, grounding, midtones, and ASCII review."""

import argparse
import glob
import json
import os
import re
import sys

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "../../../.."))
TAGS_TS = os.path.join(ROOT, "packages/genie/src/tags.ts")
SPRITES_DIR = os.path.join(ROOT, "assets/library/sprites")

VALID_ROLES = {"hero", "enemy", "pickup", "projectile", "prop"}
SPRITE_ID_RE = re.compile(r"^[a-z][a-z0-9_]*\.[a-z][a-z0-9_]*$")
LABEL_RE = re.compile(r"^[a-z][a-z0-9 ]*$")
ROW_RE = re.compile(r"^[0-3]{8}$")
ASCII_SHADES = {"0": ".", "1": "░", "2": "▒", "3": "█"}


def load_tag_vocabulary():
    with open(TAGS_TS, "r", encoding="utf-8") as f:
        text = f.read()
    start = text.index("TAG_VOCABULARY = [")
    end = text.index("] as const;", start)
    return set(re.findall(r'"([a-z][a-z0-9]*)"', text[start:end]))


def join16(quads):
    tl, tr, bl, br = quads
    return [tl[i] + tr[i] for i in range(8)] + [bl[i] + br[i] for i in range(8)]


def bbox(rows):
    pts = [(x, y) for y in range(16) for x in range(16) if rows[y][x] != "0"]
    if not pts:
        return None
    xs = [p[0] for p in pts]
    ys = [p[1] for p in pts]
    return min(xs), max(xs), min(ys), max(ys)


def validate_entry(entry, vocab, floating_ids, check_grounding=True):
    errors = []
    warnings = []
    sid = entry.get("id", "<missing>")

    if not isinstance(sid, str) or not SPRITE_ID_RE.match(sid):
        errors.append(f"invalid id {sid!r}")
    if entry.get("kind") != "sprite":
        errors.append("kind must be 'sprite'")
    if entry.get("size") != 16:
        errors.append(f"expected size 16, got {entry.get('size')!r}")

    label = entry.get("label", "")
    if label and (not isinstance(label, str) or len(label) > 24 or not LABEL_RE.match(label)):
        errors.append(f"invalid label {label!r}")

    roles = entry.get("roles", [])
    if not roles or any(r not in VALID_ROLES for r in roles):
        errors.append(f"invalid roles {roles!r}")

    tags = entry.get("tags", [])
    if not (1 <= len(tags) <= 8):
        errors.append(f"tags length must be 1..8, got {len(tags)}")
    bad_tags = [t for t in tags if t not in vocab]
    if bad_tags:
        errors.append(f"bad_tag (not in TAG_VOCABULARY): {bad_tags}")

    frames = entry.get("frames", [])
    if len(frames) != 2:
        errors.append(f"expected 2 frames, got {len(frames)}")
        return errors, warnings, None

    grids = []
    for idx, fr in enumerate(frames):
        if len(fr) != 4 or any(len(t) != 8 or any(not ROW_RE.match(r) for r in t) for t in fr):
            errors.append(f"frame {idx} must have 4 8x8 tiles of digits 0-3")
            return errors, warnings, None
        grids.append(join16(fr))

    for idx, g in enumerate(grids):
        b = bbox(g)
        if b is None:
            errors.append(f"frame {idx} is completely blank")
            continue
        min_x, max_x, min_y, max_y = b
        w = max_x - min_x + 1
        h = max_y - min_y + 1
        if w < 10 or w > 13:
            errors.append(f"frame {idx} width {w} outside 10..13 px (x={min_x}..{max_x})")
        if min_x < 2 or max_x > 13:
            errors.append(f"frame {idx} horizontal padding < 2 px (x={min_x}..{max_x})")
        if min_y < 2:
            warnings.append(f"frame {idx} top padding < 2 px (y_min={min_y})")
        if h < 10 or h > 14:
            warnings.append(f"frame {idx} height {h} outside 10..14 px")
        shades = set("".join(g))
        if "2" not in shades:
            errors.append(f"frame {idx} missing shade '2' midtone")
        if "3" not in shades:
            errors.append(f"frame {idx} missing shade '3' outline")

    if check_grounding and grids:
        b0 = bbox(grids[0])
        if b0 is not None:
            is_floating = sid in floating_ids or "pickup" in roles
            if is_floating:
                if b0[3] > 13:
                    warnings.append(f"floating sprite frame 0 bottom at row {b0[3]} (expected <= 13)")
            else:
                if b0[3] != 15:
                    errors.append(f"grounded sprite frame 0 bottom at row {b0[3]} (must touch row 15)")

    diff_coords = [(x, y) for y in range(16) for x in range(16) if grids[0][y][x] != grids[1][y][x]]
    if len(diff_coords) < 12:
        warnings.append(f"only {len(diff_coords)} pixels differ between frames (target >= 12)")
    if diff_coords and all(y >= 14 for _, y in diff_coords):
        errors.append("animation changes ONLY rows 14-15 (feet); bob/animate upper body too")

    return errors, warnings, grids


def render_ascii(sid, grids):
    lines = [f"=== {sid} (f0 | f1) ==="]
    for y in range(16):
        left = "".join(ASCII_SHADES[c] * 2 for c in grids[0][y])
        right = "".join(ASCII_SHADES[c] * 2 for c in grids[1][y])
        lines.append(f"{y:2d}: {left}  |  {right}")
    return "\n".join(lines)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("file", help="Path to sprite JSON file ({entries: [...]})")
    parser.add_argument("--ids", default="", help="Comma-separated subset of sprite IDs to check")
    parser.add_argument("--floating", default="", help="Comma-separated IDs exempt from row-15 grounding")
    parser.add_argument("--no-ascii", action="store_true", help="Skip printing ASCII grids")
    args = parser.parse_args()

    vocab = load_tag_vocabulary()
    only_ids = {s.strip() for s in args.ids.split(",") if s.strip()}
    floating_ids = {s.strip() for s in args.floating.split(",") if s.strip()}

    # Check duplicate IDs across all sprite JSON files
    seen_ids = {}
    for p in sorted(glob.glob(os.path.join(SPRITES_DIR, "*.json"))):
        with open(p, "r", encoding="utf-8") as f:
            for e in json.load(f).get("entries", []):
                eid = e.get("id")
                if eid:
                    seen_ids.setdefault(eid, []).append(os.path.basename(p))

    with open(args.file, "r", encoding="utf-8") as f:
        entries = json.load(f).get("entries", [])

    total_errors = 0
    for entry in entries:
        sid = entry.get("id", "<missing>")
        if only_ids and sid not in only_ids:
            continue
        errors, warnings, grids = validate_entry(entry, vocab, floating_ids)
        if len(seen_ids.get(sid, [])) > 1:
            errors.append(f"duplicate_id across files: {seen_ids[sid]}")
        status = "PASS" if not errors else "FAIL"
        print(f"[{status}] {sid} | tags={entry.get('tags')}")
        for err in errors:
            print(f"  ERROR: {err}")
        for warn in warnings:
            print(f"  WARN:  {warn}")
        if grids and not args.no_ascii:
            print(render_ascii(sid, grids))
        total_errors += len(errors)

    sys.exit(1 if total_errors else 0)


if __name__ == "__main__":
    main()

