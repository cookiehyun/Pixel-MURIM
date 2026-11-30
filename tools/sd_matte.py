"""Remove sampled magenta-key ink at the exterior of the nine installed fight sets."""
from pathlib import Path

import numpy as np
from PIL import Image
from scipy.ndimage import binary_dilation


# These are exact quantized source-sheet colours. The artificial dark outline,
# violet fabric, bright blade, fire, and aura colours have separate palette entries.
MATTE = {
    "danwoo": [(20, 0, 21), (93, 2, 90)],
    "cheolsan": [(28, 0, 16), (62, 4, 40)],
    "muyeong": [(15, 0, 15), (30, 0, 31), (49, 0, 48), (24, 0, 15), (74, 0, 75)],
    "seolhwa": [(34, 4, 29)],
    "heukrim": [(27, 0, 25), (75, 11, 66), (48, 5, 39)],
    "heukrimsw": [(20, 0, 20), (29, 0, 26), (46, 1, 42), (90, 6, 87)],
    "hongryeon": [(16, 0, 13), (29, 0, 27), (87, 10, 68), (61, 7, 43)],
    "cheonma": [(88, 4, 86)], "cheonmasw": [(103, 5, 102)],
    "hyeolma": [(19, 0, 15), (35, 1, 32), (65, 6, 44), (98, 6, 64), (137, 9, 83)],
    "baekmujin": [(95, 10, 86), (39, 4, 34), (18, 0, 18)],
}


def clean(char, path):
    if char not in MATTE:
        return 0
    path = Path(path)
    with Image.open(path) as im:
        pix = np.array(im.convert("RGBA"))
    rgb = pix[:, :, :3]
    visible = pix[:, :, 3] > 0
    # Negative space between a wrist and sleeve also touched the source-sheet key.
    rim = binary_dilation(~visible, border_value=1)
    ink = (rgb == (27, 22, 38)).all(axis=2)
    rim |= binary_dilation(rim & ink, border_value=1)
    count = 0
    for color in MATTE[char]:
        pick = visible & rim & (rgb == color).all(axis=2)
        count += int(pick.sum())
        # Keep the drawing's edge coverage. Reconstruct the dark ink from the
        # green channel, which has no contribution from the (255,0,255) key.
        g = color[1]
        rgb[pick] = (g + 9, g + 8, g + 10)
    if count:
        Image.fromarray(pix).save(path)
    return count
