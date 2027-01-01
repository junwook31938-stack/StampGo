"""
완성형 머리 초안: 두상·귀·뿔·머리카락·수염·모자를 앞뒤 순서대로 겹쳐 한 장으로 굽는다 (눈·코·입만 비움).

모든 머리는 256 좌표의 셀 안에서 같은 규격을 쓴다. 그래서 게임은 머리마다 따로 보정하지 않는다.
  두개골 중심 x=128, 두개골 폭=100 (귀·뿔·머리카락 제외), 턱 y=197
draft_sheets.py가 "초안5" 시트로 묶어 저장하고 적용한다.
"""

from __future__ import annotations

import math
from functools import lru_cache
from typing import Callable, Dict, List, Sequence, Tuple

from PIL import Image, ImageChops, ImageFilter

CX, CHIN, SKULL = 128.0, 197.0, 100.0
Pt = Tuple[float, float]

# 기존 두상의 실측값 (src/data/avatarAnchors.ts의 HEAD_MARKS와 같음): 중심x, 폭, 턱, 눈x, 눈y
BASE: Dict[str, Tuple[float, float, float, float, float]] = {
    "head_human_tan": (129, 188, 236, 146, 132),
    "head_elf_fair": (134, 160, 219, 148, 128),
    "head_elf_wood": (134, 160, 219, 148, 128),
    "head_dwarf_older": (132, 190, 236, 146, 120),
    "head_dwarf_rosy": (130, 190, 233, 148, 120),
    "head_orc_olive": (136, 174, 233, 150, 120),
    "head_tiefling_crimson": (141, 160, 236, 153, 142),
    "head_beast_fox_orange": (130, 186, 236, 150, 140),
    "head_human_pale": (129, 192, 236, 142, 138),
    "head_human_veteran": (129, 188, 236, 146, 132),
    "head_orc_scarred": (136, 174, 233, 150, 120),
    "head_tiefling_violet": (135, 160, 236, 149, 142),
    "head_beast_wolf_silver": (130, 186, 232, 151, 142),
    "head_beast_wolf_dark": (130, 186, 234, 154, 138),
    "head_beast_bear_tawny": (128, 196, 227, 146, 116),
}
# 모자: 구멍 중심x, 구멍 폭, 앞챙 y
HAT = {
    "hatf_paladin_circlet": (128, 158, 136),
    "hatf_ranger_feather": (108, 168, 182),
    "hatf_dwarf_horned": (128, 160, 142),
    "hatf_wizard_star": (127, 128, 156),
    "hatf_barbarian_band": (128, 172, 164),
    "hatf_cooking_pot": (98, 154, 160),
    "hatf_wizard_patched": (127, 128, 156),
    "hatf_straw_hat": (128, 128, 128),
}
# 머리카락 위로 다시 올릴 귀 (두상 256 좌표의 다각형)
ELF_EARS = [[(8, 100), (76, 108), (88, 150), (84, 186), (48, 172)], [(209, 112), (248, 98), (246, 132), (211, 174)]]
FOX_EARS = [[(32, 14), (62, 12), (110, 74), (92, 92), (68, 126), (26, 112)], [(162, 74), (212, 10), (228, 18), (226, 104), (198, 102), (182, 90)]]
WOLF_EARS = [[(50, 14), (66, 10), (110, 64), (96, 92), (70, 116), (34, 120)], [(152, 70), (202, 10), (216, 18), (220, 110), (194, 102), (178, 90)]]
BEAR_EARS = [[(18, 50), (34, 26), (62, 26), (78, 46), (66, 74), (40, 96), (18, 84)], [(184, 44), (200, 26), (226, 28), (236, 50), (228, 84), (204, 74)]]
VIOLET_EARS = [[(24, 132), (84, 158), (90, 212), (48, 198)], [(208, 158), (238, 132), (234, 172), (206, 196)]]
TIEFLING_EARS = [[(28, 128), (82, 150), (92, 200), (58, 196)], [(213, 148), (246, 128), (240, 166), (213, 192)]]


def _ds():
    import draft_sheets

    return draft_sheets


@lru_cache(maxsize=None)
def cell(name: str) -> Image.Image:
    return _ds().raw_cell(name)


@lru_cache(maxsize=None)
def blank_head(name: str) -> Image.Image:
    import avatar_postprocess as ap

    ds = _ds()
    if name in ("head_orc_scarred", "head_human_veteran", "head_beast_bear_tawny"):  # 이미 손질해 둔 빈 두상
        return next(fn for cid, _, _, fn in ds.SHEETS["초안2 빈 두상 시트.png"][4] if cid == name)()
    marks = ds.BEAST_ERASE.get(name) or {
        "head_orc_olive": [(166, 128, 33, 40), (167, 196, 24, 12)],
        "head_human_tan": [(166, 154, 27, 36)],
    }.get(name) or ap.INPAINT.get(name)
    return ds.erase(cell(name), marks) if marks else cell(name)


class Unit:
    def __init__(self, head: str):
        self.ds = _ds()
        self.head = head
        self.art = self.ds.Art(256, 256)
        cx, w, chin, ex, ey = BASE[head]
        self.k = SKULL / w
        self.eye = (CX + (ex - cx) * self.k, CHIN - (chin - ey) * self.k)
        self.brim = self.eye[1] - 17

    def paste(self, img: Image.Image, pivot: Pt, at: Pt, scale: float, mask: Image.Image | None = None,
              deg: float = 0, flip: bool = False) -> None:
        """img(256 좌표계)의 pivot을 셀의 at에 맞춰 얹는다."""
        K = self.ds.K
        src = img if mask is None else Image.composite(img, Image.new("RGBA", img.size, (0, 0, 0, 0)), mask)
        px = src.width / 256
        c, s = math.cos(math.radians(deg)) / (scale * K) * px, math.sin(math.radians(deg)) / (scale * K) * px
        f = -1 if flip else 1
        tx, ty = at[0] * K, at[1] * K
        coef = (f * c, f * s, pivot[0] * px - f * (c * tx + s * ty), -s, c, pivot[1] * px + s * tx - c * ty)
        # 확대·축소 경계가 어두워지지 않도록 알파를 곱한 상태로 변환한다
        out = src.convert("RGBa").transform(self.art.size, Image.Transform.AFFINE, coef, Image.Resampling.BICUBIC).convert("RGBA")
        self.art.img = Image.alpha_composite(self.art.img, out)

    def base(self, mask: Image.Image | None = None, img: Image.Image | None = None) -> None:
        cx, _, chin, _, _ = BASE[self.head]
        self.paste(img or blank_head(self.head), (cx, chin), (CX, CHIN), self.k, mask)

    def base_below(self, y: float) -> None:
        """좁은 모자 옆으로 정수리가 삐져나오지 않게 y 위쪽을 뺀 두상만 그린다."""
        _, _, chin, _, _ = BASE[self.head]
        mask = Image.new("L", (512, 512), 255)
        mask.paste(0, (0, 0, 512, int((chin - (CHIN - y) / self.k) * 2)))
        self.base(mask)

    def ears(self, polys: Sequence[Sequence[Pt]]) -> None:
        from PIL import ImageDraw

        m = Image.new("L", (512, 512), 0)
        for p in polys:
            ImageDraw.Draw(m).polygon([(x * 2, y * 2) for x, y in p], fill=255)
        self.base(m.filter(ImageFilter.GaussianBlur(1)))

    def hair(self, img: Image.Image, clip_brim: float | None = None, cx: float = 128, w: float = 152, eye_y: float = 146) -> None:
        """머리카락 좌표계(두개골 폭 152, 눈 y=146)의 그림을 이 두개골에 맞춘다."""
        scale = SKULL * 1.03 / w
        mask = None
        if clip_brim is not None:
            cut = int((eye_y + (clip_brim - self.eye[1]) / scale) * img.height / 256)
            mask = Image.new("L", img.size, 255)
            mask.paste(0, (0, 0, img.width, max(0, cut)))
        self.paste(img, (cx, eye_y), (CX, self.eye[1]), scale, mask)

    def hat(self, name: str, fit: float = 1.1, lift: float = 0) -> None:
        cx, w, brim = HAT[name]
        self.paste(cell(name), (cx, brim), (CX, self.brim - lift), SKULL * fit / w)

    def done(self) -> Image.Image:
        return self.art.done()


def _hair_art(draw: Callable) -> Image.Image:
    ds = _ds()
    a = ds.Art(256, 256)
    draw(ds, a)
    return a.done()


# ---------------------------------------------------------------- 머리카락 (두개골 x 52~204, 정수리 y 50, 눈 y 146)


def swept_blond(ds, a) -> None:
    c = (206, 160, 88)
    m = a.shape(ds.arcs([
        (60, 176, .1), (46, 140, .12), (42, 92, .14), (64, 54, .1), (72, 34, .14), (104, 34, .1), (124, 14, .16), (152, 26, .06),
        (178, 22, .14), (196, 48, .12), (214, 84, .1), (208, 138, .04), (199, 112, .05), (192, 116, -.12), (168, 134, .12),
        (132, 110, -.14), (118, 140, -.12), (100, 116, -.08), (90, 138, .04), (82, 150, .05), (74, 168, .05)]), c)
    ds.strands(a, m, [[(178, 40), (150, 48), (128, 68)], [(196, 62), (172, 62), (150, 76)], [(116, 40), (92, 60), (82, 96)], [(66, 76), (58, 110), (64, 150)], [(150, 34), (122, 44), (104, 70)]], c)
    ds.shine(a, m, [(80, 66), (110, 48), (148, 40)], c)


def long_silver(ds, a) -> None:
    c = (206, 210, 222)
    left = a.shape(ds.arcs([
        (76, 90, .1), (52, 128, .1), (32, 180, .06), (14, 226, -.1), (34, 222, .0), (30, 250, -.1), (54, 236, .0), (66, 254, -.1),
        (80, 226, .02), (92, 236, -.08), (92, 190, .05), (80, 140, .05)]), ds.mix(c, 0.9))
    ds.strands(a, left, [[(56, 136), (48, 176), (36, 218)], [(66, 130), (64, 186), (56, 236)], [(78, 150), (80, 196), (78, 226)]], c)
    right = a.shape(ds.arcs([(196, 104, .1), (208, 140, .08), (216, 190, .06), (234, 230, -.1), (214, 226, -.02), (206, 244, -.1), (200, 196, .04), (196, 140, .03)]), ds.mix(c, 0.9))
    ds.strands(a, right, [[(208, 130), (208, 180), (214, 220)]], c)
    m = a.shape(ds.arcs([
        (64, 160, .1), (46, 110, .14), (70, 54, .14), (126, 30, .14), (184, 48, .14), (212, 96, .1), (206, 156, .02),
        (196, 128, -.06), (176, 128, -.12), (154, 110, -.04), (142, 140, -.14), (124, 114, -.1), (104, 142, -.1), (88, 124, .02), (80, 150, .05)]), c)
    ds.strands(a, m, [[(140, 46), (112, 64), (98, 100)], [(148, 48), (172, 64), (190, 100)], [(120, 46), (84, 68), (68, 120)]], c)
    ds.shine(a, m, [(76, 84), (108, 58), (146, 50)], c)


def wavy_ginger(ds, a, c=(214, 112, 66)) -> None:
    for pts, lines in (
        ([(62, 84, .1), (34, 116, .2), (38, 148, .22), (22, 176, .24), (34, 206, .22), (58, 222, .2), (84, 212, .16), (94, 190, .1), (84, 150, .05)],
         [[(54, 110), (46, 140), (58, 166), (48, 196)], [(70, 130), (64, 160), (76, 184), (70, 208)]]),
        ([(194, 112, .1), (206, 128, .2), (212, 150, .22), (230, 176, .24), (216, 204, .2), (198, 198, .1), (200, 150, .04)],
         [[(203, 134), (204, 150), (214, 172), (208, 194)]]),
    ):
        s = a.shape(ds.arcs(pts), ds.mix(c, 0.92))
        ds.strands(a, s, lines, c)
    m = a.shape(ds.arcs([
        (62, 150, .12), (46, 106, .14), (70, 52, .14), (128, 30, .14), (186, 48, .14), (212, 98, .1), (204, 146, .04), (196, 126, .1),
        (172, 130, -.16), (146, 118, .1), (118, 142, -.14), (92, 130, .05), (80, 138, .05)]), c)
    ds.strands(a, m, [[(150, 52), (152, 76), (140, 96)], [(112, 50), (106, 82), (94, 108)], [(178, 62), (184, 84), (180, 102)]], c)
    ds.shine(a, m, [(76, 84), (116, 60), (160, 58)], c)


def demon_silver(ds, a) -> None:
    c = (222, 218, 228)
    left = a.shape(ds.arcs([(66, 84, .08), (46, 130, .06), (42, 190, .04), (34, 248, -.06), (56, 232, .0), (64, 252, -.06), (78, 226, .03), (84, 170, .03), (82, 120, .05)]), ds.mix(c, 0.88))
    ds.strands(a, left, [[(58, 120), (54, 180), (50, 234)], [(72, 120), (70, 180), (66, 234)]], c)
    right = a.shape(ds.arcs([(196, 96, .06), (214, 140, .05), (212, 196, .04), (218, 242, -.06), (200, 222, .02), (198, 150, .02)]), ds.mix(c, 0.88))
    ds.strands(a, right, [[(206, 130), (205, 180), (208, 224)]], c)
    m = a.shape(ds.arcs([
        (64, 160, .08), (48, 116, .14), (72, 68, .14), (128, 50, .14), (184, 66, .14), (210, 110, .08), (204, 156, .03), (194, 124, -.05),
        (176, 104, -.08), (150, 120, -.1), (134, 88, -.1), (112, 126, -.1), (90, 120, .0), (80, 148, .03)]), c)
    ds.strands(a, m, [[(132, 60), (118, 82), (112, 110)], [(142, 60), (172, 76), (196, 108)], [(126, 64), (84, 88), (66, 130)]], c)
    ds.shine(a, m, [(76, 98), (100, 76), (128, 66)], c)


def braids_front(ds, a, c=(212, 120, 54)) -> None:
    for x0, side in ((58, -1), (204, 1)):
        for i in range(5):
            x, y = x0 + side * (4 + i * 3), 134 + i * 22
            m = a.shape(ds.smooth([(x - 15 + i, y), (x, y - 11), (x + 15 - i, y), (x + 11 - i, y + 15), (x, y + 21), (x - 11 + i, y + 15)]), ds.mix(c, 0.95), depth=4, line=2.8)
            a.line([(x - 8, y + 2), (x + 1, y + 12)], 2, ds.mix(c, 0.55), m, taper=True)
        x, y = x0 + side * 18, 242
        a.shape(ds.smooth([(x - 9, y - 7), (x + 9, y - 7), (x + 9, y + 2), (x - 9, y + 2)]), (206, 166, 84), depth=2, line=2.4)
    m = a.shape(ds.arcs([
        (60, 152, .12), (46, 104, .14), (70, 54, .14), (128, 32, .14), (186, 50, .14), (212, 100, .1), (204, 148, .03), (194, 128, -.1),
        (172, 124, -.12), (150, 146, -.1), (134, 122, -.12), (108, 148, -.1), (92, 128, -.02), (80, 140, .05)]), c)
    ds.strands(a, m, [[(134, 50), (126, 74), (112, 104)], [(150, 50), (160, 72), (156, 100)], [(92, 62), (72, 96), (66, 134)]], c)


def fox_back(ds, a) -> None:
    c = (62, 58, 76)
    m = a.shape(ds.arcs([(84, 96, -.1), (34, 84, .2), (6, 128, .14), (16, 176, .1), (0, 218, -.12), (24, 208, .0), (28, 234, -.12), (48, 190, .1), (52, 150, .08), (92, 134, .05)]), c, light=1.2)
    ds.strands(a, m, [[(50, 96), (26, 132), (28, 184)], [(66, 108), (40, 140), (38, 196)]], c)


def fox_bangs(ds, a, c=(62, 58, 76)) -> None:
    m = a.shape(ds.arcs([
        (80, 108, .1), (94, 82, .1), (116, 72, .06), (126, 50, .14), (146, 68, .06), (172, 76, .1), (188, 102, .06), (186, 128, -.1),
        (172, 106, -.1), (160, 134, -.12), (146, 106, -.12), (122, 138, -.12), (112, 110, -.1), (88, 136, -.04)]), c, light=1.2)
    ds.strands(a, m, [[(130, 72), (124, 92), (122, 118)], [(144, 76), (156, 94), (159, 118)], [(112, 82), (100, 100), (93, 122)]], c)
    ds.shine(a, m, [(98, 94), (118, 84), (146, 84)], c, 5)


# ---------------------------------------------------------------- 용병 8명


def garend() -> Image.Image:
    u = Unit("head_human_tan")
    u.base()
    u.hair(_hair_art(swept_blond), clip_brim=u.brim - 4)
    u.hat("hatf_paladin_circlet")
    return u.done()


def silvana() -> Image.Image:
    u = Unit("head_elf_fair")
    u.base()
    u.hair(_hair_art(long_silver), clip_brim=u.brim - 4)
    u.ears(ELF_EARS)
    u.hat("hatf_ranger_feather", 1.12)
    return u.done()


def torgrim() -> Image.Image:
    u = Unit("head_dwarf_older")
    u.base()
    u.hair(cell("hair_dwarf_beard"), clip_brim=u.brim - 4, cx=138, w=128, eye_y=100)
    u.hat("hatf_dwarf_horned")
    return u.done()


def gromsh() -> Image.Image:
    u = Unit("head_orc_olive")
    u.base()
    ds, a = u.ds, u.art
    ex, ey = u.eye
    skin = (163, 174, 102)
    for dy in (15, 21):  # 뺨의 전투 화장
        a.line([(ex - 38, ey + dy), (ex - 24, ey + dy + 3)], 3, (176, 52, 44), taper=True)
    c = ds.smooth([(ex + 22, ey - 30), (ex + 25, ey - 20), (ex + 24, ey - 11)], closed=False)
    a.line(c, 2.6, ds.mix(skin, 1.4), taper=True)
    a.line(c, 1.2, ds.mix(skin, 0.5), taper=True)
    u.hair(cell("hair_punk_mohawk"))
    u.ears([[(14, 88), (62, 104), (72, 150), (68, 168), (42, 156)], [(222, 104), (246, 92), (240, 130), (222, 152)]])
    for y in (0, 6):  # 귀걸이
        a.line(ds.ell(CX - 47, ey + 13 + y, 3.2, 3.6), 1.7, (88, 58, 24))
        a.line(ds.ell(CX - 47, ey + 13 + y, 3.2, 3.6), 0.9, (232, 190, 96))
    return u.done()


def kaira() -> Image.Image:
    u = Unit("head_beast_fox_orange")
    ds = u.ds
    u.hair(_hair_art(fox_back))
    u.art.shape(ds.smooth([(67, 104), (76, 102), (79, 120), (69, 122)]), (190, 48, 50), depth=2, line=1.8)  # 머리끈
    u.base()
    u.hair(_hair_art(fox_bangs))
    u.ears(FOX_EARS)
    a = u.art
    for x, y in ((175, 99), (176, 107)):  # 귀의 금고리 둘
        a.line(ds.ell(x, y, 3, 3.4), 1.9, (88, 58, 24))
        a.line(ds.ell(x, y, 3, 3.4), 1.0, (236, 194, 98))
    return u.done()


def maljara() -> Image.Image:
    import avatar_postprocess as ap

    u = Unit("head_tiefling_crimson")
    base = blank_head("head_tiefling_crimson")
    small = base.resize((256, 256), Image.Resampling.LANCZOS)
    horns = ap.horn_layer(small, True)
    u.base()
    u.hair(_hair_art(demon_silver))
    u.ears(TIEFLING_EARS)
    u.base(img=base, mask=horns.getchannel("A").resize((512, 512), Image.Resampling.BICUBIC))
    return u.done()


def lianna() -> Image.Image:
    u = Unit("head_elf_wood")
    u.base()
    u.hair(_hair_art(wavy_ginger), clip_brim=u.brim - 4)
    u.ears(ELF_EARS)
    u.hat("hatf_wizard_star", 1.02)
    return u.done()


def brunhilda() -> Image.Image:
    u = Unit("head_dwarf_rosy")
    u.base()
    u.hair(_hair_art(braids_front), clip_brim=u.brim - 6)
    u.hat("hatf_barbarian_band", 1.1, 2)
    return u.done()


# ---------------------------------------------------------------- 영입 후보 3명 + 새 얼굴 5명


def neat_brown(ds, a) -> None:
    c = (126, 82, 54)
    m = a.shape(ds.arcs([
        (62, 176, .08), (46, 134, .1), (42, 90, .14), (68, 48, .14), (124, 24, .14), (184, 44, .14), (212, 94, .1), (206, 156, .03),
        (196, 128, .04), (190, 100, -.1), (160, 98, .12), (116, 84, .1), (92, 104, -.08), (84, 136, .03), (78, 168, .04)]), c)
    ds.strands(a, m, [[(104, 46), (140, 54), (176, 80)], [(98, 56), (128, 70), (164, 90)], [(90, 56), (68, 84), (62, 130)], [(118, 36), (160, 44), (194, 78)]], c)
    ds.shine(a, m, [(108, 62), (138, 56), (170, 66)], c)


def slick_black(ds, a) -> None:
    c = (52, 46, 58)
    m = a.shape(ds.arcs([
        (64, 168, .06), (46, 126, .1), (38, 88, -.08), (56, 64, .1), (64, 34, -.08), (88, 38, .08), (104, 14, -.08), (126, 30, .08),
        (150, 12, -.08), (164, 34, .1), (190, 42, .1), (212, 94, .08), (206, 148, .03), (196, 112, .02), (176, 80, -.1), (144, 104, -.12),
        (112, 78, -.06), (88, 108, .02), (80, 150, .03)]), c, light=1.2)
    ds.strands(a, m, [[(140, 88), (134, 58), (114, 30)], [(150, 86), (158, 60), (152, 30)], [(108, 76), (88, 60), (66, 50)], [(178, 78), (186, 62), (184, 48)], [(84, 104), (64, 92), (48, 88)]], c)
    ds.shine(a, m, [(84, 72), (118, 56), (156, 58)], c, 5)


def _band(u: "Unit", color, trim, gem) -> None:
    """이마에 두르는 띠 (셀 좌표)."""
    ds, a = u.ds, u.art
    y = u.brim - 12  # 눈썹과 겹치면 안경처럼 보인다
    top = ds.smooth([(77, y - 2), (104, y + 2), (137, y + 3), (164, y), (179, y - 5)], closed=False)
    bot = [(x, v + 9) for x, v in reversed(top)]
    m = a.shape([*top, *bot], color, depth=3, line=2.2)
    a.line([(x, v + 2.2) for x, v in top], 1.2, trim, m)
    a.shape(ds.smooth([(137, y - 4), (145, y + 7), (137, y + 17), (129, y + 7)]), gem, depth=3, line=2.2)
    a.paint(a.mask(ds.ell(134.5, y + 4, 1.8, 2.6)), ds.mix(gem, 1.6))


def valentin() -> Image.Image:
    u = Unit("head_human_pale")
    u.base()
    u.hair(_hair_art(neat_brown))
    _band(u, (226, 180, 84), (255, 232, 160), (72, 146, 214))
    u.ears([[(20, 124), (60, 128), (72, 172), (62, 200), (30, 196)], [(218, 140), (236, 132), (238, 176), (218, 190)]])
    return u.done()


def nira() -> Image.Image:
    u = Unit("head_beast_wolf_silver")
    ds, a = u.ds, u.art
    u.base()
    u.hair(_hair_art(lambda d, x: fox_bangs(d, x, (214, 226, 232))))
    _band(u, (84, 132, 70), (150, 190, 110), (206, 158, 84))
    u.ears(WOLF_EARS)
    for deg, (x, y), c in ((0, (84, 138), (92, 150, 196)), (1, (79, 136), (196, 84, 70))):  # 귀밑에 단 깃털 둘
        a.shape(ds.smooth([(x, y), (x + 5, y + 10), (x + 2 - deg * 3, y + 25), (x - 5, y + 11)]), c, depth=2, line=1.9)
        a.line([(x, y + 3), (x + 1 - deg * 2, y + 21)], 1, ds.mix(c, 0.5))
    return u.done()


def zargas() -> Image.Image:
    import avatar_postprocess as ap

    u = Unit("head_tiefling_crimson")
    base = blank_head("head_tiefling_crimson")
    horns = ap.horn_layer(base.resize((256, 256), Image.Resampling.LANCZOS), True)
    u.base()
    u.hair(_hair_art(slick_black))
    u.ears(TIEFLING_EARS)
    u.base(img=base, mask=horns.getchannel("A").resize((512, 512), Image.Resampling.BICUBIC))
    ds, a = u.ds, u.art
    a.shape(ds.arcs([(126, 192, .1), (136, 189, .1), (147, 191, .06), (143, 204, -.06), (138, 215, -.06), (131, 204, .06)]), (52, 46, 58), depth=2, line=2.2)  # 턱수염
    for y in (0, 7):
        a.line(ds.ell(80, 166 + y, 2.8, 3.2), 1.8, (70, 64, 72))
        a.line(ds.ell(80, 166 + y, 2.8, 3.2), 0.9, (214, 218, 226))
    return u.done()


def wolf_warrior() -> Image.Image:
    u = Unit("head_beast_wolf_dark")
    u.base()
    u.hair(_hair_art(lambda d, x: fox_bangs(d, x, (170, 58, 52))))
    _band(u, (150, 158, 170), (220, 226, 234), (196, 60, 56))
    u.ears(WOLF_EARS)
    ds, a = u.ds, u.art
    ex, ey = u.eye
    c = ds.smooth([(ex + 17, ey - 8), (ex + 22, ey + 8), (ex + 20, ey + 24)], closed=False)  # 오른눈을 지나는 흉터
    a.line(c, 3.4, (54, 48, 52), taper=True)
    a.line(c, 1.8, (196, 168, 164), taper=True)
    return u.done()


def bear_barbarian() -> Image.Image:
    u = Unit("head_beast_bear_tawny")
    u.base()
    u.hat("hatf_cooking_pot", 1.02, 2)
    u.ears(BEAR_EARS)
    return u.done()


def orc_shaman() -> Image.Image:
    u = Unit("head_orc_scarred")
    u.base_below(u.brim - 8)
    u.hair(_hair_art(lambda d, x: braids_front(d, x, (212, 206, 190))), clip_brim=u.brim - 4)
    u.ears([[(14, 88), (62, 104), (72, 150), (68, 168), (42, 156)], [(222, 104), (246, 92), (240, 130), (222, 152)]])
    u.hat("hatf_wizard_patched", 1.02)
    return u.done()


def veteran_archer() -> Image.Image:
    u = Unit("head_human_veteran")
    ds = u.ds
    u.base_below(u.brim - 4)
    gray = (176, 176, 180)
    a = u.art
    beard = a.shape(ds.arcs([  # 입은 비우고 턱선만 덮는 수염
        (77, 152, .04), (82, 176, .05), (98, 196, -.08), (104, 206, .02), (114, 204, -.1), (126, 216, .02), (137, 207, -.1),
        (150, 213, .02), (158, 200, -.08), (170, 184, .04), (176, 156, .03), (168, 172, .04), (154, 184, .06), (137, 187, .06), (112, 184, .05), (92, 168, .04)]), gray)
    ds.strands(a, beard, [[(88, 172), (100, 190)], [(112, 190), (122, 208)], [(140, 192), (146, 206)], [(166, 180), (160, 194)]], gray)
    u.hair(ds.recolor(ds.hair_short_brown(), (1.5, 1.9, 2.5), 0.1), clip_brim=u.brim + 2)
    u.hat("hatf_straw_hat", 1.04)
    return u.done()


def violet_mage() -> Image.Image:
    import avatar_postprocess as ap

    u = Unit("head_tiefling_violet")
    base = blank_head("head_tiefling_violet")
    horns = ap.horn_layer(base.resize((256, 256), Image.Resampling.LANCZOS), False)
    u.base()
    u.hair(_hair_art(lambda d, x: wavy_ginger(d, x, (58, 122, 136))))
    u.ears(VIOLET_EARS)
    u.base(img=base, mask=horns.getchannel("A").resize((512, 512), Image.Resampling.BICUBIC))
    ds, a = u.ds, u.art
    a.shape(ds.star(104, 122, 8, 10), (244, 204, 96), depth=1, line=1.8)  # 별 머리핀
    return u.done()


UNIT_CELLS_2 = [
    ("unit_valentin", "발렌틴 (인간 사제기사)", valentin),
    ("unit_nira", "니라 (늑대 궁수)", nira),
    ("unit_zargas", "자르가스 (티플링 도적)", zargas),
    ("unit_wolf_warrior", "새 얼굴: 늑대 전사", wolf_warrior),
    ("unit_bear_barbarian", "새 얼굴: 곰 야만전사", bear_barbarian),
    ("unit_orc_shaman", "새 얼굴: 오크 마법사", orc_shaman),
    ("unit_veteran_archer", "새 얼굴: 노련한 인간 궁수", veteran_archer),
    ("unit_violet_mage", "새 얼굴: 보라 티플링 마법사", violet_mage),
]

UNIT_CELLS = [
    ("unit_garend", "가렌드 (인간 전사)", garend),
    ("unit_silvana", "실바나 (엘프 궁수)", silvana),
    ("unit_torgrim", "토르그림 (드워프 전사)", torgrim),
    ("unit_gromsh", "그롬쉬 (오크 야만전사)", gromsh),
    ("unit_kaira", "카이라 (여우 도적)", kaira),
    ("unit_maljara", "말자라 (티플링 마법사)", maljara),
    ("unit_lianna", "리안나 (엘프 마법사)", lianna),
    ("unit_brunhilda", "브룬힐다 (드워프 야만전사)", brunhilda),
]

# 몸 뒤로 보낼 머리카락 영역 (256 좌표). 턱선과 얼굴 옆 머리 가닥의 외곽선을 따라 자른다.
BACK_HAIR = {
    "unit_silvana": [(0, 186), (94, 186), (100, 201), (110, 211), (108, 199), (105, 188), (115, 193), (130, 199), (140, 201),
                     (150, 198), (163, 188), (167, 208), (175, 186), (256, 186), (256, 256), (0, 256)],
    "unit_maljara": [(0, 186), (92, 186), (98, 200), (109, 210), (105, 197), (102, 188), (115, 194), (130, 199), (139, 200),
                     (148, 198), (160, 190), (168, 187), (171, 207), (178, 186), (256, 186), (256, 256), (0, 256)],
    "unit_lianna": [(0, 186), (88, 186), (92, 198), (100, 205), (106, 197), (104, 188), (115, 193), (130, 199), (141, 200),
                    (150, 197), (162, 189), (169, 185), (172, 197), (176, 201), (182, 186), (256, 186), (256, 256), (0, 256)],
    "unit_torgrim": [(0, 186), (98, 186), (106, 212), (80, 256), (0, 256)],
    "unit_kaira": [(0, 186), (79, 186), (79, 256), (0, 256)],
}
