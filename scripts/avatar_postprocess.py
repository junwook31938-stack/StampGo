#!/usr/bin/env python3
"""
아바타 파츠 후처리 (process_assets.py 마지막 단계에서 호출, 단독 실행도 가능).

1. 두상에 미리 그려진 코/입/눈과 생성기 워터마크를 주변 피부색으로 메움 -> 표정 파츠와 이중으로 겹치지 않음
2. 복장·장갑에 박힌 사람 피부를 회색조 *_skin.png로 분리 -> 런타임에 종족 피부색으로 틴트
3. 팔 없이 그려진 NPC에 공용 팔 파츠를 소매색으로 합성

단독 실행은 원본 시트에서 대상 셀만 다시 잘라 처리하므로 여러 번 돌려도 결과가 같다.
"""

from __future__ import annotations

import math
import sys
from concurrent.futures import ProcessPoolExecutor
from typing import Dict, List, Tuple

import numpy as np
from PIL import Image, ImageChops, ImageDraw, ImageFilter

import process_assets as pa

AVATAR = pa.OUT_ROOT / "avatar"
NPCS = pa.OUT_ROOT / "sprites" / "npcs"

# 256px PNG 좌표의 타원 (cx, cy, rx, ry)
Ellipse = Tuple[int, int, int, int]
INPAINT: Dict[str, List[Ellipse]] = {
    "head_human_pale": [(172, 177, 13, 14)],
    "head_human_peach": [(172, 177, 13, 14)],
    "head_human_tan": [(168, 152, 24, 32)],
    "head_human_veteran": [(156, 158, 42, 52)],
    "head_elf_fair": [(168, 165, 12, 17)],
    "head_elf_wood": [(168, 165, 12, 17)],
    "head_dwarf_older": [(160, 205, 19, 9)],
    "head_orc_olive": [(165, 127, 29, 34), (167, 196, 23, 11)],
    "head_orc_scarred": [(153, 140, 62, 76)],
    "head_beast_bear_tawny": [(212, 220, 22, 20)],
    "boot_barbarian_fur": [(213, 168, 27, 24)],
    "npc_event_noble": [(190, 197, 14, 17)],
}

WATERMARKED = ["head_beast_bear_tawny", "boot_barbarian_fur", "npc_event_noble"]

SKIN_LAYERS = ["outfit_barbarian"]

INK = (22, 13, 7)
SKIN = (240, 196, 164)
# name: (소매색, 손 피부색, 소매 길이 비율, 가까운 어깨, 먼 어깨). 망토로 팔이 덮인 NPC는 제외.
NPC_ARMS: Dict[str, tuple] = {
    "minion_merchant_guard": ((190, 142, 58), SKIN, 0.74, (80, 160), (178, 158)),
    "minion_temple_acolyte": ((244, 240, 228), SKIN, 0.76, (86, 162), (172, 160)),
    "npc_event_courier": ((52, 82, 150), SKIN, 0.76, (92, 146), (186, 146)),
    "npc_event_innkeeper": ((232, 216, 186), SKIN, 0.5, (82, 142), (186, 144)),
    "npc_event_noble": ((104, 52, 128), SKIN, 0.76, (78, 148), (188, 146)),
    "npc_event_peddler": ((124, 90, 58), SKIN, 0.74, (104, 142), (200, 142)),
    "npc_rival_fang": (SKIN, SKIN, 0.0, None, (192, 150)),
    "npc_staff_blacksmith": (SKIN, SKIN, 0.0, (80, 140), (184, 142)),
    "npc_staff_counselor": ((238, 234, 224), SKIN, 0.62, (90, 140), (186, 140)),
    "npc_staff_healer": ((240, 234, 220), SKIN, 0.66, (84, 158), (184, 154)),
    "npc_staff_instructor": ((92, 104, 62), SKIN, 0.76, (82, 146), (180, 144)),
}
NPC_ARMOR = {
    "minion_kingdom_squire": ((98, 166), (180, 164)),
    "npc_rival_silver": ((102, 166), (182, 164)),
}


def _spec_of(name: str) -> Tuple[pa.SheetSpec, int]:
    for spec in reversed(pa.SHEET_SPECS):
        if name in spec.names:
            return spec, spec.names.index(name)
    raise KeyError(name)


def _path(name: str):
    spec, _ = _spec_of(name)
    return pa.OUT_ROOT / spec.out_subdir / f"{name}.png"


def regenerate(name: str) -> None:
    """원본 시트에서 셀 하나만 다시 크롭."""
    spec, idx = _spec_of(name)
    sheet = Image.open(pa.RAW_DIR / spec.source_file).convert("RGBA")
    cell = sheet.crop(pa.cell_box(spec, *sheet.size, idx))
    mode = (spec.cell_modes or {}).get(name, spec.mode)
    pa.save_png(pa.trim_and_fit(pa.apply_mode(cell, mode), spec.size, spec.padding_ratio), _path(name))


def inpaint(img: Image.Image, ellipses: List[Ellipse]) -> Image.Image:
    """타원 내부 RGB를 경계색에서 라플라스 확산으로 메움. 외곽선(타원과 실루엣 경계)은 알파로 보호."""
    arr = np.array(img).astype(np.float32)
    h, w = arr.shape[:2]
    yy, xx = np.mgrid[0:h, 0:w]
    mask = np.zeros((h, w), dtype=bool)
    for cx, cy, rx, ry in ellipses:
        mask |= ((xx - cx) / rx) ** 2 + ((yy - cy) / ry) ** 2 <= 1
    inside = np.array(img.getchannel("A").point(lambda a: 255 if a > 250 else 0).filter(ImageFilter.MinFilter(9))) > 0
    mask &= inside
    if not mask.any():
        return img
    rgb = arr[:, :, :3]
    known = inside & ~mask
    # 경계의 잉크선이 번지지 않도록 어두운 이웃은 확산 소스에서 제외
    luma = rgb.mean(axis=2)
    known &= luma > np.median(luma[known]) * 0.62
    weight = known.astype(np.float32)
    ys, xs = np.where(mask)
    y0, y1, x0, x1 = max(ys.min() - 6, 1), min(ys.max() + 7, h - 1), max(xs.min() - 6, 1), min(xs.max() + 7, w - 1)
    sub, wt, m = rgb[y0:y1, x0:x1].copy(), weight[y0:y1, x0:x1], mask[y0:y1, x0:x1]
    sub[m] = sub[wt > 0].mean(axis=0)
    solid = np.maximum(wt, m.astype(np.float32))
    for _ in range(1500):
        acc = np.zeros_like(sub)
        cnt = np.zeros(solid.shape, dtype=np.float32)
        for axis, step in ((0, 1), (0, -1), (1, 1), (1, -1)):
            acc += np.roll(sub * solid[:, :, None], step, axis)
            cnt += np.roll(solid, step, axis)
        sub[m] = (acc / np.maximum(cnt, 1)[:, :, None])[m]
    rgb[y0:y1, x0:x1][m] = sub[m]
    return Image.fromarray(arr.clip(0, 255).astype(np.uint8), "RGBA")


def reink_rim(img: Image.Image, ellipses: List[Ellipse]) -> Image.Image:
    """워터마크에 하얗게 바랜 외곽선을 잉크색으로 복구."""
    arr = np.array(img)
    yy, xx = np.mgrid[0 : arr.shape[0], 0 : arr.shape[1]]
    near = np.zeros(arr.shape[:2], dtype=bool)
    for cx, cy, rx, ry in ellipses:
        near |= ((xx - cx) / rx) ** 2 + ((yy - cy) / ry) ** 2 <= 1
    alpha = img.getchannel("A").point(lambda a: 255 if a > 60 else 0)
    core = np.array(alpha.filter(ImageFilter.MinFilter(7))) > 0
    rim = near & ~core & (arr[:, :, 3] > 60)
    arr[rim, :3] = (52, 30, 20)
    arr[rim & (np.array(alpha.filter(ImageFilter.MinFilter(3))) > 0), 3] = 255
    return Image.fromarray(arr, "RGBA")


def skin_layer(img: Image.Image) -> Image.Image:
    arr = np.array(img).astype(np.float32)
    r, g, b, a = (arr[:, :, i] for i in range(4))
    # 살색: 밝고 R>G>B이며 모피/가죽보다 명도가 높음
    m = (a > 200) & (r > 150) & (r - g > 42) & (r - g < 95) & (g - b > 12) & (g - b < 62) & (r - b > 62)
    mask = Image.fromarray((m * 255).astype(np.uint8)).filter(ImageFilter.MedianFilter(5)).filter(ImageFilter.MaxFilter(3))
    luma = 0.35 * r + 0.45 * g + 0.2 * b
    ref = np.percentile(luma[m], 80) if m.any() else 255
    gray = (luma / ref * 240).clip(0, 255).astype(np.uint8)
    return Image.merge("RGBA", [Image.fromarray(gray)] * 3 + [mask.filter(ImageFilter.GaussianBlur(0.6))])


def horn_layer(img: Image.Image, crimson: bool) -> Image.Image:
    """뿔만 분리 -> 런타임에 머리카락 위에 다시 그림."""
    arr = np.array(img).astype(np.int16)
    r, g, b, a = (arr[:, :, i] for i in range(4))
    dark = (r < 165) & (r - g < 70) if crimson else (r + g + b < 330)
    m = (a > 120) & dark
    m[112:] = False
    solid = Image.fromarray((m * 255).astype(np.uint8))
    solid = solid.filter(ImageFilter.MaxFilter(5)).filter(ImageFilter.MinFilter(13)).filter(ImageFilter.MaxFilter(11))
    out = img.copy()
    out.putalpha(ImageChops.multiply(solid.filter(ImageFilter.GaussianBlur(0.6)), img.getchannel("A")))
    return out


SS = 3  # NPC 팔 합성 슈퍼샘플링


def _arm_piece(src: Image.Image, near: bool) -> Image.Image:
    half = Image.new("RGBA", src.size, (0, 0, 0, 0))
    box = (0, 0, 128, 256) if near else (128, 0, 256, 256)
    half.paste(src.crop(box), box[:2])
    return half


def _tint(img: Image.Image, color: Tuple[int, int, int]) -> Image.Image:
    rgb = ImageChops.multiply(img.convert("RGB"), Image.new("RGB", img.size, color))
    out = rgb.convert("RGBA")
    out.putalpha(img.getchannel("A"))
    return out


def _place(piece: Image.Image, pivot, target, scale: float, deg: float) -> Image.Image:
    """piece의 pivot이 NPC 캔버스 target에 오도록 배치 (양수 deg = 화면상 시계 방향)."""
    k = scale * SS
    c, s = math.cos(math.radians(deg)) / k, math.sin(math.radians(deg)) / k
    tx, ty = target[0] * SS, target[1] * SS
    coef = (c, s, pivot[0] - c * tx - s * ty, -s, c, pivot[1] + s * tx - c * ty)
    return piece.transform((256 * SS, 256 * SS), Image.Transform.AFFINE, coef, Image.Resampling.BICUBIC)


def _outlined(layer: Image.Image) -> Image.Image:
    alpha = layer.getchannel("A").filter(ImageFilter.MaxFilter(7))
    ink = Image.new("RGBA", layer.size, INK + (0,))
    ink.putalpha(alpha)
    return Image.alpha_composite(ink, layer)


def npc_with_arms(name: str, base: Image.Image) -> Image.Image:
    big = base.resize((256 * SS, 256 * SS), Image.Resampling.LANCZOS)
    under = Image.new("RGBA", big.size, (0, 0, 0, 0))
    over = under.copy()
    armor = name in NPC_ARMOR
    if armor:
        src = Image.open(_path("arm_knight_gauntlet")).convert("RGBA")
        shoulders = NPC_ARMOR[name]
        pivots, scale = ((76, 50), (170, 50)), 0.25
    else:
        src = Image.open(_path("arm_base_idle")).convert("RGBA")
        sleeve, skin, ratio, *shoulders = NPC_ARMS[name]
        pivots, scale = ((82, 56), (180, 56)), 0.34
    for near, shoulder, pivot in zip((True, False), shoulders, pivots):
        if shoulder is None:
            continue
        piece = _arm_piece(src, near)
        if not armor:
            cuff = int(38 + 180 * ratio)
            hand = _tint(piece, skin)
            if ratio > 0:
                cloth = _tint(piece, sleeve)
                d = ImageDraw.Draw(cloth)
                d.rectangle((0, cuff, 256, cuff + 6), fill=INK + (255,))
                cloth.putalpha(ImageChops.multiply(cloth.getchannel("A"), piece.getchannel("A")))
                hand.paste(cloth.crop((0, 0, 256, cuff + 6)), (0, 0))
            if near:  # 열린 어깨 절단면을 둥글게 마감
                ImageDraw.Draw(hand).ellipse((60, 36, 104, 84), fill=(sleeve if ratio > 0 else skin) + (255,))
            piece = hand
        placed = _place(piece, pivot, shoulder, scale, 8 if near else -14)
        if near:
            over = Image.alpha_composite(over, _outlined(placed))
        else:
            under = Image.alpha_composite(under, _outlined(placed))
    out = Image.alpha_composite(Image.alpha_composite(under, big), over)
    return out.resize((256, 256), Image.Resampling.LANCZOS)


def process_one(name: str, regen: bool) -> str:
    if regen:
        regenerate(name)
    path = _path(name)
    img = Image.open(path).convert("RGBA")
    if name in INPAINT:
        img = inpaint(img, INPAINT[name])
        if name in WATERMARKED:
            img = reink_rim(img, INPAINT[name])
    if name == "head_tiefling_crimson":  # 말린 뿔 안쪽에 갇힌 흰 배경
        arr = np.array(img)
        hole = pa._dist_to_white(arr[:, :, :3]) < 60
        hole[:, 90:] = False
        arr[hole, 3] = 0
        img = Image.fromarray(arr, "RGBA")
    if name in NPC_ARMS or name in NPC_ARMOR:
        img = npc_with_arms(name, img)
    pa.save_png(img, path)
    if name.startswith("head_tiefling_"):
        pa.save_png(horn_layer(img, "crimson" in name), path.with_name(f"{name}_horns.png"))
    if name in SKIN_LAYERS:
        pa.save_png(skin_layer(img), path.with_name(f"{name}_skin.png"))
    return name


def postprocess_all(regen: bool = False, only: List[str] | None = None) -> None:
    targets = [*INPAINT, *SKIN_LAYERS, "head_tiefling_crimson", "head_tiefling_violet", *NPC_ARMS, *NPC_ARMOR]
    if regen:
        base_race = next(s for s in pa.SHEET_SPECS if s.out_subdir == "avatar/base_race")
        targets += [*base_race.names, "hatf_cleric_coif"]
    targets = [n for n in dict.fromkeys(targets) if not only or n in only]
    with ProcessPoolExecutor(max_workers=4) as pool:
        for name in pool.map(process_one, targets, [regen] * len(targets)):
            print(f"  [POST] {name}")


if __name__ == "__main__":
    postprocess_all(regen=True, only=sys.argv[1:] or None)
