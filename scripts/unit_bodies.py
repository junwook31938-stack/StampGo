"""
완성형 몸통 초안: 바지·신발·옷을 한 장으로 굽는다. 팔은 무기를 휘둘러야 해서 넣지 않는다.

256 좌표의 셀 안에서 모두 같은 규격을 쓴다 (게임의 리그 1 = 셀 1.6).
  몸 중심 x=128, 발바닥 y=236, 목깃 위쪽 y=약 45, 어깨 관절 (69, 71)과 (190, 71)
draft_sheets.py가 "초안6" 시트로 묶어 저장하고 적용한다.
"""

from __future__ import annotations

from typing import Callable, Tuple

from PIL import Image

from unit_heads import Unit

Color = Tuple[int, int, int]
CX, GROUND, U = 128.0, 236.0, 1.6
SOLE = {"boot_paladin_greaves": 212, "boot_knight_iron": 212, "boot_rogue_stealth": 199, "boot_barbarian_fur": 201,
        "star": 206, "patched": 206}


class Body:
    paste = Unit.paste

    def __init__(self, outfit: str, boot: str, pants: Color, shade: float = 0.72):
        import draft_sheets as ds

        self.ds, self.art = ds, ds.Art(256, 256)
        a = self.art
        # 허리에서 신발목까지 이어지는 바지: 밑단과 신발 사이의 빈틈을 없앤다
        a.shape([(84, 150), (164, 150), (161, 190), (144, 190), (136, 183), (116, 183), (104, 190), (85, 190)],
                pants, shade, depth=7)
        boot_img = {"star": lambda: ds.boots((62, 72, 142), (238, 196, 92), False)(),
                    "patched": lambda: ds.boots((132, 92, 148), (150, 108, 70), True)(),
                    "boot_barbarian_fur": ds.boot_barbarian}.get(boot, lambda: ds.raw_cell(boot))()
        self.paste(boot_img, (128, SOLE[boot]), (CX, GROUND), 0.35 * U)
        self.paste(ds.raw_cell(outfit), (133, 18), (CX, GROUND - 127 * U), 0.47 * U)

    def done(self) -> Image.Image:
        return self.art.done()


def plain(*args) -> Callable[[], Image.Image]:
    return lambda: Body(*args).done()


def rogue() -> Image.Image:
    b = Body("outfit_assassin", "boot_rogue_stealth", (52, 50, 60))
    ds, a = b.ds, b.art
    for x, y in ((97, 166), (105, 168)):  # 허리에 꽂은 투척 단검 둘
        a.shape([(x - 3, y), (x + 3, y), (x + 2, y + 19), (x, y + 25), (x - 2, y + 19)], (188, 196, 206), depth=2, line=2)
        a.shape([(x - 2.5, y - 9), (x + 2.5, y - 9), (x + 2.5, y), (x - 2.5, y)], (126, 44, 50), depth=1, line=2)
    return b.done()


def ranger() -> Image.Image:
    b = Body("outfit_ranger", "boot_rogue_stealth", (92, 74, 54))
    ds, a = b.ds, b.art
    a.shape(ds.smooth([(89, 158), (111, 160), (113, 178), (100, 184), (87, 177)]), (134, 88, 54), depth=4, line=2.6)  # 허리 주머니
    a.shape(ds.smooth([(88, 156), (112, 158), (111, 167), (100, 171), (89, 166)]), (158, 108, 68), depth=2, line=2.4)
    a.shape(ds.ell(100, 169, 2.6, 2.6), (226, 190, 104), depth=0, line=1.6)
    return b.done()


def wizard() -> Image.Image:
    b = Body("outfit_wizard", "star", (44, 48, 92))
    ds, a = b.ds, b.art
    a.shape(ds.ell(104, 171, 8, 9), (92, 206, 196), depth=3, line=2.4)  # 허리에 매단 물약
    a.shape([(101, 155), (107, 155), (107, 163), (101, 163)], (176, 128, 82), depth=1, line=2)
    a.paint(a.mask(ds.ell(101, 168, 2, 3)), (232, 255, 250))
    return b.done()


BODY_CELLS = [
    ("set_paladin", "성기사", plain("outfit_paladin", "boot_paladin_greaves", (70, 62, 62))),
    ("set_knight", "기사", plain("outfit_knight", "boot_knight_iron", (66, 68, 78))),
    ("set_assassin", "도적", rogue),
    ("set_ranger", "궁수", ranger),
    ("set_wizard", "별 마법사", wizard),
    ("set_wizard_patched", "누더기 마법사", plain("outfit_wizard_patched", "patched", (84, 66, 92))),
    ("set_barbarian", "야만전사", plain("outfit_barbarian", "boot_barbarian_fur", (236, 170, 128), 0.8)),
    ("set_tavern", "주점 앞치마", plain("outfit_tavern_apron", "boot_rogue_stealth", (84, 62, 48))),
]

# 야만전사의 살이 드러난 영역 (256 좌표)
BARBARIAN_CHEST = [(107, 46), (157, 46), (157, 74), (182, 78), (182, 130), (78, 130), (78, 78), (107, 76)]
