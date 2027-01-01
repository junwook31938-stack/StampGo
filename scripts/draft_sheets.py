#!/usr/bin/env python3
"""
파츠 초안 시트: 파이썬으로 그리고(draw), 고정 격자 그대로 잘라 게임에 적용한다(apply).

  python scripts/draft_sheets.py          # 시트가 없으면 그리고, 게임 PNG로 적용
  python scripts/draft_sheets.py --redraw # 초안을 처음부터 다시 그림 (같은 이름의 시트를 덮어씀)

AI나 손으로 다시 그린 시트를 같은 파일 이름으로 바꿔 넣고 첫 번째 명령을 실행하면 그대로 교체된다.
셀을 자르거나 확대하지 않으므로 셀 안에서의 위치와 크기가 곧 게임 속 위치와 크기다.
배경은 투명 또는 단색(#FF00FF)이어야 한다.
"""

from __future__ import annotations

import math
import sys
from typing import Callable, Dict, List, Sequence, Tuple

import numpy as np
from PIL import Image, ImageChops, ImageDraw, ImageFilter, ImageFont

import process_assets as pa
from unit_bodies import BARBARIAN_CHEST, BODY_CELLS
from unit_heads import BACK_HAIR, UNIT_CELLS, UNIT_CELLS_2

DRAFT_DIR = pa.RAW_DIR / "클로드 초안 시트"
AVATAR = pa.OUT_ROOT / "avatar"
INK = (30, 18, 12)
PX = 2  # 시트 1셀 = 256 좌표계의 2배
SS = 3  # 그릴 때의 슈퍼샘플링
K = PX * SS
Pt = Tuple[float, float]
Color = Tuple[int, int, int]


# ---------------------------------------------------------------- 그리기 도구


def smooth(pts: Sequence[Pt], closed: bool = True, n: int = 14) -> List[Pt]:
    """점들을 지나는 Catmull-Rom 곡선."""
    p = list(pts)
    m = len(p)
    out: List[Pt] = []
    for i in range(m if closed else m - 1):
        a, b, c, d = (
            (p[(i - 1) % m], p[i], p[(i + 1) % m], p[(i + 2) % m])
            if closed
            else (p[max(i - 1, 0)], p[i], p[i + 1], p[min(i + 2, m - 1)])
        )
        for j in range(n):
            t = j / n
            out.append(tuple(
                0.5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t
                       + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t ** 3)
                for k in (0, 1)
            ))
    if not closed:
        out.append(p[-1])
    return out


def arcs(pts: Sequence[Tuple[float, float, float]]) -> List[Pt]:
    """(x, y, 불룩함) 목록 -> 뾰족한 모서리와 휜 변을 가진 도형 (머리카락·털용)."""
    out: List[Pt] = []
    for i, (x, y, b) in enumerate(pts):
        nx, ny, _ = pts[(i + 1) % len(pts)]
        mx, my = (x + nx) / 2 + (ny - y) * b, (y + ny) / 2 - (nx - x) * b
        for j in range(12):
            t = j / 12
            out.append(((1 - t) ** 2 * x + 2 * t * (1 - t) * mx + t * t * nx,
                        (1 - t) ** 2 * y + 2 * t * (1 - t) * my + t * t * ny))
    return out


def ell(cx: float, cy: float, rx: float, ry: float, deg: float = 0) -> List[Pt]:
    c, s = math.cos(math.radians(deg)), math.sin(math.radians(deg))
    return [(cx + rx * math.cos(a) * c - ry * math.sin(a) * s, cy + rx * math.cos(a) * s + ry * math.sin(a) * c)
            for a in (i * math.tau / 48 for i in range(48))]


def mix(c: Color, k: float) -> Color:
    """k<1 어둡게, k>1 밝게."""
    if k <= 1:
        return tuple(int(v * k) for v in c)  # type: ignore[return-value]
    return tuple(int(v + (255 - v) * (k - 1)) for v in c)  # type: ignore[return-value]


class Art:
    def __init__(self, w: int, h: int, base: Image.Image | None = None):
        self.size = (w * K, h * K)
        self.img = base.resize(self.size, Image.Resampling.LANCZOS) if base else Image.new("RGBA", self.size, (0, 0, 0, 0))

    def mask(self, poly: Sequence[Pt]) -> Image.Image:
        m = Image.new("L", self.size, 0)
        ImageDraw.Draw(m).polygon([(x * K, y * K) for x, y in poly], fill=255)
        return m

    def paint(self, mask: Image.Image, color: Color, alpha: float = 1.0) -> None:
        if alpha < 1:
            mask = mask.point(lambda v: int(v * alpha))
        layer = Image.new("RGBA", self.size, color + (0,))
        layer.putalpha(mask)
        self.img = Image.alpha_composite(self.img, layer)

    def line(self, pts: Sequence[Pt], width: float = 2.2, color: Color = INK, clip: Image.Image | None = None,
             taper: bool = False, alpha: float = 1.0) -> None:
        m = Image.new("L", self.size, 0)
        d = ImageDraw.Draw(m)
        n = len(pts)
        for i, (x, y) in enumerate(pts):
            w = width * (0.35 + 0.65 * math.sin(math.pi * (i + 0.5) / n)) if taper else width
            r = w * K / 2
            steps = 1
            if i + 1 < n:
                steps = max(1, int(math.dist((x, y), pts[i + 1]) * K / max(1.0, r * 0.5)))
            for j in range(steps):
                t = j / steps
                px, py = (x, y) if i + 1 == n else (x + (pts[i + 1][0] - x) * t, y + (pts[i + 1][1] - y) * t)
                d.ellipse((px * K - r, py * K - r, px * K + r, py * K + r), fill=255)
        self.paint(ImageChops.multiply(m, clip) if clip else m, color, alpha)

    def shape(self, poly: Sequence[Pt], color: Color, shade: float = 0.78, depth: float = 6, line: float = 3.2,
              light: float = 1.28, clip: Image.Image | None = None) -> Image.Image:
        """왼쪽 위에서 빛을 받는 셀 셰이딩 도형 + 잉크 외곽선. 도형 마스크를 돌려준다."""
        m = self.mask(poly)
        if clip:
            m = ImageChops.multiply(m, clip)
        self.paint(m, color)
        if depth:
            lit = ImageChops.offset(m, int(-depth * K), int(-depth * 0.45 * K))
            self.paint(ImageChops.subtract(m, lit), mix(color, shade))
            rim = ImageChops.subtract(m, ImageChops.offset(m, int(depth * 0.55 * K), int(depth * 0.3 * K)))
            self.paint(ImageChops.multiply(rim, m).filter(ImageFilter.GaussianBlur(K)), mix(color, light), 0.55)
        if line:
            self.line([*poly, poly[0]], line, clip=clip)
        return m

    def done(self) -> Image.Image:
        return self.img.resize((self.size[0] // SS, self.size[1] // SS), Image.Resampling.LANCZOS)


# ---------------------------------------------------------------- 1. 팔


GRAY = (229, 229, 229)


class Limb:
    """어깨(t=0)에서 손목(t=1)까지의 중심선과 반폭. 모든 소매가 같은 팔 위에 그려진다."""

    def __init__(self, near: bool):
        self.near = near
        if near:
            axis = [(82, 40), (76, 84), (68, 128), (66, 176)]
            self.half = [20, 18.5, 16, 12]
            self.fist = (66, 196)
        else:
            axis = [(48, 40), (53, 84), (53, 128), (48, 176)]
            self.half = [16, 15, 13.5, 11]
            self.fist = (48, 196)
        self.axis = smooth(axis, closed=False, n=20)

    def at(self, t: float, side: float = 0, grow: float = 0) -> Pt:
        i = min(max(t, 0), 1) * (len(self.axis) - 1)
        a = int(min(i, len(self.axis) - 2))
        f = i - a
        (x0, y0), (x1, y1) = self.axis[a], self.axis[a + 1]
        h = np.interp(t, [0, 1 / 3, 2 / 3, 1], self.half) + grow
        L = math.dist((x0, y0), (x1, y1))
        nx, ny = (y1 - y0) / L, -(x1 - x0) / L
        extra = (t - 1) * L * (len(self.axis) - 1) if t > 1 else 0
        return (x0 + (x1 - x0) * f + nx * h * side, y0 + (y1 - y0) * f + ny * h * side + extra)

    def tube(self, t0: float, t1: float, g0: float = 0, g1: float = 0, bow: float = 4, top: float = 0) -> List[Pt]:
        """t0~t1 구간을 감싸는 통. bow = 아래 단이 둥글게 처지는 정도."""
        n = 16
        ts = [t0 + (t1 - t0) * i / n for i in range(n + 1)]
        g = lambda t: g0 + (g1 - g0) * (t - t0) / (t1 - t0)
        right = [self.at(t, 1, g(t)) for t in ts]
        left = [self.at(t, -1, g(t)) for t in reversed(ts)]
        cap = lambda a, b, sag: [(a[0] + (b[0] - a[0]) * i / 8, a[1] + (b[1] - a[1]) * i / 8 + sag * math.sin(math.pi * i / 8)) for i in range(1, 8)]
        return right + cap(right[-1], left[0], bow) + left + cap(left[-1], right[0], -top)


def fist(a: Art, L: Limb, color: Color = GRAY) -> None:
    """가로로 놓인 손잡이를 감아쥔 주먹 (먼 팔은 무기를, 가까운 팔은 가볍게 쥔 모양)."""
    x, y = L.fist
    k = 1 if L.near else 0.9
    a.shape(smooth([(x - 13 * k, y - 20), (x + 12 * k, y - 20), (x + 19 * k, y - 5), (x + 18 * k, y + 9), (x - 18 * k, y + 9), (x - 19 * k, y - 5)]),
            color, depth=5)
    for i in range(4):
        fx = x + (-13.5 + i * 9) * k
        a.shape(smooth([(fx - 5 * k, y + 1), (fx + 5 * k, y + 1), (fx + 5.2 * k, y + 15 - abs(i - 1.3)), (fx, y + 19 - abs(i - 1.3)), (fx - 5.2 * k, y + 15 - abs(i - 1.3))]),
                color, depth=2.4, line=2.4)
    s = 1 if L.near else -1
    a.shape(smooth([(x + 17 * k * s, y - 9), (x + 20 * k * s, y + 2), (x + 8 * k * s, y + 9), (x - 1 * k * s, y + 8), (x - 1 * k * s, y + 2), (x + 8 * k * s, y - 2)]),
            color, depth=2.4, line=2.4)


def bare_arm(a: Art, L: Limb) -> None:
    a.shape(L.tube(0, 1.06, top=14), GRAY, depth=7)
    fist(a, L)
    a.line([L.at(0.52, -0.55), L.at(0.56, -0.1), L.at(0.55, 0.3)], 1.4, (150, 150, 150), taper=True)
    # 손목 이음새의 잉크선을 지워 팔과 주먹을 잇는다
    x, y = L.fist
    a.paint(a.mask(smooth([(x - 9, y - 24), (x + 7, y - 24), (x + 8, y - 15), (x - 9, y - 15)])), GRAY)


def half_glove(a: Art, L: Limb, color: Color) -> None:
    x, y = L.fist
    k = 1 if L.near else 0.9
    a.shape(smooth([(x - 13 * k, y - 22), (x + 12 * k, y - 22), (x + 20 * k, y - 6), (x + 19 * k, y + 3), (x + 9 * k, y + 5), (x, y + 4), (x - 9 * k, y + 5), (x - 19 * k, y + 3), (x - 20 * k, y - 6)]),
            color, depth=5)
    for i in range(3):
        a.line([(x + (-9 + i * 9) * k, y - 9), (x + (-9 + i * 9) * k, y - 5)], 2.4, mix(color, 1.3))


def band(a: Art, L: Limb, t: float, w: float, color: Color, grow: float = 2.4, tilt: float = 0) -> None:
    l0, r0 = L.at(t - w, -1, grow), L.at(t - w + tilt, 1, grow)
    l1, r1 = L.at(t + w, -1, grow), L.at(t + w + tilt, 1, grow)
    sag = lambda p, q: [(p[0] + (q[0] - p[0]) * i / 8, p[1] + (q[1] - p[1]) * i / 8 + 3.5 * math.sin(math.pi * i / 8)) for i in range(9)]
    a.shape(sag(l0, r0) + sag(r1, l1), color, depth=4, line=2.4)


def fur(a: Art, L: Limb, t: float, color: Color, size: float = 13) -> None:
    l, r = L.at(t, -1, 5), L.at(t, 1, 5)
    n = 6
    up = [(l[0] + (r[0] - l[0]) * i / n, l[1] + (r[1] - l[1]) * i / n) for i in range(n + 1)]
    pts = []
    for i, (x, y) in enumerate(up):
        pts.append((x, y - size * (0.55 if i % 2 else 0.95), 0.12))
    for i, (x, y) in enumerate(reversed(up)):
        pts.append((x + (i % 2) * 2, y + size * (0.45 if i % 2 else 1.0), 0.12))
    a.shape(arcs(pts), color, depth=5, line=2.8)
    for i in range(1, n, 2):
        x, y = up[i]
        a.line([(x - 1, y - 3), (x + 1, y + 4)], 1.6, mix(color, 0.62), taper=True)


def cloth_folds(a: Art, L: Limb, m: Image.Image, color: Color, spots: Sequence[Tuple[float, float]]) -> None:
    for t, s in spots:
        a.line(smooth([L.at(t, s), L.at(t + 0.07, s + 0.35), L.at(t + 0.08, s + 0.8)], closed=False), 2, mix(color, 0.58), m, taper=True)


def arm_rogue(a: Art, L: Limb) -> None:
    dark, leather, red = (62, 60, 68), (44, 42, 47), (168, 44, 46)
    m = a.shape(L.tube(0, 0.66, 2.5, 2, top=14), dark)
    cloth_folds(a, L, m, dark, [(0.3, -0.7), (0.46, -0.3)])
    a.shape(L.tube(0.56, 1.05, 3.5, 3), leather)
    half_glove(a, L, leather)
    band(a, L, 0.62, 0.035, red, 5)
    band(a, L, 0.79, 0.03, red, 4.6)
    band(a, L, 0.96, 0.035, red, 4)
    x, y = L.at(0.79, 0.1)
    a.shape(smooth([(x - 5, y - 4), (x + 5, y - 4), (x + 5, y + 6), (x - 5, y + 6)]), (206, 170, 92), depth=2, line=2)
    if L.near:
        x, y = L.at(0.96, -1, 4)
        for dx, dy in ((-16, 13), (-9, 20)):
            a.shape(arcs([(x + 3, y - 3, 0.1), (x + dx, y + dy, 0.0), (x + dx + 7, y + dy + 2, 0.1), (x + 6, y + 5, 0)]), red, depth=2, line=2.2)


def arm_barbarian(a: Art, L: Limb) -> None:
    leather, strap, f = (126, 82, 50), (82, 50, 30), (214, 190, 150)
    band(a, L, 0.2, 0.035, strap, 2)
    a.shape(L.tube(0.56, 1.02, 3.5, 3), leather)
    for t, tilt in ((0.66, 0.1), (0.78, -0.1), (0.9, 0.1)):
        band(a, L, t, 0.02, strap, 4, tilt)
    half_glove(a, L, leather)
    fur(a, L, 0.55, f)
    fur(a, L, 1.0, f, 10)


def star(x: float, y: float, r: float, deg: float = 0) -> List[Pt]:
    return [(x + (r if i % 2 == 0 else r * 0.42) * math.sin(math.radians(deg + i * 36)),
             y - (r if i % 2 == 0 else r * 0.42) * math.cos(math.radians(deg + i * 36))) for i in range(10)]


def wide_sleeve(a: Art, L: Limb, color: Color, trim: Color | None, ragged: bool) -> None:
    flare = 15 if L.near else 11
    l, r = L.at(0.97, -1, flare), L.at(0.97, 1, flare)
    cx, cy = (l[0] + r[0]) / 2, (l[1] + r[1]) / 2
    rx = math.dist(l, r) / 2
    # 소매 안쪽 어둠 -> 그 앞으로 손등이 보이도록 아래쪽 단은 손 위에서 끝난다
    body = L.tube(0, 0.97, 3, flare, bow=0, top=14)
    if ragged:
        hem = [(r[0] - (r[0] - l[0]) * i / 8, cy + (11 if i % 2 else 2)) for i in range(9)]
        n = 17
        body = body[:n] + hem + body[n + 7:]
        m = a.shape(body, color, depth=8)
    else:
        a.shape(ell(cx, cy, rx, 7.5), mix(color, 0.42), depth=0)
        m = a.shape(body[:17] + [(cx + rx * math.cos(t), cy + 7.5 * math.sin(t)) for t in np.linspace(0, math.pi, 14)] + body[24:], color, depth=8)
    cloth_folds(a, L, m, color, [(0.28, -0.8), (0.42, 0.0), (0.62, -0.5)])
    if trim:
        up = lambda d: [(cx + (rx + 3) * math.cos(t), cy - d + 7.5 * math.sin(t)) for t in np.linspace(0, math.pi, 20)]
        a.line(up(5), 6.4, INK, m)
        a.line(up(5), 4, trim, m)
        a.line(up(14), 1.8, trim, m)


def arm_wizard_star(a: Art, L: Limb) -> None:
    gold = (236, 196, 96)
    wide_sleeve(a, L, (60, 68, 136), gold, False)
    for t, s, r in ((0.2, 0.2, 5), (0.42, -0.45, 3.6), (0.55, 0.45, 5.4), (0.7, -0.5, 4.6)):
        x, y = L.at(t, s)
        a.paint(a.mask(star(x, y, r * (1 if L.near else 0.85), 12)), gold)


def arm_wizard_patched(a: Art, L: Limb) -> None:
    c, p = (126, 88, 136), (190, 142, 92)
    wide_sleeve(a, L, c, None, True)
    x, y = L.at(0.56, 0.0)
    q = [(x - 10, y - 9), (x + 9, y - 11), (x + 11, y + 8), (x - 9, y + 10)]
    a.shape(q, p, depth=3, line=2.4)
    for i in range(4):
        (x0, y0), (x1, y1) = q[i], q[(i + 1) % 4]
        for f in (0.28, 0.72):
            sx, sy = x0 + (x1 - x0) * f, y0 + (y1 - y0) * f
            nx, ny = (y1 - y0) * 0.16, -(x1 - x0) * 0.16
            a.line([(sx - nx, sy - ny), (sx + nx, sy + ny)], 1.7)


def arm_tavern(a: Art, L: Limb) -> None:
    cream, cord = (240, 222, 184), (130, 84, 52)
    m = a.shape(L.tube(0, 0.5, 4, 9, top=14), cream, depth=8)
    cloth_folds(a, L, m, cream, [(0.15, -0.6), (0.28, -0.1), (0.36, -0.7)])
    band(a, L, 0.5, 0.05, mix(cream, 0.94), 9)
    band(a, L, 0.94, 0.022, cord, 1.8)
    band(a, L, 1.0, 0.022, cord, 1.8)


def arm_ranger(a: Art, L: Limb) -> None:
    green, leather = (86, 116, 66), (116, 76, 50)
    m = a.shape(L.tube(0, 0.6, 4, 5, top=14), green, depth=8)
    cloth_folds(a, L, m, green, [(0.2, -0.7), (0.34, -0.2), (0.44, -0.8)])
    a.shape(L.tube(0.54, 1.04, 4, 3), leather)
    half_glove(a, L, leather)
    band(a, L, 0.57, 0.03, mix(leather, 0.72), 5)
    a.line([L.at(0.66, 0.1), L.at(0.94, 0.1)], 1.6)
    for t in (0.7, 0.78, 0.86):
        a.line([L.at(t, -0.25), L.at(t + 0.03, 0.45)], 2, (224, 190, 130))


ARMS: List[Tuple[str, str, Callable[[Art, Limb], None]]] = [
    ("arm_base_fist", "맨팔 (회색=피부)", bare_arm),
    ("arm_rogue_bracer", "도적", arm_rogue),
    ("arm_barbarian_fur", "야만전사", arm_barbarian),
    ("arm_wizard_star", "별 마법사", arm_wizard_star),
    ("arm_wizard_patched", "누더기 마법사", arm_wizard_patched),
    ("arm_tavern_apron", "주점 앞치마", arm_tavern),
    ("arm_ranger_leaf", "궁수", arm_ranger),
]


# ---------------------------------------------------------------- 2. 두상


def raw_cell(name: str) -> Image.Image:
    """원본 시트의 셀을 512px로 (게임 PNG는 256px라 시트용으로는 작다)."""
    import avatar_postprocess as ap

    spec, idx = ap._spec_of(name)
    sheet = Image.open(pa.RAW_DIR / spec.source_file).convert("RGBA")
    cell = sheet.crop(pa.cell_box(spec, *sheet.size, idx))
    mode = (spec.cell_modes or {}).get(name, spec.mode)
    return pa.trim_and_fit(pa.apply_mode(cell, mode), 512, spec.padding_ratio)


def erase(img: Image.Image, ellipses) -> Image.Image:
    """그려진 코·입을 주변색으로 메운다. 메운 자리는 매끈하므로 256에서 계산해 확대해 붙인다."""
    import avatar_postprocess as ap

    small = ap.inpaint(img.resize((256, 256), Image.Resampling.LANCZOS), ellipses)
    big = small.resize((512, 512), Image.Resampling.BICUBIC)
    m = Image.new("L", (512, 512), 0)
    d = ImageDraw.Draw(m)
    for cx, cy, rx, ry in ellipses:
        d.ellipse(((cx - rx + 2) * 2, (cy - ry + 2) * 2, (cx + rx - 2) * 2, (cy + ry - 2) * 2), fill=255)
    m = m.filter(ImageFilter.GaussianBlur(2))
    out = Image.composite(big, img, m)
    out.putalpha(img.getchannel("A"))
    return out


def recolor(img: Image.Image, mul: Sequence[float], sat: float = 1.0) -> Image.Image:
    arr = np.array(img).astype(np.float32)
    g = arr[:, :, :3].mean(axis=2, keepdims=True)
    arr[:, :, :3] = (g + (arr[:, :, :3] - g) * sat) * np.array(mul, dtype=np.float32)
    return Image.fromarray(arr.clip(0, 255).astype(np.uint8), "RGBA")


def scar(a: Art, pts: Sequence[Pt], skin: Color, stitches: int = 3) -> None:
    c = smooth(pts, closed=False)
    a.line(c, 5, mix(skin, 1.35), taper=True)
    a.line(c, 2.2, mix(skin, 0.5), taper=True)
    for i in range(stitches):
        x, y = c[int((i + 1) * len(c) / (stitches + 1))]
        x1, y1 = c[int((i + 1) * len(c) / (stitches + 1)) + 1]
        L = math.dist((x, y), (x1, y1)) or 1
        nx, ny = -(y1 - y) / L * 5, (x1 - x) / L * 5
        a.line([(x - nx, y - ny), (x + nx, y + ny)], 1.8, mix(skin, 0.5))


def head_orc_scarred() -> Image.Image:
    base = erase(raw_cell("head_orc_olive"), [(166, 128, 33, 40), (167, 196, 24, 12)])
    a = Art(256, 256, recolor(base, (0.78, 0.84, 0.86), 0.8))
    skin = (126, 146, 92)
    scar(a, [(196, 62), (204, 84), (203, 106)], skin)
    scar(a, [(88, 168), (104, 184), (112, 204)], skin)
    scar(a, [(84, 72), (98, 64), (114, 62)], skin, 2)
    return a.done()


def head_human_veteran() -> Image.Image:
    base = erase(raw_cell("head_human_tan"), [(166, 154, 27, 36)])
    a = Art(256, 256, recolor(base, (0.96, 0.93, 0.92), 0.92))
    skin = (214, 156, 122)
    for y, x0, x1 in ((76, 118, 176), (86, 126, 184)):
        a.line(smooth([(x0, y), ((x0 + x1) / 2, y - 4), (x1, y + 1)], closed=False), 2, mix(skin, 0.68), taper=True)
    scar(a, [(82, 176), (96, 192), (112, 200)], skin)
    # 턱수염 자국
    rng = np.random.default_rng(7)
    for _ in range(70):
        x, y = rng.uniform(98, 196), rng.uniform(200, 228)
        if y > 196 + abs(x - 150) * 0.05 and a.img.getpixel((int(x * K), int((y + 6) * K)))[3] > 250:
            a.line([(x, y), (x + 0.8, y + 2.4)], 1.1, mix(skin, 0.6), alpha=0.7)
    return a.done()


BEAST_ERASE = {
    "head_beast_bear_tawny": [(169, 163, 25, 19), (165, 188, 34, 17)],
    "head_beast_fox_orange": [(173, 192, 21, 17), (166, 210, 27, 13)],
    "head_beast_wolf_dark": [(179, 185, 22, 18), (172, 208, 31, 12)],
    "head_beast_wolf_silver": [(177, 187, 22, 18), (164, 211, 33, 12), (184, 206, 12, 10)],
}


# 워터마크나 입을 지우면서 끊긴 윤곽선: (경로, 굵기, 색)
RIM_FIX = {
    "head_beast_bear_tawny": ([(230, 183), (222, 196), (209, 206), (194, 213), (182, 219)], 4.2, (84, 40, 24)),
    "head_beast_wolf_dark": ([(203, 192), (202, 203), (195, 213)], 2.6, (30, 28, 32)),
    "head_beast_wolf_silver": ([(200, 190), (199, 202), (191, 212)], 2.6, (44, 44, 54)),
}


def beast_head(name: str) -> Callable[[], Image.Image]:
    def draw() -> Image.Image:
        img = erase(raw_cell(name), BEAST_ERASE[name])
        if name == "head_beast_bear_tawny":  # 턱 오른쪽 워터마크
            import avatar_postprocess as ap

            fixed = ap.reink_rim(ap.inpaint(img.resize((256, 256), Image.Resampling.LANCZOS), [(210, 202, 22, 24)]), [(210, 202, 22, 24)])
            big = fixed.resize((512, 512), Image.Resampling.BICUBIC)
            m = Image.new("L", (512, 512), 0)
            ImageDraw.Draw(m).ellipse((376, 352, 468, 456), fill=255)
            img = Image.composite(big, img, m.filter(ImageFilter.GaussianBlur(2)))
        if name not in RIM_FIX:
            return img
        pts, width, ink = RIM_FIX[name]
        a = Art(256, 256, img)
        a.line(smooth(pts, closed=False), width, ink)
        return a.done()

    return draw


# ---------------------------------------------------------------- 3. 수인 코·입


def nose(a: Art) -> None:
    a.shape(smooth([(110, 101), (128, 96), (146, 101), (143, 113), (133, 121), (123, 121), (113, 113)]), (50, 38, 38), depth=4, light=1.1)
    a.paint(a.mask(ell(122, 103, 7, 2.6, -6)), (150, 136, 136), 0.85)


def lips(a: Art, left: Sequence[Pt], right: Sequence[Pt]) -> None:
    a.line([(128, 121), (128, 131)], 2.8)
    for side in (left, right):
        a.line(smooth([(128, 131), *side], closed=False), 3)


def open_mouth(a: Art, pts: Sequence[Pt], teeth: str = "") -> None:
    m = a.shape(smooth(pts), (112, 34, 38), depth=0, line=3)
    lo = max(y for _, y in pts)
    a.paint(ImageChops.multiply(m, a.mask(ell(126, lo + 1, 15, 9))), (226, 112, 112))
    white = (252, 248, 238)
    if teeth == "fangs":
        for x in (113, 143):
            a.shape([(x - 4, 128), (x + 4, 128), (x, 138)], white, depth=0, line=1.8, clip=m)
    a.line([*smooth(pts), smooth(pts)[0]], 3)


def muzzle(kind: str) -> Callable[[], Image.Image]:
    def draw() -> Image.Image:
        a = Art(256, 256)
        if kind == "neutral":
            lips(a, [(117, 136), (103, 134)], [(138, 135), (149, 131)])
        elif kind == "smile":
            lips(a, [(116, 141), (99, 130)], [(139, 140), (153, 127)])
        elif kind == "laugh":
            open_mouth(a, [(128, 130), (113, 134), (99, 129), (107, 148), (126, 156), (145, 147), (153, 127), (141, 133)], "fangs")
            a.line([(128, 121), (128, 131)], 2.8)
        elif kind == "snarl":
            a.line([(128, 121), (128, 130)], 2.8)
            p = smooth([(128, 129), (112, 129), (98, 138), (102, 150), (126, 148), (150, 149), (155, 136), (143, 128)])
            m = a.shape(p, (252, 248, 238), depth=0, line=3)
            a.line([(98, 140), (126, 138), (156, 139)], 2, clip=m)
            for x in range(106, 154, 9):
                a.line([(x, 127), (x, 152)], 1.7, clip=m)
            for x in (104, 150):
                a.shape([(x - 5, 131), (x + 5, 131), (x, 146)], (252, 248, 238), depth=0, line=2)
            for dx in (-1, 1):
                a.line([(128 + dx * 24, 101), (128 + dx * 31, 108)], 2.4, taper=True)
        elif kind == "worry":
            a.line([(128, 121), (128, 131)], 2.8)
            a.line(smooth([(103, 139), (111, 134), (119, 140), (128, 134), (137, 140), (145, 134), (152, 138)], closed=False), 3)
        elif kind == "sleepy":
            a.line([(128, 121), (128, 130)], 2.8)
            open_mouth(a, ell(128, 137, 7, 6.5))
        elif kind == "pout":
            lips(a, [(116, 133), (103, 141)], [(140, 133), (150, 139)])
        elif kind == "shock":
            a.line([(128, 121), (128, 129)], 2.8)
            open_mouth(a, smooth([(128, 128), (113, 132), (110, 147), (127, 158), (145, 147), (143, 132)]), "fangs")
        nose(a)
        return a.done()

    return draw


# ---------------------------------------------------------------- 4. 머리카락·신발


def strands(a: Art, m: Image.Image, lines: Sequence[Sequence[Pt]], color: Color) -> None:
    for pts in lines:
        a.line(smooth(pts, closed=False), 2.2, mix(color, 0.55), m, taper=True)


def shine(a: Art, m: Image.Image, pts: Sequence[Pt], color: Color, w: float = 7) -> None:
    a.line(smooth(pts, closed=False), w, mix(color, 1.4), m, taper=True, alpha=0.7)


def hair_short_brown() -> Image.Image:
    a, c = Art(256, 256), (124, 78, 48)
    m = a.shape(arcs([
        (58, 158, .12), (46, 122, .12), (44, 92, .14), (62, 56, .12), (84, 40, .1), (92, 26, .14), (122, 30, .06), (142, 20, .14),
        (160, 32, .1), (188, 42, .14), (204, 68, .12), (212, 92, .08), (207, 134, .06), (199, 112, .05), (194, 92, -.08),
        (182, 108, -.12), (174, 88, -.1), (156, 110, -.12), (146, 86, -.1), (124, 110, -.12), (116, 88, -.1), (94, 116, -.12),
        (88, 100, .05), (80, 134, .05), (72, 124, .05)]), c)
    strands(a, m, [[(92, 46), (78, 66), (72, 96)], [(128, 40), (116, 60), (112, 82)], [(160, 42), (162, 60), (158, 84)], [(186, 56), (194, 72), (196, 88)], [(56, 96), (54, 118), (60, 140)]], c)
    shine(a, m, [(84, 72), (112, 56), (146, 54)], c)
    return a.done()


def hair_long_blonde() -> Image.Image:
    a, c = Art(256, 256), (222, 184, 110)
    back = a.shape(arcs([
        (64, 74, .1), (36, 118, .1), (34, 168, .08), (24, 214, .1), (38, 240, -.08), (52, 228, .05), (62, 246, -.08), (76, 222, .05),
        (88, 232, -.06), (88, 190, .05), (78, 150, .05), (84, 112, .1)]), mix(c, 0.9))
    strands(a, back, [[(50, 120), (48, 168), (42, 220)], [(66, 130), (66, 180), (62, 228)]], c)
    a.shape(arcs([(200, 86, .1), (216, 128, .08), (212, 172, .1), (222, 206, -.08), (206, 200, -.05), (200, 160, .05), (196, 120, .05)]), mix(c, 0.9))
    m = a.shape(arcs([
        (62, 142, .12), (44, 104, .16), (72, 48, .14), (126, 28, .14), (184, 44, .16), (212, 94, .1), (208, 132, .0),
        (194, 104, -.1), (172, 84, -.16), (140, 68, -.02), (126, 96, -.14), (100, 116, -.05), (82, 120, .05)]), c)
    strands(a, m, [[(138, 66), (112, 72), (88, 100)], [(134, 50), (96, 62), (66, 98)], [(144, 62), (172, 66), (196, 90)]], c)
    shine(a, m, [(80, 80), (104, 56), (136, 46)], c)
    return a.done()


def hair_bob_red() -> Image.Image:
    a, c = Art(256, 256), (160, 66, 48)
    m = a.shape(arcs([
        (52, 196, .1), (34, 150, .14), (42, 88, .16), (78, 42, .14), (130, 26, .14), (186, 44, .16), (214, 96, .1), (216, 150, .1),
        (202, 184, .02), (196, 148, .04), (196, 112, .0), (180, 106, .02), (160, 110, .02), (140, 108, .02), (118, 112, .02),
        (92, 112, .02), (77, 124, .06), (80, 164, .06), (74, 202, .1)]), c)
    strands(a, m, [[(118, 56), (112, 82), (114, 108)], [(146, 48), (152, 78), (152, 106)], [(88, 62), (74, 100), (72, 150)], [(176, 58), (184, 84), (184, 104)], [(56, 110), (52, 150), (62, 188)], [(204, 110), (206, 140), (204, 166)]], c)
    shine(a, m, [(70, 92), (110, 70), (170, 72), (194, 86)], c, 9)
    return a.done()


def hair_ponytail_black() -> Image.Image:
    a, c = Art(256, 256), (66, 60, 74)
    tail = a.shape(arcs([
        (74, 60, -.14), (40, 46, .18), (14, 92, .14), (20, 150, .1), (8, 196, -.1), (30, 186, .0), (34, 210, -.1), (48, 168, .1),
        (46, 118, .1), (64, 86, .05)]), c, light=1.18)
    strands(a, tail, [[(48, 64), (30, 100), (34, 150)], [(56, 72), (42, 110), (40, 160)]], c)
    a.shape(smooth([(60, 52), (76, 46), (84, 66), (70, 80)]), (186, 48, 50), depth=3, line=2.8)
    m = a.shape(arcs([
        (62, 150, .1), (48, 112, .14), (68, 58, .12), (122, 28, .14), (180, 42, .16), (210, 92, .08), (208, 140, .04), (198, 116, .02),
        (188, 88, -.1), (166, 78, -.06), (150, 100, -.12), (138, 76, -.1), (112, 84, -.1), (92, 106, -.02), (84, 150, .03), (76, 128, .05)]), c, light=1.18)
    strands(a, m, [[(150, 52), (112, 56), (82, 72)], [(150, 66), (112, 72), (78, 92)], [(162, 50), (186, 70), (198, 98)]], c)
    shine(a, m, [(92, 56), (124, 46), (158, 52)], c, 6)
    return a.done()


def boots(c: Color, trim: Color, patched: bool) -> Callable[[], Image.Image]:
    def draw() -> Image.Image:
        a = Art(256, 256)
        pairs = [
            (((34, 66), (98, 66)), [(34, 66), (38, 120), (34, 150), (16, 176), (12, 196), (30, 206), (70, 206), (94, 198), (100, 160), (96, 120), (98, 66)]),
            (((142, 66), (202, 66)), [(142, 66), (146, 120), (142, 168), (144, 198), (170, 206), (216, 205), (240, 196), (244, 180), (224, 166), (202, 150), (198, 120), (202, 66)]),
        ]
        for i, ((l, r), pts) in enumerate(pairs):
            m = a.shape([pts[0], *smooth(pts, closed=False)[1:]], c, depth=9)
            sole = a.mask([(0, 197), (256, 197), (256, 256), (0, 256)])
            a.paint(ImageChops.multiply(m, sole), mix(trim, 0.55))
            a.line([(0, 197), (256, 197)], 2, clip=m)
            a.line([*smooth(pts, closed=False)], 3.2)
            a.shape(smooth([(l[0] - 6, 62), ((l[0] + r[0]) / 2, 66), (r[0] + 6, 62), (r[0] + 5, 82), ((l[0] + r[0]) / 2, 87), (l[0] - 5, 82)]), trim, depth=5)
            x = 62 if i == 0 else 174
            for dy in (0, 14):
                a.line(smooth([(x - 20, 128 + dy), (x, 134 + dy), (x + 16, 129 + dy)], closed=False), 2, mix(c, 0.55), m, taper=True)
            tx, ty = (40, 178) if i == 0 else (212, 180)
            if patched:
                a.shape([(tx - 11, ty - 9), (tx + 9, ty - 10), (tx + 11, ty + 8), (tx - 9, ty + 10)], (190, 142, 92), depth=3, line=2.4)
                for dx in (-6, 5):
                    a.line([(tx + dx, ty - 13), (tx + dx, ty - 6)], 1.8)
                    a.line([(tx + dx, ty + 5), (tx + dx, ty + 13)], 1.8)
            else:
                a.shape(star(tx, ty, 11, 10), trim, depth=0, line=1.8)
                a.paint(a.mask(star(x - 4, 108, 7, -10)), trim)
        return a.done()

    return draw


def boot_barbarian() -> Image.Image:
    """오른쪽 신발 코의 워터마크 자리를 새로 그린다."""
    a = Art(256, 256, raw_cell("boot_barbarian_fur"))
    c = (128, 84, 58)
    # 발목 털 아래부터 신발 코까지를 한 덩어리로 덮고, 털은 원본을 다시 얹는다
    src = a.img.copy()
    a.shape(smooth([(146, 152), (182, 148), (204, 140), (226, 152), (237, 170), (236, 182), (210, 185), (176, 180), (146, 172)]), c, depth=7)
    a.shape(smooth([(143, 167), (166, 173), (200, 180), (237, 176), (236, 186), (208, 190), (172, 186), (144, 177)]), (88, 56, 38), depth=0, line=2.8)
    a.line(smooth([(196, 152), (204, 160), (206, 174)], closed=False), 2, mix(c, 0.55), taper=True)
    arr = np.array(src).astype(np.int16)
    fur_px = (arr[:, :, 3] > 200)
    yy, xx = np.mgrid[0 : arr.shape[0], 0 : arr.shape[1]]
    edge = np.interp(xx[0] / K, [140, 150, 160, 168, 176, 184, 192, 200, 208], [150, 149, 152, 149, 153, 147, 148, 142, 136])
    keep = fur_px & (yy / K < edge[None, :]) & (xx / K > 128)
    a.img.paste(src, (0, 0), Image.fromarray((keep * 255).astype(np.uint8)))
    return a.done()


# ---------------------------------------------------------------- 시트 정의


def arm_cell(fn: Callable[[Art, Limb], None], near: bool) -> Callable[[], Image.Image]:
    def draw() -> Image.Image:
        a = Art(128, 256)
        fn(a, Limb(near))
        return a.done()

    return draw


# 파일명: (열, 행, 셀 폭, 셀 높이, [(출력 id, 저장 폴더, 설명, 그리기)])
Cell = Tuple[str, str, str, Callable[[], Image.Image]]
SHEETS: Dict[str, Tuple[int, int, int, int, List[Cell]]] = {
    "초안1 팔 소매 장갑 시트.png": (7, 2, 256, 512, [
        (f"{pid}:{'near' if near else 'far'}", "limbs", f"{label} {'가까운 팔' if near else '먼 팔'}", arm_cell(fn, near))
        for near in (True, False) for pid, label, fn in ARMS
    ]),
    "초안2 빈 두상 시트.png": (3, 2, 512, 512, [
        ("head_orc_scarred", "heads", "흉터 오크", head_orc_scarred),
        ("head_human_veteran", "heads", "노병 인간", head_human_veteran),
        ("head_beast_bear_tawny", "heads", "곰", beast_head("head_beast_bear_tawny")),
        ("head_beast_fox_orange", "heads", "여우", beast_head("head_beast_fox_orange")),
        ("head_beast_wolf_dark", "heads", "검은 늑대", beast_head("head_beast_wolf_dark")),
        ("head_beast_wolf_silver", "heads", "은빛 늑대", beast_head("head_beast_wolf_silver")),
    ]),
    "초안3 수인 코 입 표정 시트.png": (4, 2, 512, 512, [
        (f"muzzle_{k}", "muzzles", label, muzzle(k))
        for k, label in (("neutral", "무표정"), ("smile", "미소"), ("laugh", "웃음"), ("snarl", "으르렁"),
                         ("worry", "불안"), ("sleepy", "졸림"), ("pout", "시무룩"), ("shock", "경악"))
    ]),
    "초안4 머리카락 신발 시트.png": (4, 2, 512, 512, [
        ("hair_short_brown", "base_race", "짧은 갈색", hair_short_brown),
        ("hair_long_blonde", "base_race", "긴 금발", hair_long_blonde),
        ("hair_bob_red", "base_race", "붉은 단발", hair_bob_red),
        ("hair_ponytail_black", "base_race", "검은 포니테일", hair_ponytail_black),
        ("boot_wizard_star", "limbs", "별 마법사 장화", boots((60, 68, 136), (236, 196, 96), False)),
        ("boot_wizard_patched", "limbs", "누더기 마법사 장화", boots((126, 88, 136), (150, 112, 78), True)),
        ("boot_barbarian_fur", "limbs", "야만전사 부츠", boot_barbarian),
    ]),
    "초안5 완성형 머리 시트.png": (4, 2, 512, 512, [(uid, "heads", label, fn) for uid, label, fn in UNIT_CELLS]),
    "초안6 몸통 시트.png": (4, 2, 512, 512, [(sid, "bodies", label, fn) for sid, label, fn in BODY_CELLS]),
    "초안7 완성형 머리 시트 2.png": (4, 2, 512, 512, [(uid, "heads", label, fn) for uid, label, fn in UNIT_CELLS_2]),
}


def draw_sheet(name: str) -> str:
    cols, rows, cw, ch, cells = SHEETS[name]
    sheet = Image.new("RGBA", (cols * cw, rows * ch), (0, 0, 0, 0))
    for i, (_, _, _, fn) in enumerate(cells):
        sheet.paste(fn(), (i % cols * cw, i // cols * ch))
    DRAFT_DIR.mkdir(parents=True, exist_ok=True)
    sheet.save(DRAFT_DIR / name)
    return name


# 안내 그림에 표시할 기준점 (셀 좌표, 256 기준)
GUIDE_MARKS: Dict[str, List[Tuple[float, float, str]]] = {
    "초안1": [(82, 50, "어깨"), (66, 196, "손")],
    "초안3": [(128, 110, "코")],
    "초안6": [(69, 71, "어깨"), (190, 71, "어깨"), (128, 236, "발바닥")],
}


def draw_guide(name: str) -> None:
    """칸 경계·이름·기준점을 적은 확인용 그림 (게임에는 쓰지 않음)."""
    cols, rows, cw, ch, cells = SHEETS[name]
    sheet = Image.open(DRAFT_DIR / name).convert("RGBA").resize((cols * cw, rows * ch))
    bg = Image.new("RGBA", sheet.size, (124, 150, 168, 255))
    bg.alpha_composite(sheet)
    d = ImageDraw.Draw(bg)
    try:
        font = ImageFont.truetype("malgun.ttf", 20)
    except OSError:
        font = ImageFont.load_default()
    for i, (pid, _, label, _) in enumerate(cells):
        x, y = i % cols * cw, i // cols * ch
        d.rectangle((x, y, x + cw - 1, y + ch - 1), outline=(255, 255, 255), width=2)
        d.text((x + 8, y + ch - 56), label, font=font, fill=(255, 255, 255), stroke_width=3, stroke_fill=INK)
        d.text((x + 8, y + ch - 30), pid.partition(":")[0], font=font, fill=(255, 236, 160), stroke_width=3, stroke_fill=INK)
        for mx, my, text in GUIDE_MARKS.get(name.split()[0], []):
            if pid.endswith(":far"):
                mx = 48
            px, py = x + mx * PX, y + my * PX
            d.line((px - 9, py, px + 9, py), fill=(255, 0, 90), width=3)
            d.line((px, py - 9, px, py + 9), fill=(255, 0, 90), width=3)
            d.text((px + 12, py - 12), text, font=font, fill=(255, 0, 90), stroke_width=3, stroke_fill=(255, 255, 255))
    (DRAFT_DIR / "안내").mkdir(exist_ok=True)
    bg.convert("RGB").save(DRAFT_DIR / "안내" / name)


def clean_magenta(rgb: np.ndarray, a: np.ndarray):
    """배경색이 비친 워터마크를 지우고, 외곽선에 물든 자홍색을 뺀다."""
    spill = np.minimum(rgb[:, :, 0], rgb[:, :, 2]) - rgb[:, :, 1]
    solid_pink = spill > 90
    a = np.where(solid_pink, 0.0, a)
    band = max(3, round(a.shape[1] / 2816 * 7)) | 1
    near_edge = Image.fromarray(((a < 0.9) * 255).astype(np.uint8)).filter(ImageFilter.MaxFilter(band))
    cut = np.clip(spill, 0, None) * (np.array(near_edge) > 0)
    rgb = rgb.copy()
    rgb[:, :, 0] -= cut
    rgb[:, :, 2] -= cut
    return rgb, a


def key_background(sheet: Image.Image) -> Image.Image:
    """투명 배경이면 그대로, 단색 배경(#FF00FF 권장)이면 그 색을 걷어낸다."""
    arr = np.array(sheet.convert("RGBA"))
    if (arr[:, :, 3] < 16).mean() > 0.05:
        return sheet.convert("RGBA")
    bg = np.median(np.concatenate([arr[0, :, :3], arr[-1, :, :3]]), axis=0)
    rgb = arr[:, :, :3].astype(np.float32)
    dist = np.linalg.norm(rgb - bg, axis=2)
    a = np.clip((dist - 30) / 90, 0, 1)
    if bg[0] > 180 and bg[2] > 180 and bg[1] < 90:
        rgb = np.where(a[:, :, None] > 0, (rgb - (1 - a[:, :, None]) * bg) / np.maximum(a[:, :, None], 0.15), 0)
        rgb, a = clean_magenta(rgb.clip(0, 255), a)
    else:  # 흰 배경은 흰 이빨·털과 구분하기 위해 바깥에서 이어진 부분만 지운다
        out = pa._bfs_mask_from_seeds(dist < 40, pa._border_seeds(*dist.shape))
        a = np.where(out, 0.0, 1.0)
    return Image.fromarray(np.dstack([rgb.clip(0, 255), a * 255]).astype(np.uint8), "RGBA")


def apply_sheet(name: str) -> List[str]:
    cols, rows, cw, ch, cells = SHEETS[name]
    sheet = key_background(Image.open(DRAFT_DIR / name))
    if sheet.size != (cols * cw, rows * ch):  # AI가 다른 해상도로 돌려줘도 격자 비율로 맞춘다
        sheet = sheet.resize((cols * cw, rows * ch), Image.Resampling.LANCZOS)
    out: Dict[str, Image.Image] = {}
    folder: Dict[str, str] = {}
    for i, (pid, sub, _, _) in enumerate(cells):
        cell = sheet.crop((i % cols * cw, i // cols * ch, (i % cols + 1) * cw, (i // cols + 1) * ch))
        pid, _, side = pid.partition(":")
        folder[pid] = sub
        if side:  # 좌우 팔은 한 장의 왼쪽·오른쪽 절반에 담는다
            out.setdefault(pid, Image.new("RGBA", (cw * 2, ch), (0, 0, 0, 0))).paste(cell, (0 if side == "near" else cw, 0))
        else:
            out[pid] = cell
    for pid, img in list(out.items()):
        if pid in BACK_HAIR:  # 어깨 뒤로 넘길 머리카락: 원본은 몸 뒤에, 그 부분을 지운 그림은 몸 앞에 그린다
            out[f"{pid}_back"], folder[f"{pid}_back"] = img, folder[pid]
            cut = Image.new("L", (1024, 1024), 255)
            ImageDraw.Draw(cut).polygon([(x * 4, y * 4) for x, y in BACK_HAIR[pid]], fill=0)
            front = img.copy()
            front.putalpha(ImageChops.multiply(img.getchannel("A"), cut.resize(img.size, Image.Resampling.LANCZOS)))
            out[pid] = front
    if "set_barbarian" in out:  # 드러난 살은 종족 피부색으로 물들일 레이어를 따로 뽑는다
        import avatar_postprocess as ap

        skin = ap.skin_layer(out["set_barbarian"])
        chest = Image.new("L", skin.size, 0)  # 밝은 모피가 살로 잡히지 않게 가슴 안쪽만 쓴다
        ImageDraw.Draw(chest).polygon([(x * PX, y * PX) for x, y in BARBARIAN_CHEST], fill=255)
        skin.putalpha(ImageChops.multiply(skin.getchannel("A"), chest))
        out["set_barbarian_skin"], folder["set_barbarian_skin"] = skin, folder["set_barbarian"]
    for pid, img in out.items():
        path = AVATAR / folder[pid] / f"{pid}.png"
        path.parent.mkdir(parents=True, exist_ok=True)
        pa.save_png(img, path)
    return list(out)


# 머리 색에 맞춘 꼬리: 새 이름 -> (원본, [(밝기, 색)])
TAIL_COLORS = {
    "back_wolf_tail_dark": ("back_wolf_tail", [(0, (18, 15, 17)), (45, (36, 32, 35)), (110, (62, 57, 58)), (160, (92, 86, 86)), (225, (140, 131, 129))]),
    "back_demon_tail_violet": ("back_demon_tail", [(0, (28, 14, 36)), (25, (52, 30, 66)), (65, (122, 84, 142)), (110, (176, 134, 194)), (150, (204, 168, 218))]),
}


def recolor_tails() -> None:
    """꼬리 그림의 명암은 그대로 두고 색만 바꾼다."""
    for name, (src, ramp) in TAIL_COLORS.items():
        a = np.array(Image.open(AVATAR / "base_race" / f"{src}.png").convert("RGBA"))
        lum = a[..., :3] @ np.array([0.299, 0.587, 0.114])
        for c in range(3):
            a[..., c] = np.interp(lum, [v for v, _ in ramp], [col[c] for _, col in ramp]).round()
        pa.save_png(Image.fromarray(a, "RGBA"), AVATAR / "base_race" / f"{name}.png")


def main(redraw: bool = False) -> None:
    for name in SHEETS:
        if redraw or not (DRAFT_DIR / name).exists():
            draw_sheet(name)
            draw_guide(name)
            print(f"  [DRAW] {name}")
        print(f"  [APPLY] {name} -> {', '.join(apply_sheet(name))}")
    recolor_tails()
    print(f"  [TAIL] {', '.join(TAIL_COLORS)}")


if __name__ == "__main__":
    main("--redraw" in sys.argv)
