"""Compile the approved two-view ground poses. Called by sd_build.py for Danwoo.

All anchors refer to the same floor pixel. One scale per row comes from its
reference pose, so a bent knee or forward lean doesn't enlarge the figure.
"""
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage

ART = Path(__file__).resolve().parents[1] / "docs/art"
STANDING = 40
# Action, approved sheet, names in the order drawn.
SHEETS = [
    ("walk", "walk-forward-approved", 3), ("retreat", "walk-backward-shoulder", 4),
    ("dash", "dash-forward-approved", 3), ("backdash", "backdash-shoulder", 3),
    ("squat", "crouch-rise-height-v2", 4), ("lp", "244", 3), ("hp", "245", 3),
    ("lk", "246", 4), ("hk", "247", 4), ("clp", "248", 3), ("chp", "249", 3),
    ("clk", "250", 3), ("chk", "251", 3),
    ("ws2", "252", 4), ("ws4", "253", 4), ("df1", "254", 3), ("uf4", "257", 4),
]
# C4 floor-origin x for the guard and recovery in each approved row.
SHIN_KICK_ANCHORS = {0: (11, 10), 2: (10, 11)}
# Native game-pixel corrections. Each 88×72 cell has its floor origin at (42, 61).
# The approved sheets still supply every preparation/recovery pose and the unchanged sweep.
PEAK_COLUMNS = ("lp", "hp", "lk", "hk", "clp", "chp", "chk")


def figures(path, columns, rows, blue_gap=35, backdrop_tolerance=None):
    rgb = np.array(Image.open(path).convert("RGB"))
    r, g, b = rgb.astype(int).transpose(2, 0, 1)
    # Blue-gray sheet backgrounds include lighter rectangular shoulder patches.
    background = (b > 47) & (b < 170) & (g >= r-2) & (b >= g-2) & (g-r < 22) & (b-g < blue_gap)
    if backdrop_tolerance is not None:
        background = np.max(np.abs(rgb.astype(int) - rgb[0, 0]), axis=2) <= backdrop_tolerance
    figures = []
    for band in np.array_split(np.arange(len(rgb)), rows):
        labels, _ = ndimage.label(~background[band])
        sizes = np.bincount(labels.ravel())
        parts = [(k, box) for k, box in enumerate(ndimage.find_objects(labels), 1) if sizes[k] > 8000]
        if len(parts) != columns:
            raise ValueError(f"{path}: expected {columns} figures in a row, found {len(parts)}")
        row = []
        for k, (ys, xs) in sorted(parts, key=lambda part: part[1][1].start):
            color = rgb[band[ys], xs]
            alpha = np.uint8(labels[ys, xs] == k) * 255
            if backdrop_tolerance is not None:
                # Bun and trouser highlights can be close to slate. Recover their
                # enclosed colour without filling the open spaces between limbs.
                enclosed = ndimage.binary_fill_holes(alpha)
                ink = np.max(np.abs(color.astype(int) - rgb[0, 0]), axis=2) > 8
                alpha[enclosed & ink] = 255
            row.append(Image.fromarray(np.dstack((color, alpha))))
        figures.append(row)
    return figures


def scaled(image, scale, height=None):
    return image.resize((round(image.width * scale), height or round(image.height * scale)),
                        Image.Resampling.NEAREST)


def sole(image):
    alpha = np.array(image.getchannel("A"))[-2:]
    xs = np.where(alpha.any(axis=0))[0]
    return int(xs[0]), int(xs[-1])


def head_edits():
    """Native-pixel retouches in installed PNG coordinates, before atlas packing."""
    folder = ART / "sd/danwoo-heads"
    sheet = Image.open(folder / "edits.png").convert("RGBA")
    masters = {left: Image.open(folder / (side + "-open.png")).convert("RGBA")
               for left, side in ((False, "right"), (True, "left"))}
    edits = {}
    for i, line in enumerate((folder / "cells.txt").read_text().splitlines()):
        name, *position = line.split()
        x, y = i % 8 * 48, i // 8 * 30
        layer = np.array(sheet.crop((x, y, x + 48, y + 30)))
        erase = np.all(layer == (255, 0, 255, 255), axis=2)
        layer[erase] = 0
        stamp = None if position == ["-"] else tuple(map(int, position))
        edits[name] = stamp, Image.fromarray(layer), Image.fromarray(erase)
    return masters, edits


def build(out, native_anchors):
    out = Path(out)
    anchors = {name: (ax, ay) for name, ax, ay in native_anchors}
    masters, edits = head_edits()

    def save(name, image, ax, left=False, ay=None):
        name += "_L" if left else ""
        if name in edits:
            stamp, layer, erase = edits[name]
            image = image.copy()
            if stamp is not None:
                image.alpha_composite(masters[bool(left)], stamp)
            image.paste((0, 0, 0, 0), (0, 0, erase.width, erase.height), erase)
            image.alpha_composite(layer)
        image.save(out / (name + ".png"))
        anchors[name] = (ax, image.height - 1 if ay is None else ay)

    def center(image):
        lo, hi = sole(image)
        return (lo + hi) // 2

    for side, image in enumerate(figures(ART / "danwoo-idle-approved.png", 2, 1)[0]):
        pose = scaled(image, STANDING / image.height)
        save("stance", pose, center(pose), side)

    turn = figures(ART / "danwoo-turn-approved.png", 3, 1)[0]
    for side in range(2):
        scale = STANDING / turn[0].height
        middle = scaled(turn[1], scale)
        if not side:  # The sheet shows the turn towards screen left.
            middle = middle.transpose(Image.Transpose.FLIP_LEFT_RIGHT)
        end = scaled(turn[2 if side else 0], scale)
        save("turn_mid", middle, center(middle), side)
        save("turn_end", end, center(end), side)

    peaks = Image.open(ART / "sd/danwoo-normal-peaks.png").convert("RGBA")
    uppercut = Image.open(ART / "sd/danwoo-ws2-peak.png").convert("RGBA")
    for action, sheet, count in SHEETS:
        path = ART / "sd/src" / (sheet + ".webp") if sheet.isdigit() else ART / ("danwoo-" + sheet + ".png")
        for side, row in enumerate(figures(path, count, 2, blue_gap=52 if action in ("ws4", "uf4") else 35)):
            # The rise sheet ends upright. Crouching attacks begin in a 32px guard.
            crouch_attack = action in ("clp", "chp", "clk", "chk")
            height = 32 if crouch_attack or action == "uf4" else STANDING
            scale = height / row[-1 if action == "squat" else 0].height
            for k, image in enumerate(row):
                if (action == "ws2" and k == 2) or (action in PEAK_COLUMNS and k == (2 if action in ("lk", "hk") else 1)):
                    strip, col = (uppercut, 0) if action == "ws2" else (peaks, PEAK_COLUMNS.index(action))
                    cell = strip.crop((88*col, 72*side, 88*(col+1), 72*(side+1)))
                    left, top, right, bottom = cell.getchannel("A").getbbox()
                    assert bottom == 62, f"{action}: support foot moved off the floor"
                    save(f"ground_{action}_{k}", cell.crop((left, top, right, bottom)), 42-left, side)
                    continue
                pose_height = 32 if action == "squat" and k == 1 else None
                if action == "clk":
                    # Round toward the floor so the small authored dip survives on the game grid.
                    pose_height = image.height * height // row[0].height
                if action in ("ws2", "ws4"):
                    # Guard at 32px; the drawn rising, strike and recovery use the standing height.
                    pose_height = 32 if k == 0 else STANDING
                    scale = pose_height / image.height
                pose = scaled(image, scale, pose_height)
                ax = center(pose)
                sign = -1 if side else 1
                if action == "uf4":
                    # Keep the hip over the moving root, registering the two toes
                    # at +18 and their top edges 19px above the airborne root.
                    ax, ay = (((11, 31), (9, 32), (9, 29), (11, 31)),
                              ((11, 31), (11, 29), (18, 28), (11, 31)))[side][k]
                    save(f"ground_uf4_{k}", pose, ax, side, ay)
                    continue
                if action == "ws4" and k > 0:
                    lo, hi = sole(pose)
                    ax = (lo if side else hi) + sign * 2
                    if k == 2 and side:
                        ax += 1  # Register both extended toes at +17, within the planted sole.
                elif action == "df1":
                    lo, hi = sole(pose)
                    ax = (hi if side else lo) + sign * 7  # rear heel stays 7px behind the root
                elif action == "chk":
                    ax = SHIN_KICK_ANCHORS[k][side]
                elif crouch_attack:
                    # Both views plant the lead sole 10px ahead of the floor origin.
                    lo, hi = sole(pose)
                    ax = (lo if side else hi) - sign * 10
                    if action == "clk":
                        # Register the bent rear boot. The sweeping boot can also touch the floor.
                        floor = np.array(pose.getchannel("A"))[-1]
                        soles = ndimage.find_objects(ndimage.label(floor)[0])
                        rear_toe = soles[-1][0].start if side else soles[0][0].stop - 1
                        if k == 0:
                            support_offset = rear_toe - ax
                        ax = rear_toe - support_offset
                elif action == "retreat" and k == 1:
                    # The rear boot lifts. Keep the planted front toe registered.
                    lo, hi = sole(pose)
                    ax = (lo if side else hi) - sign * 8
                elif action in ("lp", "hp", "lk", "hk"):
                    # Register the planted boot, including the one-foot kick poses.
                    lo, hi = sole(pose)
                    front = lo if side else hi
                    # Rear support toe for B3, lead support toe for B4 and punches.
                    support = -2 if action == "lk" and k > 0 else 8
                    ax = front - sign * support
                save(f"ground_{action}_{k}", pose, ax, side)
    # Keep the belt on the same point of the flight arc as the body rotates.
    # The physics foot stays 16px below the belt even when both boots swing upward.
    belts = [
        [(17, 23), (22, 20), (25, 14), (26, 15)],
        [(15, 23), (17, 21), (18, 15), (17, 15)],
    ]
    for side, row in enumerate(figures(ART / "sd/src/255.webp", 4, 2, blue_gap=52)):
        scale = STANDING / row[0].height
        for cut, (image, (ax, belt_y)) in enumerate(zip(row, belts[side])):
            save(f"launched_{cut}", scaled(image, scale), ax, side, ay=belt_y + 16)
    # Match the exposed face in G6's falling cut. Keep one scale for all six
    # poses, so extending the legs changes the silhouette, not the head size.
    down_names = ("down_impact", "down_bounce", "down_prone")
    down_belts = ((26, 27, 26), (17, 18, 19))
    down_floor = ((19, 20, 15), (20, 18, 15))
    for side, row in enumerate(figures(ART / "sd/src/256.webp", 3, 2)):
        for cut, image in enumerate(row):
            # Blue-gray cloth inside the ink outline can match the backdrop.
            # Restore the original RGB there before nearest-neighbour sampling.
            solid = ndimage.binary_fill_holes(np.array(image.getchannel("A")))
            image.putalpha(Image.fromarray(solid.astype("uint8") * 255))
            save(down_names[cut], scaled(image, 0.11), down_belts[side][cut],
                 side, ay=down_floor[side][cut])
    # G7 already supplies the lying cut. Scale the two low poses together,
    # then register the lead sole of the kneel and stand to the idle stance.
    for side, row in enumerate(figures(ART / "sd/src/258.webp", 4, 2)):
        standing_scale = STANDING / row[3].height
        low_scale = min(standing_scale, 32 / row[2].height)
        sitting = scaled(row[1], low_scale)
        save("getup_0", sitting, 17 if side else 15, side)  # seated hip
        for name, pose in (("getup_1", scaled(row[2], low_scale)),
                           ("getup_stand", scaled(row[3], standing_scale))):
            heel, toe = sole(pose)
            save(name, pose, heel + 9 if side else toe - 9, side)
    guard_names = ("guard_stand", "guard_stand_recoil", "guard_low", "guard_low_recoil")
    for side, row in enumerate(figures(ART / "sd/src/259.webp", 4, 2)):
        for cut, (name, image) in enumerate(zip(guard_names, row)):
            height = STANDING if cut < 2 else 32
            pose = scaled(image, height / image.height)
            lo, hi = sole(pose)
            # Register the leading sole in both guard and recoil, as in the ground normals.
            lead = 9 if cut < 2 else 10
            save(name, pose, lo + lead if side else hi - lead, side)
    hit_names = ("react_high", "react_high_recover", "react_body", "react_body_recover",
                 "react_crouch", "react_crouch_recover")
    # G3 has a uniform slate backdrop. Its blue-gray sleeves must stay opaque.
    for side, row in enumerate(figures(ART / "sd/src/260.webp", 6, 2, backdrop_tolerance=32)):
        for cut, (name, image) in enumerate(zip(hit_names, row)):
            height = 32 if cut >= 4 else STANDING
            pose = scaled(image, height / image.height)
            lo, hi = sole(pose)
            lead = 10 if cut >= 4 else 9
            save(name, pose, lo + lead if side else hi - lead, side)
    # F1 shows only the thrower. Register the reaching hands against the same
    # 16px grab boundary, then keep the hip over the supporting boot.
    throw_pivots = ((13, 11, 10, 12), (16, 12, 11, 17))
    for side, row in enumerate(figures(ART / "sd/src/261.webp", 4, 2, backdrop_tolerance=32)):
        for cut, image in enumerate(row):
            pose = scaled(image, STANDING / image.height)
            save(f"ground_throw_{cut}", pose, throw_pivots[side][cut], side)
    # The shoulder throw turns on the second cut. Each source row follows
    # one uninterrupted throw; install each cut under its actual drawn facing.
    for start_left, row in enumerate(figures(ART / "sd/src/262.webp", 4, 2, backdrop_tolerance=32)):
        scale = STANDING / row[0].height
        for cut, image in enumerate(row):
            pose = scaled(image, scale)
            left = bool(start_left) if cut == 0 else not start_left
            save(f"ground_shoulder_{cut}", pose, center(pose), left)
    # G9 back rolls keep the row selected by the opponent.
    # Register the compact cuts at the body's centre, then the planted boots.
    for side, row in enumerate(figures(ART / "sd/src/263.webp", 4, 2, backdrop_tolerance=32)):
        guard_scale = 32 / row[3].height
        for cut, (image, scale) in enumerate(zip(row, (0.10, 0.11, guard_scale, guard_scale))):
            pose = scaled(image, scale)
            pivot = (pose.width - 1) // 2 if cut < 2 else center(pose)
            save(f"ground_roll_{cut}", pose, pivot, side)
    # Register the hip below the belt. The palm is 16px forward in both views.
    palm_pivots = ((15, 13, 13, 12), (15, 17, 17, 14))
    for side, row in enumerate(figures(ART / "sd/src/264.webp", 4, 2, backdrop_tolerance=32)):
        for cut, image in enumerate(row):
            save(f"ground_palm_{cut}", scaled(image, STANDING / row[3].height), palm_pivots[side][cut], side)
    hook_pivots = ((15, 15, 13, 13), (15, 15, 16, 13))
    for side, row in enumerate(figures(ART / "sd/src/265.webp", 4, 2, backdrop_tolerance=32)):
        for cut, image in enumerate(row):
            save(f"ground_hook_{cut}", scaled(image, STANDING / row[3].height), hook_pivots[side][cut], side)
    # G10: register the near palm as the body rolls over the planted hands.
    # The inverted figure is smaller on the source sheet; match its skull to idle.
    forward_roll_pivots = ((20, 12, 10, 11), (7, 16, 14, 11))
    for side, row in enumerate(figures(ART / "sd/src/266.webp", 4, 2, backdrop_tolerance=32)):
        for cut, image in enumerate(row):
            scale = 0.11 if cut == 1 else 32 / row[3].height
            save(f"ground_forward_roll_{cut}", scaled(image, scale), forward_roll_pivots[side][cut], side)
    # Keep both hands, sleeves and original floor pivots from sheet 141.
    # Mirror the unedited pose first so each face gets its own registered head edit.
    for name in ("slam_0", "slam_1"):
        ax, ay = anchors[name]
        with Image.open(out / (name + ".png")) as source:
            body = source.convert("RGBA")
        save(name, body, ax, ay=ay)
        save(name, body.transpose(Image.Transpose.FLIP_LEFT_RIGHT), body.width-1-ax, True, ay)
    return [(name, ax, ay) for name, (ax, ay) in anchors.items()]
