#!/usr/bin/env python3
"""
《도장 찍고 출격!》 1차 에셋(20종) 자동 크롭·투명화·리사이즈 파이프라인
- UI 레퍼런스 4종 -> docs/ui_refs/ 복사 (public/ 제외)
- 실전 게임 에셋 16종 -> public/assets/ 개별 PNG (총 157개) + manifest.json 생성
- Python Pillow + NumPy 기반
"""

from __future__ import annotations

import json
import math
import shutil
import sys
from collections import deque
from dataclasses import dataclass
from pathlib import Path
from typing import Dict, List, Optional, Tuple

import numpy as np
from PIL import Image, ImageFilter

REPO_ROOT = Path(__file__).resolve().parent.parent
RAW_DIR = REPO_ROOT / "에셋"
UI_REFS_DIR = REPO_ROOT / "docs" / "ui_refs"
OUT_ROOT = REPO_ROOT / "public" / "assets"

# 1. UI/연출 레퍼런스 4개 (public/ 제외 -> docs/ui_refs/)
UI_REF_MAPPING: List[Tuple[str, str]] = [
    ("이벤트 선택 카드.png", "ref_event_modal.png"),
    ("SHOP 탭 금화 이벤트.png", "ref_shop_modal.png"),
    ("SD 단일화 샘플 카드 시안.png", "ref_sd_modular_cards.png"),
    ("케미 컷신 시안.png", "ref_chemi_cutin.png"),
]

# 2. 지형 바닥 타일 5종 (1x1, tile_clean_512)
TILE_MAPPING: List[Tuple[str, str]] = [
    ("Forest.png", "tile_forest.png"),
    ("Mountain.png", "tile_mountain.png"),
    ("Swamp.png", "tile_swamp.png"),
    ("야간(Night) 지형 바닥 타일 수정본.png", "tile_night.png"),
    ("Fortress Wall.png", "tile_fortress.png"),
]


@dataclass
class SheetSpec:
    source_file: str
    out_subdir: str
    cols: int
    rows: int
    size: int
    names: List[str]
    mode: str  # 기본 투명화 모드
    cell_modes: Optional[Dict[str, str]] = None  # 특정 셀 모드 오버라이드
    margin_ratio: float = 0.015  # 1.5% 안쪽 안전 마진
    padding_ratio: float = 0.07  # 7% 여백 유지


SHEET_SPECS: List[SheetSpec] = [
    SheetSpec(
        source_file="적군 SD 몸통 파츠.png",
        out_subdir="sprites/enemies",
        cols=4,
        rows=4,
        size=256,
        mode="flood_white",
        names=[
            "enemy_goblin_infantry", "enemy_goblin_shaman", "enemy_bandit_raider", "enemy_wild_wolf",
            "enemy_orc_warrior", "enemy_orc_berserker", "enemy_swamp_leech", "enemy_undead_skeleton",
            "enemy_shadow_assassin", "enemy_mountain_crossbow", "enemy_gargoyle", "enemy_griffin",
            "enemy_wyvern", "enemy_orc_warchief", "enemy_dark_knight_captain", "enemy_rock_golem",
        ],
    ),
    SheetSpec(
        source_file="대형 바위 골렘 보스 수정본.png",
        out_subdir="sprites/enemies",
        cols=1,
        rows=1,
        size=256,
        mode="flood_white",
        margin_ratio=0.005,
        names=["enemy_rock_golem"],
    ),
    SheetSpec(
        source_file="지형 프롭 시트.png",
        out_subdir="sprites/props",
        cols=4,
        rows=4,
        size=256,
        mode="flood_white",
        names=[
            "prop_oak_tree", "prop_forest_bush", "prop_tree_stump", "prop_cliff_rock",
            "prop_rubble_pile", "prop_broken_statue", "decal_mud_puddle", "prop_dead_tree",
            "prop_swamp_reeds", "prop_campfire", "prop_pillar_torch", "prop_camp_tent",
            "prop_wall_pillar", "prop_barricade", "prop_battle_banner", "prop_watchtower_ruin",
        ],
    ),
    SheetSpec(
        source_file="전투 VFX 시트.png",
        out_subdir="vfx",
        cols=4,
        rows=4,
        size=256,
        mode="black_luma_alpha",
        names=[
            "vfx_slash_small", "vfx_slash_large", "vfx_cone_shockwave", "vfx_arrow_proj",
            "vfx_sword_wave", "vfx_explosion", "vfx_lightning", "vfx_vine_snare",
            "vfx_magic_shield", "vfx_heal_cross", "vfx_hit_starburst", "vfx_ground_ring",
            "decal_crater", "decal_scorch", "decal_rubble_bones", "decal_slash_scar",
        ],
        cell_modes={
            "decal_crater": "black_decal",
            "decal_scorch": "black_decal",
            "decal_rubble_bones": "black_decal",
            "decal_slash_scar": "black_decal",
        },
    ),
    SheetSpec(
        source_file="UI 아이콘 시트.png",
        out_subdir="ui/icons",
        cols=4,
        rows=4,
        size=128,
        mode="flood_white",
        names=[
            "race_human", "race_elf", "race_dwarf", "race_orc",
            "race_beastkin", "race_tiefling", "class_warrior", "class_rogue",
            "class_archer", "class_mage", "class_barbarian", "terrain_forest",
            "terrain_mountain", "terrain_swamp", "terrain_night", "terrain_fortress",
        ],
    ),
    SheetSpec(
        source_file="전용 결재용 스탬프 시트.png",
        out_subdir="ui/stamps",
        cols=4,
        rows=2,
        size=256,
        mode="flood_white",
        names=[
            "stamp_dispatch", "stamp_hire", "stamp_approve", "stamp_mediate",
            "stamp_inherit", "stamp_reject", "stamp_expired", "stamp_claimed",
        ],
        cell_modes={
            "stamp_reject": "global_white_holes",
            "stamp_expired": "global_white_holes",
            "stamp_claimed": "global_white_holes",
        },
    ),
    SheetSpec(
        source_file="소모품·보급품·선물·암시장 아이콘 시트.png",
        out_subdir="ui/items",
        cols=4,
        rows=4,
        size=128,
        mode="flood_white",
        names=[
            "item_heal_salve", "item_fire_oil", "item_smoke_bomb", "item_frost_potion",
            "item_express_carriage", "item_camp_rations", "item_scout_compass", "item_antidote_vial",
            "gift_dwarf_ale", "gift_elf_poetry", "gift_whetstone", "gift_ruby_brooch",
            "item_reconcile_tea", "item_indulgence_scroll", "item_treasure_map", "item_blackmarket_chest",
        ],
    ),
    SheetSpec(
        source_file="표정 파츠 시트.png",
        out_subdir="avatar/faces",
        cols=4,
        rows=4,
        size=128,
        mode="soft_white_matte",
        names=[
            "face_wink_smug", "face_coin_greedy", "face_drunk_dizzy", "face_deadpan",
            "face_berserk_rage", "face_fierce_grit", "face_star_hype", "face_sly_cat",
            "face_panic_terror", "face_hit_wince", "face_soul_shock", "face_ko_xx",
            "face_overworked", "face_peaceful_sleep", "face_teary_puppy", "face_heart_eyes",
        ],
    ),
    SheetSpec(
        source_file="만화적 소품 상태 마크 이펙트 시트.png",
        out_subdir="avatar/comics",
        cols=4,
        rows=4,
        size=128,
        mode="flood_white",
        names=[
            "prop_mouth_rose", "prop_eye_monocle", "prop_forehead_talisman", "prop_eye_heart_glasses",
            "prop_eye_eyepatch", "prop_eye_spiral_glasses", "prop_head_halo", "prop_cheek_bandage",
            "fx_hearts", "fx_sweat_drops", "fx_anger_vein", "fx_escaping_ghost",
            "fx_floating_coins", "fx_bubbles", "fx_stun_stars", "fx_gloom_cloud",
        ],
    ),
    SheetSpec(
        source_file="무표정 베이스 종족 파츠 시트.png",
        out_subdir="avatar/base_race",
        cols=4,
        rows=4,
        size=256,
        mode="flood_white",
        names=[
            "body_standard", "body_stocky", "body_slim", "outfit_basic_tunic",
            "race_horn_demon", "race_ear_elf", "race_ear_wolf", "race_ear_fox",
            "hair_dwarf_beard", "hair_spiky_tint", "hair_topknot_bone", "hair_punk_mohawk",
            "back_demon_tail", "back_wolf_tail", "back_fox_tail", "back_angel_wings",
        ],
    ),
    SheetSpec(
        source_file="직업 복장 B급 모자 투구 시트.png",
        out_subdir="avatar/outfit_hat",
        cols=4,
        rows=4,
        size=256,
        mode="flood_white",
        names=[
            "outfit_paladin", "outfit_knight", "outfit_assassin", "outfit_barbarian",
            "outfit_wizard", "outfit_wizard_patched", "outfit_ranger", "outfit_tavern_apron",
            "hat_knight_helm", "hat_dwarf_helm", "hat_assassin_hood", "hat_wizard_patched",
            "hat_cooking_pot", "hat_ranger_feather", "hat_paper_crown", "hat_nightcap",
        ],
    ),
]


def _dist_to_white(rgb: np.ndarray) -> np.ndarray:
    diff = 255.0 - rgb.astype(np.float32)
    return np.sqrt(np.sum(diff * diff, axis=2))


def _bfs_mask_from_seeds(cond: np.ndarray, seeds: List[Tuple[int, int]]) -> np.ndarray:
    h, w = cond.shape
    visited = np.zeros((h, w), dtype=bool)
    q: deque[Tuple[int, int]] = deque()
    for y, x in seeds:
        if 0 <= y < h and 0 <= x < w and cond[y, x] and not visited[y, x]:
            visited[y, x] = True
            q.append((y, x))
    while q:
        cy, cx = q.popleft()
        if cy > 0 and cond[cy - 1, cx] and not visited[cy - 1, cx]:
            visited[cy - 1, cx] = True
            q.append((cy - 1, cx))
        if cy + 1 < h and cond[cy + 1, cx] and not visited[cy + 1, cx]:
            visited[cy + 1, cx] = True
            q.append((cy + 1, cx))
        if cx > 0 and cond[cy, cx - 1] and not visited[cy, cx - 1]:
            visited[cy, cx - 1] = True
            q.append((cy, cx - 1))
        if cx + 1 < w and cond[cy, cx + 1] and not visited[cy, cx + 1]:
            visited[cy, cx + 1] = True
            q.append((cy, cx + 1))
    return visited


def _border_seeds(h: int, w: int) -> List[Tuple[int, int]]:
    seeds: List[Tuple[int, int]] = [
        (0, 0), (0, w - 1), (h - 1, 0), (h - 1, w - 1)
    ]
    step_x = max(1, w // 16)
    step_y = max(1, h // 16)
    for x in range(0, w, step_x):
        seeds.append((0, x))
        seeds.append((h - 1, x))
    for y in range(0, h, step_y):
        seeds.append((y, 0))
        seeds.append((y, w - 1))
    return seeds


def _defringe_white_1px(arr: np.ndarray) -> np.ndarray:
    """경계 1px 흰 테두리 디프린징: 투명 픽셀에 인접한 밝은 외곽 픽셀 알파 완화 및 색상 보정."""
    h, w, _ = arr.shape
    alpha = arr[:, :, 3]
    transparent = alpha == 0
    if not np.any(transparent) or np.all(transparent):
        return arr

    # 4방향 팽창으로 투명 영역 인접 불투명 픽셀 찾기
    adj_trans = np.zeros((h, w), dtype=bool)
    adj_trans[1:, :] |= transparent[:-1, :]
    adj_trans[:-1, :] |= transparent[1:, :]
    adj_trans[:, 1:] |= transparent[:, :-1]
    adj_trans[:, :-1] |= transparent[:, 1:]

    edge = adj_trans & (alpha > 0)
    rgb = arr[:, :, :3].astype(np.float32)
    dist = _dist_to_white(rgb)

    # 경계 1px 중 흰색에 가까운 픽셀은 알파 낮추고 RGB 디프린징(언프리멀티플라이 근사)
    fringe = edge & (dist < 110.0)
    if np.any(fringe):
        t = np.clip((dist[fringe] - 12.0) / 98.0, 0.0, 1.0)
        new_a = (alpha[fringe].astype(np.float32) * (t ** 1.15)).astype(np.uint8)
        arr[fringe, 3] = new_a
        # 밝기 편향을 살짝 눌러 흰 잔상을 억제
        for c in range(3):
            arr[fringe, c] = np.clip(rgb[fringe, c] * (0.45 + 0.55 * t), 0, 255).astype(np.uint8)
    return arr


def apply_flood_white(img: Image.Image, threshold: float = 28.0) -> Image.Image:
    rgba = img.convert("RGBA")
    arr = np.array(rgba, dtype=np.uint8)
    h, w, _ = arr.shape
    dist = _dist_to_white(arr[:, :, :3])
    white_cond = dist <= threshold
    bg = _bfs_mask_from_seeds(white_cond, _border_seeds(h, w))
    arr[bg, 3] = 0
    arr = _defringe_white_1px(arr)
    return Image.fromarray(arr, mode="RGBA")


def apply_global_white_holes(img: Image.Image, hard_thresh: float = 34.0, soft_thresh: float = 68.0) -> Image.Image:
    """고무 인주 도장용: 외곽뿐 아니라 닫힌 내부 흰 배경까지 모두 투명화."""
    rgba = img.convert("RGBA")
    arr = np.array(rgba, dtype=np.uint8)
    rgb = arr[:, :, :3].astype(np.float32)
    dist = _dist_to_white(rgb)

    # 완전 흰색은 투명
    hard_mask = dist <= hard_thresh
    arr[hard_mask, 3] = 0

    # 경계(부드러운 인주 가장자리)는 알파 페이드 + 디프린징
    soft_mask = (dist > hard_thresh) & (dist < soft_thresh)
    if np.any(soft_mask):
        t = (dist[soft_mask] - hard_thresh) / (soft_thresh - hard_thresh)
        t = np.clip(t, 0.0, 1.0)
        arr[soft_mask, 3] = np.clip(t * 255.0, 0, 255).astype(np.uint8)
        # 흰 배경 섞임 제거 (unpremultiply against white)
        safe_a = np.maximum(t[:, None], 0.15)
        unpremul = (rgb[soft_mask] - (1.0 - t[:, None]) * 255.0) / safe_a
        arr[soft_mask, :3] = np.clip(unpremul, 0, 255).astype(np.uint8)

    return Image.fromarray(arr, mode="RGBA")


def apply_soft_white_matte(img: Image.Image) -> Image.Image:
    """
    표정 파츠 전용 Soft Color-to-Alpha:
    - 볼 홍조, 보라 다크서클, 공포 세로선을 살리기 위해 흰색 배경 언프리멀티플라이 적용
    - 눈알 윤곽 내부의 닫힌 순백(흰자위)은 alpha=255 불투명으로 보호
    """
    rgba = img.convert("RGBA")
    arr = np.array(rgba, dtype=np.uint8)
    h, w, _ = arr.shape
    rgb = arr[:, :, :3].astype(np.float32)
    dist = _dist_to_white(rgb)

    # 1) 외부 흰 배경 영역 (모서리/테두리에서 연결된 밝은 영역)
    ext_white_cond = dist <= 45.0
    ext_bg = _bfs_mask_from_seeds(ext_white_cond, _border_seeds(h, w))

    # 2) 외부와 단절된 내부 순백/매우 밝은 영역(눈 흰자위, 하이라이트) 보호
    min_ch = np.min(rgb, axis=2)
    max_ch = np.max(rgb, axis=2)
    sat = max_ch - min_ch
    eye_white_protected = (~ext_bg) & (min_ch >= 220.0) & (sat <= 24.0)

    # 3) Soft Color-to-Alpha (흰색 배경 기준 언프리멀티플라이)
    #    완전 검은/진한 선은 alpha=255로 포화, 옅은 홍조/보라 다크서클은 부드러운 알파로 보존
    alpha_f = np.clip((255.0 - min_ch) / 215.0, 0.0, 1.0)
    # 채도가 있는 홍조/눈동자 등은 알파를 살짝 보강해서 잘리지 않게 유지
    sat_boost = np.clip(sat / 95.0, 0.0, 1.0)
    alpha_f = np.clip(np.maximum(alpha_f, sat_boost * 0.92), 0.0, 1.0)
    # 어두운 잉크선은 완전 불투명
    luma = 0.299 * rgb[:, :, 0] + 0.587 * rgb[:, :, 1] + 0.114 * rgb[:, :, 2]
    alpha_f[luma < 120.0] = 1.0
    # 외부 순백 배경 제거
    alpha_f[ext_bg & (dist <= 22.0)] = 0.0
    # 아주 옅은 노이즈 제거
    alpha_f[alpha_f < 0.04] = 0.0

    # 언프리멀티플라이: rgb = (src - (1 - a) * 255) / a
    safe_a = np.maximum(alpha_f[:, :, None], 0.08)
    unpremul = (rgb - (1.0 - alpha_f[:, :, None]) * 255.0) / safe_a
    out_rgb = np.clip(unpremul, 0, 255).astype(np.uint8)
    out_a = np.clip(alpha_f * 255.0, 0, 255).astype(np.uint8)

    # 눈알 내부 흰자위 불투명(255) 복원
    out_rgb[eye_white_protected] = arr[eye_white_protected, :3]
    out_a[eye_white_protected] = 255

    out = np.dstack([out_rgb, out_a])
    return Image.fromarray(out, mode="RGBA")


def apply_black_luma_alpha(img: Image.Image) -> Image.Image:
    """전투 VFX R0~R2: 순흑 배경 -> alpha = max(R, G, B) 변환 + RGB 언프리멀티플라이."""
    rgba = img.convert("RGBA")
    arr = np.array(rgba, dtype=np.uint8)
    rgb = arr[:, :, :3].astype(np.float32)
    alpha = np.max(rgb, axis=2)

    # 배경 노이즈 컷
    alpha_clean = np.where(alpha < 8.0, 0.0, alpha)
    safe_a = np.maximum(alpha_clean[:, :, None] / 255.0, 1e-4)
    unpremul = np.where(alpha_clean[:, :, None] > 0, rgb / safe_a, 0.0)

    out_rgb = np.clip(unpremul, 0, 255).astype(np.uint8)
    out_a = np.clip(alpha_clean, 0, 255).astype(np.uint8)
    return Image.fromarray(np.dstack([out_rgb, out_a]), mode="RGBA")


def apply_black_decal(img: Image.Image, low: float = 14.0, high: float = 28.0) -> Image.Image:
    """전투 VFX R3 바닥 데칼: 배경 순흑(luma < 14)만 투명화해 어두운 그을음 색상을 보존."""
    rgba = img.convert("RGBA")
    arr = np.array(rgba, dtype=np.uint8)
    rgb = arr[:, :, :3].astype(np.float32)
    luma = 0.299 * rgb[:, :, 0] + 0.587 * rgb[:, :, 1] + 0.114 * rgb[:, :, 2]

    alpha_f = np.clip((luma - low) / max(1.0, high - low), 0.0, 1.0)
    out_a = np.clip(alpha_f * 255.0, 0, 255).astype(np.uint8)
    return Image.fromarray(np.dstack([arr[:, :, :3], out_a]), mode="RGBA")


def apply_mode(img: Image.Image, mode: str) -> Image.Image:
    if mode == "flood_white":
        return apply_flood_white(img)
    if mode == "global_white_holes":
        return apply_global_white_holes(img)
    if mode == "soft_white_matte":
        return apply_soft_white_matte(img)
    if mode == "black_luma_alpha":
        return apply_black_luma_alpha(img)
    if mode == "black_decal":
        return apply_black_decal(img)
    raise ValueError(f"Unknown mode: {mode}")


def trim_and_fit(img: Image.Image, target_size: int, padding_ratio: float = 0.07) -> Image.Image:
    """타이트 바운딩 박스 추출 후 정사각 캔버스 중앙 정렬 (6~8% 여백 유지) + Lanczos 리사이즈."""
    arr = np.array(img, dtype=np.uint8)
    alpha = arr[:, :, 3]
    ys, xs = np.where(alpha > 16)
    if len(xs) == 0 or len(ys) == 0:
        return Image.new("RGBA", (target_size, target_size), (0, 0, 0, 0))

    x0, x1 = int(xs.min()), int(xs.max()) + 1
    y0, y1 = int(ys.min()), int(ys.max()) + 1
    cropped = img.crop((x0, y0, x1, y1))

    cw, ch = cropped.size
    inner_size = max(1, int(round(target_size * (1.0 - 2.0 * padding_ratio))))
    scale = min(inner_size / cw, inner_size / ch)
    nw = max(1, int(round(cw * scale)))
    nh = max(1, int(round(ch * scale)))
    resized = cropped.resize((nw, nh), Image.Resampling.LANCZOS)

    canvas = Image.new("RGBA", (target_size, target_size), (0, 0, 0, 0))
    px = (target_size - nw) // 2
    py = (target_size - nh) // 2
    canvas.paste(resized, (px, py), resized)
    return canvas


def clean_tile_512(src_path: Path, dst_path: Path) -> dict:
    """
    지형 바닥 타일 5종:
    - 불투명 RGBA(alpha=255) 유지
    - 우하단 모서리(우측/하단 12% 영역) 반짝이 워터마크를 인접 텍스처 패치 복사 + 경계 페더링으로 제거
    - 512x512 Lanczos 리사이즈
    """
    img = Image.open(src_path).convert("RGBA")
    arr = np.array(img, dtype=np.uint8)
    arr[:, :, 3] = 255
    h, w, _ = arr.shape

    patch_w = max(24, int(round(w * 0.125)))
    patch_h = max(24, int(round(h * 0.125)))
    y0 = h - patch_h
    x0 = w - patch_w

    # 인접 위쪽 패치를 우선 사용하고 좌측 패치와 혼합해 부자연스러운 반복 완화
    src_up = arr[y0 - patch_h : y0, x0 : w, :3].astype(np.float32)
    src_left = arr[y0 : h, x0 - patch_w : x0, :3].astype(np.float32)
    blended_patch = (src_up * 0.55 + src_left * 0.45)

    # 경계 페더링 마스크 (좌측/상단 28px 부드럽게 전환)
    feather = max(8, min(28, patch_w // 4, patch_h // 4))
    mask = np.ones((patch_h, patch_w), dtype=np.float32)
    for y in range(feather):
        mask[y, :] = np.minimum(mask[y, :], (y + 1) / float(feather))
    for x in range(feather):
        mask[:, x] = np.minimum(mask[:, x], (x + 1) / float(feather))
    mask_img = Image.fromarray((mask * 255).astype(np.uint8), mode="L").filter(
        ImageFilter.GaussianBlur(radius=3)
    )
    mask_f = np.array(mask_img, dtype=np.float32)[:, :, None] / 255.0

    dst_region = arr[y0:h, x0:w, :3].astype(np.float32)
    cleaned_region = blended_patch * mask_f + dst_region * (1.0 - mask_f)
    arr[y0:h, x0:w, :3] = np.clip(cleaned_region, 0, 255).astype(np.uint8)

    out = Image.fromarray(arr, mode="RGBA").resize((512, 512), Image.Resampling.LANCZOS)
    dst_path.parent.mkdir(parents=True, exist_ok=True)
    out.save(dst_path, "PNG")
    return {
        "file": str(dst_path.relative_to(OUT_ROOT)).replace("\\", "/"),
        "size": [512, 512],
        "mode": "tile_clean_512",
        "source": src_path.name,
        "watermark_patch": [x0, y0, patch_w, patch_h],
    }


def analyze_output(path: Path, mode: str) -> dict:
    """빈 이미지 및 과도한 잔여 흰 테두리 검증."""
    img = Image.open(path).convert("RGBA")
    arr = np.array(img, dtype=np.uint8)
    alpha = arr[:, :, 3]
    total = alpha.size
    opaque = int(np.sum(alpha > 16))
    opaque_ratio = opaque / max(1, total)

    white_fringe_ratio = 0.0
    if mode in ("flood_white", "global_white_holes"):
        trans = alpha <= 16
        h, w = alpha.shape
        adj = np.zeros((h, w), dtype=bool)
        adj[1:, :] |= trans[:-1, :]
        adj[:-1, :] |= trans[1:, :]
        adj[:, 1:] |= trans[:, :-1]
        adj[:, :-1] |= trans[:, 1:]
        edge = adj & (alpha > 16)
        edge_count = int(np.sum(edge))
        if edge_count > 0:
            dist = _dist_to_white(arr[:, :, :3])
            bright_edge = int(np.sum(edge & (dist < 30.0)))
            white_fringe_ratio = bright_edge / edge_count

    return {
        "empty": opaque_ratio < 0.005,
        "opaqueRatio": round(opaque_ratio, 4),
        "whiteFringeRatio": round(white_fringe_ratio, 4),
    }


def main() -> int:
    if not RAW_DIR.exists():
        print(f"[ERROR] 원본 에셋 폴더가 없습니다: {RAW_DIR}", file=sys.stderr)
        return 1

    print("=" * 72)
    print("《도장 찍고 출격!》 1차 에셋(20종) 자동 크롭·투명화 파이프라인")
    print("=" * 72)

    # A. UI 레퍼런스 4개 복사 (docs/ui_refs/)
    UI_REFS_DIR.mkdir(parents=True, exist_ok=True)
    print("\n[A] UI 레퍼런스 4종 복사 -> docs/ui_refs/")
    for src_name, dst_name in UI_REF_MAPPING:
        src_path = RAW_DIR / src_name
        dst_path = UI_REFS_DIR / dst_name
        if not src_path.exists():
            print(f"  [MISS] {src_name}")
            return 1
        shutil.copy2(src_path, dst_path)
        print(f"  [OK] {src_name} -> docs/ui_refs/{dst_name}")

    # B. 실전 게임 에셋 가공 -> public/assets/
    OUT_ROOT.mkdir(parents=True, exist_ok=True)
    manifest: dict = {
        "version": "1.0.0",
        "totalExpected": 157,
        "assets": {},
        "categories": {},
        "reservedPhase2": {
            "sprites/weapons": "무기 16종 (2차 보충 예정, 현재 코드/SVG 폴백)",
            "ui/seals": "판정용 밀랍 인장 4종 (2차 보충 예정, 현재 CSS/SVG 폴백)",
            "sprites/minions": "미니언 4종 (2차 보충 예정)",
        },
    }

    empty_issues: List[str] = []
    fringe_warnings: List[str] = []
    produced_files: set[str] = set()

    print("\n[B-1] 지형 바닥 타일 5종 가공 (tile_clean_512)")
    manifest["categories"]["tiles"] = []
    for src_name, dst_name in TILE_MAPPING:
        src_path = RAW_DIR / src_name
        dst_path = OUT_ROOT / "tiles" / dst_name
        if not src_path.exists():
            print(f"  [MISS] {src_name}")
            return 1
        info = clean_tile_512(src_path, dst_path)
        key = dst_name[:-4]
        manifest["assets"][f"tiles/{key}"] = info
        manifest["categories"]["tiles"].append(info["file"])
        produced_files.add(info["file"])
        print(f"  [OK] {src_name} -> public/assets/{info['file']}")

    print("\n[B-2] 스프라이트 / VFX / UI / 아바타 시트 11종 크롭 및 투명화")
    for spec in SHEET_SPECS:
        src_path = RAW_DIR / spec.source_file
        if not src_path.exists():
            print(f"  [MISS] {spec.source_file}")
            return 1

        sheet_img = Image.open(src_path).convert("RGBA")
        sw, sh = sheet_img.size
        cell_w = sw / spec.cols
        cell_h = sh / spec.rows
        out_dir = OUT_ROOT / spec.out_subdir
        out_dir.mkdir(parents=True, exist_ok=True)
        manifest["categories"].setdefault(spec.out_subdir, [])

        print(f"  -> {spec.source_file} ({sw}x{sh}, {spec.cols}x{spec.rows}, {spec.size}px)")
        for idx, name in enumerate(spec.names):
            r = idx // spec.cols
            c = idx % spec.cols
            mx = cell_w * spec.margin_ratio
            my = cell_h * spec.margin_ratio
            box = (
                int(round(c * cell_w + mx)),
                int(round(r * cell_h + my)),
                int(round((c + 1) * cell_w - mx)),
                int(round((r + 1) * cell_h - my)),
            )
            cell = sheet_img.crop(box)
            cell_mode = (spec.cell_modes or {}).get(name, spec.mode)
            processed = apply_mode(cell, cell_mode)
            fitted = trim_and_fit(processed, spec.size, spec.padding_ratio)

            dst_path = out_dir / f"{name}.png"
            fitted.save(dst_path, "PNG")
            rel = str(dst_path.relative_to(OUT_ROOT)).replace("\\", "/")
            stats = analyze_output(dst_path, cell_mode)

            if stats["empty"]:
                empty_issues.append(rel)
            if stats["whiteFringeRatio"] > 0.25:
                fringe_warnings.append(f"{rel} ({stats['whiteFringeRatio']*100:.1f}%)")

            manifest["assets"][f"{spec.out_subdir}/{name}"] = {
                "file": rel,
                "size": [spec.size, spec.size],
                "mode": cell_mode,
                "source": spec.source_file,
                "cell": [r, c],
                "opaqueRatio": stats["opaqueRatio"],
                "whiteFringeRatio": stats["whiteFringeRatio"],
            }
            if rel not in manifest["categories"][spec.out_subdir]:
                manifest["categories"][spec.out_subdir].append(rel)
            produced_files.add(rel)

    manifest["totalProduced"] = len(produced_files)
    manifest_path = OUT_ROOT / "manifest.json"
    with manifest_path.open("w", encoding="utf-8") as f:
        json.dump(manifest, f, ensure_ascii=False, indent=2)

    print("\n" + "=" * 72)
    print("검증 리포트")
    print("=" * 72)
    print(f"총 출력 고유 PNG 개수: {len(produced_files)} / 예상 157")
    for cat, items in sorted(manifest["categories"].items()):
        print(f"  - {cat:22s}: {len(items):2d}개")
    print(f"빈 이미지 의심(불투명 < 0.5%): {len(empty_issues)}건")
    for item in empty_issues:
        print(f"    ! {item}")
    print(f"잔여 흰 테두리 경고(외곽 순백 > 25%): {len(fringe_warnings)}건")
    for item in fringe_warnings:
        print(f"    ? {item}")
    print(f"manifest.json 저장 완료: {manifest_path}")

    if len(produced_files) != 157 or empty_issues:
        return 2
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
