"""Measure approved Danwoo body proportions and check eyes on every deployed fight view."""
import argparse
import csv
import hashlib
from collections import Counter
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

from danwoo_eyes import archived_views, eye_marks, idle_eyes

ROOT = Path(__file__).resolve().parents[1]
HI = ROOT / "web/data/hi"
AUDIT = ROOT / "evidence/danwoo-size"
CURRENT = ROOT / "evidence/danwoo-head-correction"
HEAD_METRICS = {"머리폭", "머리높이"}
BOXES = ("head", "bun", "eye", "eye2", "shoulder", "belt", "arm", "fist",
         "shin_w", "shin_h", "boot", "kick_boot", "palm", "knot_center", "idle_rear_boot", "ribbon_extents")
DIMS = {"head": "머리", "bun": "상투포함", "eye": "눈", "eye2": "둘째눈",
        "boot": "신발", "kick_boot": "차는신발"}
SPANS = {"shoulder": "어깨폭≈", "belt": "보이는띠폭", "arm": "팔뚝굵기", "fist": "주먹굵기",
         "shin_w": "정강이폭", "shin_h": "정강이높이≈", "palm": "편손두께"}
GROUPS = ("A 대기", "A 전환", "A 전진", "A 후진", "A 대시", "A 백대시", "A 앉기",
          "B1", "B2", "B3", "B4", "C1", "C2", "C3", "C4", "D1", "D2", "D3",
          "E1", "E2", "E3", "E4", "F1", "F2", "G1", "G3", "G6", "G7", "G8", "G9", "G10", "H1", "H2")
REUSE = {"D3": ("ground_clp_0", "ground_df1_1", "ground_df1_2"),
         "E3": ("ground_ws4_1", "ground_ws4_2", "ground_ws4_3")}
A_LABELS = dict(zip(GROUPS[:7], ("idle", "turn", "walk", "retreat", "dash", "backdash", "squat")))


def approved_frames():
    manifest = {}
    for line in (HI / "manifest.txt").read_text().splitlines():
        parts = line.split()
        if len(parts) == 5 and parts[0].startswith("danwoo.") and parts[4] == "fight":
            manifest[parts[0].split(".", 1)[1]] = (parts[1], int(parts[2]), int(parts[3]))
    # Legacy poses also have mirrored variants with left-facing ink.
    mirrors = {key.split(".")[1] for key, mark in eye_marks().items() if mark["source"] == "sd-mirror"}
    names = {entry[:-2] for entry in manifest if entry.endswith("_L")} - mirrors
    return {name: manifest[name] for base in names for name in (base, base + "_L")}


def load_frames(landmarks=CURRENT / "landmarks.csv"):
    with landmarks.open(encoding="utf-8") as source:
        marks = {row["sprite"]: row for row in csv.DictReader(source)}
    assets = approved_frames()
    if marks.keys() != assets.keys():
        raise ValueError(f"표식과 양방향 등록 목록 차이: {sorted(marks.keys() ^ assets.keys())}")
    atlas = {}
    for line in (HI / "atlas.txt").read_text().splitlines():
        path, *values = line.split()
        atlas[path] = tuple(map(int, values))
    pages, frames = {}, {}
    for name, row in marks.items():
        path, ax, ay = assets[name]
        page, x, y, w, h = atlas[path]
        if page not in pages:
            pages[page] = Image.open(HI / f"atlas_{page}.png").convert("RGBA")
        im = pages[page].crop((x, y, x + w, y + h))
        if im.tobytes() != Image.open(HI / path).convert("RGBA").tobytes():
            raise ValueError(f"{name}: 아틀라스와 설치 PNG 불일치")
        if hashlib.sha256(im.tobytes()).hexdigest() != row["rgba_sha256"]:
            raise ValueError(f"{name}: 도트 변경. 측정 좌표를 검토하고 서명을 갱신하세요.")
        boxes = {}
        for part in BOXES:
            if row[part]:
                l, t, r, b = map(int, row[part].split())
                if not (0 <= l <= r < w and 0 <= t <= b < h):
                    raise ValueError(f"{name}.{part}: 원본 도트 밖의 표식")
                boxes[part] = (l, t, r, b)
        frames[name] = dict(row=row, image=im, boxes=boxes, ax=ax, ay=ay)
    return frames


def check_master_heads(frames):
    folder = ROOT / "docs/art/sd/danwoo-heads"
    # The idle skull occupies 13×13. Its authored knot and ties fill an 18×16 layer.
    stamps = [line.split() for line in (folder / "cells.txt").read_text().splitlines()]
    for side, suffix in (("right", ""), ("left", "_L")):
        master = Image.open(folder / (side + "-open.png")).convert("RGBA")
        alpha = master.getchannel("A")
        idle = frames["stance" + suffix]
        x = min(idle["boxes"][part][0] for part in ("bun", "ribbon_extents"))
        if master.size != (18, 16):
            raise ValueError(f"{side}: 기준 머리의 외곽 크기를 확인하세요")
        targets = [(name, int(pos[0]), int(pos[1])) for name, *pos in stamps
                   if pos != ["-"] and name.endswith("_L") == bool(suffix)]
        for name, left, top in [("stance" + suffix, x, 0), *targets]:
            crop = frames[name]["image"].crop((left, top, left+master.width, top+master.height))
            if Image.composite(master, crop, alpha).tobytes() != crop.tobytes():
                raise ValueError(f"{name}: 기준 머리와 설치된 도트 차이")


def classic_pixels():
    """Read the same native palette and row order as the web sprite loader."""
    images = {}
    for actor in ("danwoo", "danwoo_chp"):
        lines = iter((HI.parent / (actor + ".txt")).read_text().splitlines())
        palette = {".": (0, 0, 0, 0)}
        for line in lines:
            p = line.split()
            if not p:
                continue
            if p[0] == "PAL":
                palette[p[1]] = (*bytes.fromhex(p[2]), 255)
            elif p[0] == "SPRITE":
                width, height = map(int, p[2:4])
                im = Image.new("RGBA", (width, height))
                im.putdata([palette[c] for _ in range(height) for c in next(lines)])
                images[actor + "." + p[1]] = im
    return images


def check_eyes(frames):
    retired = {"danwoo." + name for name in archived_views()}
    # The palette templates for story clones are not deployed Danwoo SD views.
    images = {name:im for name, im in classic_pixels().items() if name not in retired}
    atlas = {p[0]: tuple(map(int, p[1:])) for line in (HI / "atlas.txt").read_text().splitlines()
             if (p := line.split())}
    pages = {}
    for line in (HI / "manifest.txt").read_text().splitlines():
        p = line.split()
        if len(p) != 5 or p[4] != "fight" or p[0].split(".")[0] not in ("danwoo", "danwoo_chp"):
            continue
        if p[0].endswith("__fx"):
            continue  # Detached wind overlay, never a body or face.
        if p[0] in retired:
            raise ValueError(f"{p[0]}: 보관 그림이 대전 매니페스트에 등록되어 있습니다")
        page, x, y, w, h = atlas[p[1]]
        if page not in pages:
            pages[page] = Image.open(HI / f"atlas_{page}.png").convert("RGBA")
        pixels = pages[page].crop((x, y, x+w, y+h))
        native = Image.open(HI / p[1]).convert("RGBA")
        if native.size != pixels.size or native.tobytes() != pixels.tobytes():
            raise ValueError(f"{p[0]}: 설치 PNG와 아틀라스가 다릅니다")
        images[p[0]] = pixels

    marks = {}
    occluded = set()
    allmarks = eye_marks()
    for name, r in allmarks.items():
        if r["source"] == "mirror-L":
            # A hand-edited left view of an sd-mirror pose whose eye no longer sits at the mirrored spot.
            marks[name] = (int(r["x"]), int(r["y"]))
            continue
        if r["source"] in ("approved", "retained"):
            frame = frames[name.split(".")[1]]
            if frame["row"]["eye_status"] == "완전 가림":
                if r["x"] or r["y"] or r["retouch"] or "eye" in frame["boxes"]:
                    raise ValueError(f"{name}: 가려진 얼굴에 눈 표식이 있습니다")
                occluded.add(name)
                continue
        x, y = int(r["x"]), int(r["y"])
        if name not in retired:
            marks[name] = (x, y)
        if r["source"] in ("approved", "retained"):
            if frames[name.split(".")[1]]["boxes"]["eye"] != (x, y, x, y+1):
                raise ValueError(f"{name}: 머리 표식과 눈 좌표가 다릅니다")
        elif name + "_L" not in retired and name + "_L" not in allmarks:
            marks[name + "_L"] = (images[name + "_L"].width-1-x, y)
    if (marks.keys() | occluded) != images.keys():
        raise ValueError(f"대전 프레임 눈 표식 누락 또는 잉여: {sorted((marks.keys() | occluded) ^ images.keys())}")
    brushes = idle_eyes()
    for name, (x, y) in marks.items():
        im = images[name]
        brush = brushes[name.endswith("_L")]
        if not (0 < x < im.width-1 and 0 < y < im.height-2):
            raise ValueError(f"{name}: 얼굴 밖의 눈 표식 ({x}, {y})")
        if im.crop((x, y, x+1, y+2)).tobytes() != brush.tobytes():
            raise ValueError(f"{name}: ({x}, {y}) 대기 눈 1×2 RGBA 불일치")
        # Read the actual cheek immediately around the stroke to catch a third pixel or a frown.
        for j in range(y-1, y+3):
            for i in range(x-1, x+2):
                if i == x and j in (y, y+1):
                    continue
                r, g, b, alpha = im.getpixel((i, j))
                if alpha >= 128 and max(r, g, b) < 75:
                    raise ValueError(f"{name}: ({i}, {j})에서 눈과 주변 윤곽이 붙었습니다")
    return len(marks), len(occluded)


def sequence(frames):
    # Names in the landmark file follow the cuts in the approved sheet.
    groups = list(GROUPS) + sorted({f["row"]["group"] for f in frames.values()} - set(GROUPS))
    for group in groups:
        if group in REUSE:
            names = REUSE[group]
        else:
            names = [n for n, f in frames.items() if f["row"]["group"] == group and f["row"]["view"] == "R"]
        if group == "G8":
            names = ["down_prone", *names]
        for i, name in enumerate(names):
            yield group, i + 1, name


def center(rect):
    x, y, u, v = rect
    return (x + u) / 2, (y + v) / 2


def measurements(frame):
    boxes = frame["boxes"]
    values = {}
    for key, label in DIMS.items():
        rect = boxes.get(key)
        values[label + "폭"] = rect[2] - rect[0] + 1 if rect else None
        values[label + "높이"] = rect[3] - rect[1] + 1 if rect else None
    # Also report the full red headband including its loose ends in both head conventions.
    tail = boxes["ribbon_extents"]
    for key, label in (("head", "끈끝포함머리"), ("bun", "끈끝과상투포함")):
        l, t, r, b = boxes[key]
        values[label + "폭"] = max(r, tail[2]) - min(l, tail[0]) + 1
        values[label + "높이"] = max(b, tail[3]) - min(t, tail[1]) + 1
    if frame["row"]["eye_status"] == "원화 눈이 축소 중 소실":
        values["눈폭"] = values["눈높이"] = 0
    for key, label in SPANS.items():
        rect = boxes.get(key)
        values[label] = max(rect[2] - rect[0], rect[3] - rect[1]) + 1 if rect else None
    values["눈사이중심거리"] = (abs(center(boxes["eye"])[0] - center(boxes["eye2"])[0])
                                  if "eye2" in boxes else None)
    _, t, _, b = frame["image"].getchannel("A").getbbox()
    values.update({"전체키": b - t, "발원점Y": frame["ay"], "하단−발원점": b - 1 - frame["ay"]})
    return values


def measured_tables(frames):
    uses = {}
    for group, cut, name in sequence(frames):
        uses.setdefault(name, []).append(f"{group}/{cut}")
    rows, differences = [], []
    for name, f in frames.items():
        side = f["row"]["view"]
        ref = "stance_L" if side == "L" else "stance"
        base_values = measurements(frames[ref])
        # In Danwoo's stance the left foot leads. Match kicks to the same anatomical foot.
        boot = "idle_rear_boot" if f["row"]["group"] in ("B4", "C4", "D2", "E4") else "boot"
        left, top, right, bottom = frames[ref]["boxes"][boot]
        base_values["차는신발폭"], base_values["차는신발높이"] = right-left+1, bottom-top+1
        values = measurements(f)
        movement = " · ".join(uses[name.removesuffix("_L")])
        rows.append({"사용처/순서": movement, "프레임": name, "방향": side, "기준": ref,
                     "자세": f["row"]["posture"], "눈 표시": f["row"]["eye_status"], "발원점X": f["ax"], **values})
        for metric, value in values.items():
            base = base_values[metric]
            if value is None or base is None or abs(value - base) < 1:
                continue
            diff = value - base
            differences.append({"사용처/순서": movement, "프레임": name, "방향": side,
                                "항목": metric, "기준": ref, "기준값": base, "실제값": value, "차이px": diff,
                                "검토": "2px 이상" if abs(diff) > 1 else "1px"})
    return rows, differences


def write_csv(path, rows):
    with path.open("w", encoding="utf-8", newline="") as out:
        writer = csv.DictWriter(out, fieldnames=rows[0], lineterminator="\n")
        writer.writeheader()
        writer.writerows(rows)


def font(size):
    return ImageFont.truetype("DejaVuSans.ttf", size)


def comparison(frames, path):
    cuts = list(sequence(frames))
    z = 3
    # Common root for all cuts, including cuts with both feet above that root.
    left = max(f["ax"] for f in frames.values()) + 3
    right = max(f["image"].width - f["ax"] for f in frames.values()) + 3
    top = max(f["ay"] for f in frames.values()) + 3
    bottom = max(f["image"].height - f["ay"] for f in frames.values()) + 2
    cw, rh = (left + right) * z, (top + bottom) * z + 53
    band = 38
    sheet = Image.new("RGB", (len(cuts)*cw, band + 2*rh), "#17202b")
    d = ImageDraw.Draw(sheet)
    label, title = font(13), font(18)
    legend = "DANWOO   /   3x native pixels    |    solid cyan: idle skull    |    dashed gold: idle with topknot    |    crosses: game foot origins"
    # Repeat the key so it stays in view when scrolling the wide strip at 100%.
    for col in range(0, len(cuts), 10):
        d.text((col*cw+9, 10), legend, font=title, fill="white")
    for col, (group, cut, name) in enumerate(cuts):
        for idx, side in enumerate(("", "_L")):
            f = frames[name + side]
            x, y = col*cw, band + idx*rh
            d.rectangle((x,y,x+cw-2,y+rh-2), fill=("#293441" if col%2 else "#303d4c"))
            origin_x, baseline = x + left*z, y + 42 + top*z
            d.line((x,baseline+z,x+cw-1,baseline+z), fill="#8c9baa")
            im = f["image"].resize((f["image"].width*z, f["image"].height*z), Image.Resampling.NEAREST)
            ox, oy = origin_x - f["ax"]*z, baseline - f["ay"]*z
            sheet.paste(im, (ox,oy), im)
            ref = frames["stance"+side]["boxes"]
            # Centre each idle-size outline on its corresponding observed anatomical box.
            for key, color in (("bun", "#ffd071"), ("head", "#5ae0e7")):
                col_x, col_y = center(f["boxes"][key])
                w, h = ref[key][2]-ref[key][0]+1, ref[key][3]-ref[key][1]+1
                l = round(ox+(col_x-(w-1)/2)*z)
                t = round(oy+(col_y-(h-1)/2)*z)
                r, b = l+w*z-1, t+h*z-1
                if key == "head":
                    d.rectangle((l,t,r,b),outline=color)
                else:
                    for a in range(l,r+1,6):
                        for yy in (t,b):
                            d.line((a,yy,min(a+2,r),yy),fill=color)
                    for a in range(t,b+1,6):
                        for xx in (l,r):
                            d.line((xx,a,xx,min(a+2,b)),fill=color)
            d.line((origin_x-3,baseline+2,origin_x+6,baseline+2),fill="white")
            d.line((origin_x+2,baseline-2,origin_x+2,baseline+6),fill="white")
            g = A_LABELS.get(group,group)
            direction = "LEFT" if idx else "RIGHT"
            d.text((x+6,y+3), f"{direction}    {g}/{cut}", font=label, fill="white")
            d.text((x+6,y+20), name.removeprefix("ground_"), font=label, fill="#c6d4e2")
    sheet.save(path)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, help="write the two measurement tables and the comparison PNG")
    parser.add_argument("--warnings", action="store_true", help="show head differences over 1px and other differences over 2px")
    args = parser.parse_args()
    try:
        frames = load_frames()
        check_master_heads(frames)
        eye_count, hidden = check_eyes(frames)
    except ValueError as exc:
        parser.exit(1, f"검토 필요: {exc}\n")
    rows, differences = measured_tables(frames)
    head_warnings = [r for r in differences if r["항목"] in HEAD_METRICS and abs(r["차이px"]) > 1]
    other_warnings = [r for r in differences if r["항목"] not in HEAD_METRICS and abs(r["차이px"]) > 2]
    warnings = head_warnings + other_warnings
    if args.warnings:
        for r in warnings:
            print(r["프레임"], r["항목"], r["기준값"], "→", r["실제값"])
    if args.out:
        args.out.mkdir(parents=True, exist_ok=True)
        write_csv(args.out / "frames.csv", rows)
        write_csv(args.out / "differences.csv", differences)
        comparison(frames, args.out / "danwoo-size-comparison.png")
    print(f"{eye_count} visible eyes match the facing idle 1x2 RGBA, 0 mismatches; {hidden} fully occluded views")
    counts = Counter(r["방향"] for r in rows)
    print(f'{counts["R"]} R + {counts["L"]} L, {len(differences)} differences >= 1 px, {len(head_warnings)} head flags > 1 px, {len(other_warnings)} other flags > 2 px')

    if head_warnings:
        parser.exit(1, "머리통 허용차 초과: 해당 컷의 실제 도트를 검토하세요.\n")


if __name__ == "__main__":
    main()
