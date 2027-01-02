#!/usr/bin/env python3
"""
《도장 찍고 출격!》 1차 에셋(20종) 자동 크롭·투명화·리사이즈 파이프라인
- UI 레퍼런스 4종 -> docs/ui_refs/ 복사 (public/ 제외)
- 실전 게임 에셋 16종 -> public/assets/ 개별 PNG (총 157개) + manifest.json 생성
- Python Pillow + NumPy 기반
"""

from __future__ import annotations

import io
import json
import math
import shutil
import sys
import time
from collections import deque
from concurrent.futures import ProcessPoolExecutor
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

# 3. 16:9 순수 배경 2종 (bg_clean_16_9, 불투명 1920x1080)
BG_16_9_MAPPING: List[Tuple[str, str]] = [
    ("대륙 원정 지도 순수 배경.png", "bg_world_map.png"),
    ("길드 내부 4시설 횡단면 순수 배경.png", "bg_guild_interior.png"),
]

# 4. 3차 길드 방 모듈 시트 3종 (2x2, room_tile_clean, 640x360)
# 기본 4시설 별도 시트가 없으면 길드 내부 4시설 횡단면 순수 배경.png를 2x2 폴백 분할
GUILD_ROOM_SHEETS: List[Tuple[str, List[str], bool]] = [
    (
        "기본 4시설 모듈 시트.png",
        ["room_lounge", "room_training", "room_clinic", "room_forge"],
        True,  # 우하단 반짝이 표식 제거
    ),
    (
        "지상 증축 방 모듈 4종.png",
        ["room_dormitory", "room_counseling", "room_intel", "room_depot"],
        True,
    ),
    (
        "중앙 계단 코어 & 지하 증축 방 모듈 4종.png",
        ["room_stair_core", "room_excavation", "room_sanatorium", "room_blackmarket"],
        True,
    ),
]

GUILD_PROP_SHEET = (
    "업그레이드 장식 & 시설 인터랙션 프롭.png",
    [
        ("upg_chandelier", "soft_white_matte"),
        ("upg_crimson_carpet", "flood_white"),
        ("upg_heraldic_shield", "flood_white"),
        ("upg_apothecary_cabinet", "flood_white"),
        ("act_bed_blanket", "flood_white"),
        ("act_training_dummy", "flood_white"),
        ("fx_build_dust", "flood_white"),
        ("ui_room_plaque", "flood_white"),
    ],
)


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
    row_bounds: Optional[List[float]] = None  # 균등 행이 아닌 시트의 행 경계(0~1, rows+1개)
    paper_border: int = 0  # >0 이면 다이컷 종이 인형 테두리(px) 추가
    align_bottom: bool = False  # True 면 모든 캐릭터 발바닥을 하단 기준선에 맞춤
    flip_x: bool = False  # True 면 원본 셀을 좌우 반전해 기준 방향(우향)에 맞춤


SHEET_SPECS: List[SheetSpec] = [
    SheetSpec(
        source_file="적군 16종 완성형 4×4 시트.png",
        out_subdir="sprites/enemies",
        cols=4,
        rows=4,
        size=256,
        mode="flood_white_holes",
        padding_ratio=0.09,
        paper_border=7,
        align_bottom=True,
        names=[
            "enemy_goblin_infantry", "enemy_goblin_shaman", "enemy_bandit_raider", "enemy_wild_wolf",
            "enemy_orc_warrior", "enemy_orc_berserker", "enemy_swamp_leech", "enemy_undead_skeleton",
            "enemy_shadow_assassin", "enemy_mountain_crossbow", "enemy_gargoyle", "enemy_griffin",
            "enemy_wyvern", "enemy_orc_warchief", "enemy_dark_knight_captain", "enemy_rock_golem",
        ],
    ),
    SheetSpec(
        source_file="적군 16종 기합 공격 컷 4×4 시트.png",
        out_subdir="sprites/enemies",
        cols=4,
        rows=4,
        size=256,
        mode="flood_white_holes",
        padding_ratio=0.09,
        paper_border=7,
        align_bottom=True,
        flip_x=True,
        names=[
            "enemy_goblin_infantry_action", "enemy_goblin_shaman_action", "enemy_bandit_raider_action", "enemy_wild_wolf_action",
            "enemy_orc_warrior_action", "enemy_orc_berserker_action", "enemy_swamp_leech_action", "enemy_undead_skeleton_action",
            "enemy_shadow_assassin_action", "enemy_mountain_crossbow_action", "enemy_gargoyle_action", "enemy_griffin_action",
            "enemy_wyvern_action", "enemy_orc_warchief_action", "enemy_dark_knight_captain_action", "enemy_rock_golem_action",
        ],
    ),
    SheetSpec(
        source_file="아군 길드원 빈손 SD 16종.png",
        out_subdir="sprites/allies",
        cols=4,
        rows=4,
        size=256,
        mode="flood_white_holes",
        padding_ratio=0.09,
        paper_border=7,
        align_bottom=True,
        names=[
            "ally_garend", "ally_silvana", "ally_torgrim", "ally_gromsh",
            "ally_kaira", "ally_maljara", "ally_lianna", "ally_brunhilda",
            "ally_valentin", "ally_nira", "ally_zargas", "ally_ulgar",
            "ally_bruno", "ally_gruma", "ally_harbin", "ally_velis",
        ],
    ),
    SheetSpec(
        source_file="아군 길드원 빈손 기합공격 컷 16종.png",
        out_subdir="sprites/allies",
        cols=4,
        rows=4,
        size=256,
        mode="flood_white_holes",
        padding_ratio=0.09,
        paper_border=7,
        align_bottom=True,
        names=[
            "ally_garend_action", "ally_silvana_action", "ally_torgrim_action", "ally_gromsh_action",
            "ally_kaira_action", "ally_maljara_action", "ally_lianna_action", "ally_brunhilda_action",
            "ally_valentin_action", "ally_nira_action", "ally_zargas_action", "ally_ulgar_action",
            "ally_bruno_action", "ally_gruma_action", "ally_harbin_action", "ally_velis_action",
        ],
    ),
    SheetSpec(
        source_file="아군 길드원 빈손 피격 방어 컷 16종.png",
        out_subdir="sprites/allies",
        cols=4,
        rows=4,
        size=256,
        mode="flood_white_holes",
        padding_ratio=0.09,
        paper_border=7,
        align_bottom=True,
        names=[
            "ally_garend_hit", "ally_silvana_hit", "ally_torgrim_hit", "ally_gromsh_hit",
            "ally_kaira_hit", "ally_maljara_hit", "ally_lianna_hit", "ally_brunhilda_hit",
            "ally_valentin_hit", "ally_nira_hit", "ally_zargas_hit", "ally_ulgar_hit",
            "ally_bruno_hit", "ally_gruma_hit", "ally_harbin_hit", "ally_velis_hit",
        ],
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
        cell_modes={
            "hair_dwarf_beard": "global_white_holes",
        },
        # 실측 행 여백 기준 경계: 균등 4분할하면 body 다리가 잘려 아래 귀/뿔 셀로 섞여 들어간다
        row_bounds=[0.0, 644 / 2048, 1030 / 2048, 1597 / 2048, 1.0],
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
    # === 2차 에셋 시트 7종 ===
    SheetSpec(
        source_file="종족별 B급 SD 두상 베이스 16종 시트.png",
        out_subdir="avatar/heads",
        cols=4,
        rows=4,
        size=256,
        mode="flood_white",
        names=[
            "head_human_peach", "head_human_tan", "head_human_pale", "head_human_veteran",
            "head_elf_fair", "head_elf_wood", "head_dwarf_rosy", "head_dwarf_older",
            "head_orc_olive", "head_orc_scarred", "head_tiefling_crimson", "head_tiefling_violet",
            "head_beast_wolf_silver", "head_beast_wolf_dark", "head_beast_fox_orange", "head_beast_bear_tawny",
        ],
    ),
    SheetSpec(
        source_file="기본 일상 표정 16종 시트.png",
        out_subdir="avatar/faces_default",
        cols=4,
        rows=4,
        size=128,
        mode="soft_white_matte",
        names=[
            "face_default_heroic", "face_default_cheerful_f", "face_default_rookie", "face_default_smirk",
            "face_default_stoic", "face_default_grumpy", "face_default_serene", "face_default_aloof",
            "face_default_derpy", "face_default_sleepy", "face_default_cheeky", "face_default_nervous",
            "face_default_orc_tusk", "face_default_fang_cat", "face_default_freckles", "face_default_scarred",
        ],
    ),
    SheetSpec(
        source_file="무기 & 전설 유품 시트.png",
        out_subdir="sprites/weapons",
        cols=4,
        rows=4,
        size=128,
        mode="flood_white_holes",
        padding_ratio=0.10,
        paper_border=4,
        names=[
            "weapon_iron_sword", "weapon_claymore", "weapon_twin_daggers", "weapon_battle_axe",
            "weapon_paladin_hammer", "weapon_heater_shield", "weapon_hunting_bow", "weapon_crossbow",
            "weapon_flame_staff", "weapon_frost_staff", "weapon_poison_dagger", "weapon_lightning_wand",
            "weapon_sunblade", "weapon_cursed_greatsword", "weapon_dragonbone_bow", "weapon_celestial_staff",
        ],
    ),
    SheetSpec(
        source_file="판정용 밀랍 봉인 인장 시트.png",
        out_subdir="ui/seals",
        cols=2,
        rows=2,
        size=256,
        mode="flood_white",
        names=[
            "seal_favored", "seal_contested",
            "seal_perilous", "seal_blind",
        ],
    ),
    SheetSpec(
        source_file="세력 미니언 길드 스태프 라이벌 이벤트 NPC.png",
        out_subdir="sprites/npcs",
        cols=4,
        rows=4,
        size=256,
        mode="flood_white",
        padding_ratio=0.09,
        paper_border=6,
        align_bottom=True,
        names=[
            "minion_kingdom_squire", "minion_merchant_guard", "minion_forest_ranger", "minion_temple_acolyte",
            "npc_staff_instructor", "npc_staff_healer", "npc_staff_blacksmith", "npc_staff_counselor",
            "npc_rival_silver", "npc_rival_scales", "npc_rival_crow", "npc_rival_fang",
            "npc_event_peddler", "npc_event_innkeeper", "npc_event_courier", "npc_event_noble",
        ],
    ),
    SheetSpec(
        source_file="2차 B급 코믹 이펙트 특수 소품 말풍선.png",
        out_subdir="avatar/comics_2",
        cols=4,
        rows=4,
        size=128,
        mode="flood_white",
        names=[
            "fx2_chuuni_flame", "fx2_snot_bubble", "fx2_star_burst", "fx2_white_flag",
            "fx2_angry_steam", "fx2_clang_spark", "fx2_speed_lines", "fx2_waterfall_tears",
            "fx2_empty_wallet", "fx2_broken_heart", "fx2_beer_mug", "fx2_gold_pouch",
            "fx2_exclaim", "fx2_question", "fx2_zzz", "fx2_speech_bubble",
        ],
        cell_modes={
            "fx2_speed_lines": "global_white_holes",
        },
    ),
    SheetSpec(
        source_file="대륙 지도(MAP)용 원정 마커 의뢰 핀 깃발.png",
        out_subdir="ui/map_markers",
        cols=4,
        rows=4,
        size=128,
        mode="flood_white",
        names=[
            "map_token_banner", "map_token_wagon", "map_token_cavalry", "map_badge_arrived",
            "map_pin_contract", "map_pin_urgent", "map_pin_boss", "map_pin_secret",
            "map_flag_silver", "map_flag_scales", "map_flag_crow", "map_flag_fang",
            "map_event_plague", "map_event_festival", "map_event_blizzard", "map_event_war",
        ],
    ),
    # === 3차 보강 파츠 2종 (32 PNG -> 누적 311 PNG) ===
    SheetSpec(
        source_file="SD 팔손다리(장갑신발) 전용 파츠 시트.png",
        out_subdir="avatar/limbs",
        cols=4,
        rows=4,
        size=256,
        mode="flood_white",
        names=[
            "arm_base_idle", "arm_base_cheer", "arm_base_ready", "leg_base_bare",
            "arm_paladin_gauntlet", "arm_knight_gauntlet", "arm_rogue_bracer", "arm_barbarian_fur",
            "arm_wizard_star", "arm_wizard_patched", "arm_ranger_leaf", "arm_tavern_apron",
            "boot_paladin_greaves", "boot_knight_iron", "boot_rogue_stealth", "boot_barbarian_fur",
        ],
    ),
    SheetSpec(
        source_file="내부 투명 모자투구 시트.png",
        out_subdir="avatar/hats_front",
        cols=4,
        rows=4,
        size=256,
        mode="flood_white",
        cell_modes={
            "hatf_assassin_hood": "global_white_holes",
            "hatf_cleric_coif": "flood_white_center",
        },
        names=[
            "hatf_knight_open", "hatf_paladin_circlet", "hatf_dwarf_horned", "hatf_barbarian_band",
            "hatf_assassin_hood", "hatf_ranger_feather", "hatf_wizard_star", "hatf_wizard_patched",
            "hatf_cooking_pot", "hatf_paper_crown", "hatf_nightcap", "hatf_straw_hat",
            "hatf_merchant_beret", "hatf_cleric_coif", "hatf_pirate_bicorne", "hatf_smith_goggles",
        ],
    ),
]


def save_png(img: Image.Image, path: Path) -> None:
    """개발 서버나 백신이 파일을 잠시 잡고 있으면 풀릴 때까지 다시 시도한다 (최대 약 5초)."""
    buf = io.BytesIO()
    img.save(buf, "PNG")
    for attempt in range(25):
        try:
            Path(path).write_bytes(buf.getvalue())
            return
        except OSError:
            if attempt == 24:
                raise
            time.sleep(0.2)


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


def apply_flood_white_center(img: Image.Image, threshold: float = 28.0) -> Image.Image:
    """외곽 + 셀 중앙(얼굴 구멍)의 흰 배경만 제거. 흰 천으로 된 모자의 천 부분은 보존."""
    arr = np.array(img.convert("RGBA"), dtype=np.uint8)
    h, w, _ = arr.shape
    white = _dist_to_white(arr[:, :, :3]) <= threshold
    seeds = _border_seeds(h, w) + [(h // 2 + dy, w // 2) for dy in range(-h // 10, h // 10, 4)]
    arr[_bfs_mask_from_seeds(white, seeds), 3] = 0
    return Image.fromarray(_defringe_white_1px(arr), mode="RGBA")


def apply_flood_white_holes(img: Image.Image, threshold: float = 28.0, min_hole_ratio: float = 0.0006) -> Image.Image:
    """무기용: 외곽 배경과 함께 활시위 안쪽·고리처럼 닫힌 순백 배경도 제거.
    잉크선으로 닫힌 칼날은 불투명하게 보존하고, 선 없이 번지는 발광만 반투명으로 풀어 준다."""
    arr = np.array(img.convert("RGBA"), dtype=np.uint8)
    h, w, _ = arr.shape
    rgb = arr[:, :, :3].astype(np.float32)
    dist = _dist_to_white(rgb)
    bg = _bfs_mask_from_seeds(dist <= threshold, _border_seeds(h, w))
    left = (dist <= threshold) & ~bg
    for y, x in zip(*np.where((dist <= 6.0) & ~bg)):
        if not left[y, x]:
            continue
        hole = _bfs_mask_from_seeds(left, [(int(y), int(x))])
        left &= ~hole
        # 칼날 하이라이트는 농담이 있고, 배경 구멍은 대부분 순백이다
        if hole.sum() >= min_hole_ratio * h * w and np.mean(dist[hole] <= 6.0) > 0.5:
            bg |= hole

    # 배경에서 잉크선을 넘지 않고 이어지는 밝은 발광 -> 흰색 기준 color-to-alpha
    glow_max = 150.0
    touch = np.zeros((h, w), dtype=bool)
    touch[1:, :] |= bg[:-1, :]
    touch[:-1, :] |= bg[1:, :]
    touch[:, 1:] |= bg[:, :-1]
    touch[:, :-1] |= bg[:, 1:]
    light = (dist < glow_max) & ~bg
    glow = _bfs_mask_from_seeds(light, list(zip(*(a.tolist() for a in np.where(touch & light)))))
    near_bg = np.array(Image.fromarray((bg * 255).astype(np.uint8)).filter(ImageFilter.MaxFilter(13))) > 0
    glow &= near_bg
    a = np.clip(dist / glow_max, 0.05, 1.0)
    unpremul = np.clip((rgb - (1.0 - a[:, :, None]) * 255.0) / a[:, :, None], 0, 255)
    arr[glow, :3] = unpremul[glow].astype(np.uint8)
    arr[glow, 3] = (a[glow] * 255.0).astype(np.uint8)
    arr[bg, 3] = 0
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
    if mode == "flood_white_center":
        return apply_flood_white_center(img)
    if mode == "flood_white_holes":
        return apply_flood_white_holes(img)
    if mode == "global_white_holes":
        return apply_global_white_holes(img)
    if mode == "soft_white_matte":
        return apply_soft_white_matte(img)
    if mode == "black_luma_alpha":
        return apply_black_luma_alpha(img)
    if mode == "black_decal":
        return apply_black_decal(img)
    raise ValueError(f"Unknown mode: {mode}")


def trim_and_fit(
    img: Image.Image,
    target_size: int,
    padding_ratio: float = 0.07,
    align_bottom: bool = False,
) -> Image.Image:
    """타이트 바운딩 박스 추출 후 정사각 캔버스 정렬 (6~9% 여백 유지) + Lanczos 리사이즈."""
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
    pad_px = int(round(target_size * padding_ratio))
    py = (target_size - pad_px - nh) if align_bottom else (target_size - nh) // 2
    canvas.paste(resized, (px, py), resized)
    return canvas


def add_paper_diecut_border(
    img: Image.Image,
    border_px: int = 7,
    edge_px: float = 1.8,
) -> Image.Image:
    """
    페이퍼 스탠디(다이컷 종이 인형) 스타일의 둥근 크림화이트 종이 테두리 + 얇은 종이 절단선을 입힌다.
    원본 불투명 실루엣(alpha > 140) 기준 유클리드 거리를 계산해 부드러운 안티앨리어싱 곡선을 생성한다.
    """
    arr = np.array(img.convert("RGBA"), dtype=np.float32)
    h, w, _ = arr.shape
    solid = arr[:, :, 3] > 140.0
    if not np.any(solid):
        return img

    outer_r = border_px + edge_px
    r_int = int(math.ceil(outer_r)) + 1
    dist = np.full((h, w), float(r_int + 2), dtype=np.float32)
    dist[solid] = 0.0

    for dy in range(-r_int, r_int + 1):
        y_src0 = max(0, -dy)
        y_src1 = min(h, h - dy)
        y_dst0 = max(0, dy)
        y_dst1 = min(h, h + dy)
        for dx in range(-r_int, r_int + 1):
            d = math.hypot(dx, dy)
            if d == 0.0 or d > r_int:
                continue
            x_src0 = max(0, -dx)
            x_src1 = min(w, w - dx)
            x_dst0 = max(0, dx)
            x_dst1 = min(w, w + dx)
            sub = solid[y_src0:y_src1, x_src0:x_src1]
            region = dist[y_dst0:y_dst1, x_dst0:x_dst1]
            mask = sub & (d < region)
            if np.any(mask):
                region[mask] = d

    # 1) 안쪽 크림화이트 종이 여백 (#FFFAEE) + 바깥 얇은 종이 절단선 (#4A3219)
    paper_rgb = np.array([255.0, 250.0, 238.0], dtype=np.float32)
    cut_rgb = np.array([74.0, 50.0, 25.0], dtype=np.float32)

    outer_alpha = np.clip((outer_r + 0.5 - dist) / 1.1, 0.0, 1.0)
    cut_mix = np.clip((dist - (border_px - 0.4)) / 1.0, 0.0, 1.0)
    bg_rgb = paper_rgb * (1.0 - cut_mix[:, :, None]) + cut_rgb * cut_mix[:, :, None]
    bg_a = outer_alpha * (1.0 - cut_mix * 0.18)

    # 2) 원본 스프라이트를 종이 테두리 위에 Porter-Duff source-over 합성
    fg_a = arr[:, :, 3] / 255.0
    fg_rgb = arr[:, :, :3]
    out_a = fg_a + bg_a * (1.0 - fg_a)
    safe_a = np.maximum(out_a, 1e-5)
    out_rgb = (fg_rgb * fg_a[:, :, None] + bg_rgb * (bg_a * (1.0 - fg_a))[:, :, None]) / safe_a[:, :, None]

    out = np.zeros((h, w, 4), dtype=np.uint8)
    out[:, :, :3] = np.clip(out_rgb, 0, 255).astype(np.uint8)
    out[:, :, 3] = np.clip(out_a * 255.0, 0, 255).astype(np.uint8)
    return Image.fromarray(out, mode="RGBA")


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
    save_png(out, dst_path)
    return {
        "file": str(dst_path.relative_to(OUT_ROOT)).replace("\\", "/"),
        "size": [512, 512],
        "mode": "tile_clean_512",
        "source": src_path.name,
        "watermark_patch": [x0, y0, patch_w, patch_h],
    }


def _clean_corner_watermark(arr: np.ndarray, pw_ratio: float = 0.09, ph_ratio: float = 0.12) -> np.ndarray:
    """우하단 모서리의 생성 반짝이 표식을 인접 패치 복사 + 경계 페더링으로 제거."""
    h, w, _ = arr.shape
    patch_w = max(20, int(round(w * pw_ratio)))
    patch_h = max(20, int(round(h * ph_ratio)))
    y0 = h - patch_h
    x0 = w - patch_w
    if y0 - patch_h < 0 or x0 - patch_w < 0:
        return arr
    src_up = arr[y0 - patch_h : y0, x0 : w, :3].astype(np.float32)
    src_left = arr[y0 : h, x0 - patch_w : x0, :3].astype(np.float32)
    blended = src_up * 0.55 + src_left * 0.45
    feather = max(6, min(24, patch_w // 4, patch_h // 4))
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
    arr[y0:h, x0:w, :3] = np.clip(blended * mask_f + dst_region * (1.0 - mask_f), 0, 255).astype(np.uint8)
    return arr


def _unblend_sparkle(arr: np.ndarray, cx: float = 0.9165, cy: float = 0.8517, r: float = 0.0358, alpha: float = 0.5) -> np.ndarray:
    """균일한 반투명 흰색으로 얹힌 네 꼭짓점 표식을 역합성해 원래 그림을 되살린다 (좌표는 폭·높이 비율)."""
    h, w = arr.shape[:2]
    yy, xx = np.mgrid[0:h, 0:w]
    rr = r * w
    d = (np.abs(xx - cx * w) / rr) ** 0.75 + (np.abs(yy - cy * h) / rr) ** 0.75
    a = (np.clip((1.0 - d) * rr / 2.5 + 0.5, 0, 1) * alpha)[:, :, None]
    rgb = arr[:, :, :3].astype(np.float32)
    fixed = ((rgb - 255.0 * a) / (1 - a)).clip(0, 255)
    # 표식 경계에 남는 가는 선만 주변 중간값으로 정리
    med = np.array(Image.fromarray(fixed.astype(np.uint8)).filter(ImageFilter.MedianFilter(9)), dtype=np.float32)
    edge = (np.clip(1 - np.abs(1.0 - d) * rr / 5, 0, 1) * 1.6).clip(0, 1)[:, :, None]
    arr[:, :, :3] = (fixed * (1 - edge) + med * edge).astype(np.uint8)
    return arr


def clean_room_tile(cell_img: Image.Image, dst_path: Path, clean_corner: bool = False, out_w: int = 640, out_h: int = 360) -> dict:
    arr = np.array(cell_img.convert("RGBA"), dtype=np.uint8)
    arr[:, :, 3] = 255
    if dst_path.stem == "room_forge":
        arr = _unblend_sparkle(arr)
    elif clean_corner:
        arr = _clean_corner_watermark(arr, pw_ratio=0.10, ph_ratio=0.13)
    out = Image.fromarray(arr, mode="RGBA").resize((out_w, out_h), Image.Resampling.LANCZOS)
    dst_path.parent.mkdir(parents=True, exist_ok=True)
    save_png(out, dst_path)
    return {
        "file": str(dst_path.relative_to(OUT_ROOT)).replace("\\", "/"),
        "size": [out_w, out_h],
        "mode": "room_tile_clean",
    }


def clean_bg_16_9(src_path: Path, dst_path: Path, out_w: int = 1920, out_h: int = 1080) -> dict:
    """
    16:9 순수 배경 2종:
    - 불투명 RGBA(alpha=255) 유지
    - 우하단 모서리의 작은 생성 반짝이 표식을 인접 텍스처 패치 복사 + 경계 페더링으로 제거
    - 1920x1080 Lanczos 리사이즈
    """
    img = Image.open(src_path).convert("RGBA")
    arr = np.array(img, dtype=np.uint8)
    arr[:, :, 3] = 255
    h, w, _ = arr.shape

    patch_w = max(32, int(round(w * 0.08)))
    patch_h = max(32, int(round(h * 0.11)))
    y0 = h - patch_h
    x0 = w - patch_w

    src_up = arr[y0 - patch_h : y0, x0 : w, :3].astype(np.float32)
    src_left = arr[y0 : h, x0 - patch_w : x0, :3].astype(np.float32)
    blended = src_up * 0.55 + src_left * 0.45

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
    arr[y0:h, x0:w, :3] = np.clip(blended * mask_f + dst_region * (1.0 - mask_f), 0, 255).astype(np.uint8)

    out = Image.fromarray(arr, mode="RGBA").resize((out_w, out_h), Image.Resampling.LANCZOS)
    dst_path.parent.mkdir(parents=True, exist_ok=True)
    save_png(out, dst_path)
    return {
        "file": str(dst_path.relative_to(OUT_ROOT)).replace("\\", "/"),
        "size": [out_w, out_h],
        "mode": "bg_clean_16_9",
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
    if mode in ("flood_white", "flood_white_holes", "global_white_holes"):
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


def cell_box(spec: SheetSpec, sw: int, sh: int, idx: int) -> Tuple[int, int, int, int]:
    """시트 셀의 크롭 박스 (안전 마진 포함). row_bounds가 있으면 실측 행 경계를 사용."""
    r, c = idx // spec.cols, idx % spec.cols
    cell_w, cell_h = sw / spec.cols, sh / spec.rows
    y0, y1 = r * cell_h, (r + 1) * cell_h
    if spec.row_bounds:
        y0, y1 = spec.row_bounds[r] * sh, spec.row_bounds[r + 1] * sh
    mx, my = cell_w * spec.margin_ratio, cell_h * spec.margin_ratio
    return (
        int(round(c * cell_w + mx)),
        int(round(y0 + my)),
        int(round((c + 1) * cell_w - mx)),
        int(round(y1 - my)),
    )


def process_sheet(spec: SheetSpec) -> Tuple[int, int, List[Tuple[str, dict]]]:
    """시트 한 장을 셀별로 크롭·투명화해 저장하고 manifest 항목을 돌려준다."""
    sheet_img = Image.open(RAW_DIR / spec.source_file).convert("RGBA")
    sw, sh = sheet_img.size
    out_dir = OUT_ROOT / spec.out_subdir
    out_dir.mkdir(parents=True, exist_ok=True)
    entries: List[Tuple[str, dict]] = []
    for idx, name in enumerate(spec.names):
        cell = sheet_img.crop(cell_box(spec, sw, sh, idx))
        if spec.flip_x:
            cell = cell.transpose(Image.Transpose.FLIP_LEFT_RIGHT)
        cell_mode = (spec.cell_modes or {}).get(name, spec.mode)
        fitted = trim_and_fit(
            apply_mode(cell, cell_mode),
            spec.size,
            spec.padding_ratio,
            align_bottom=spec.align_bottom,
        )
        if spec.paper_border > 0:
            fitted = add_paper_diecut_border(fitted, border_px=spec.paper_border)
        dst_path = out_dir / f"{name}.png"
        save_png(fitted, dst_path)
        stats = analyze_output(dst_path, cell_mode)
        entries.append((name, {
            "file": str(dst_path.relative_to(OUT_ROOT)).replace("\\", "/"),
            "size": [spec.size, spec.size],
            "mode": cell_mode,
            "source": spec.source_file,
            "cell": [idx // spec.cols, idx % spec.cols],
            "opaqueRatio": stats["opaqueRatio"],
            "whiteFringeRatio": stats["whiteFringeRatio"],
            "empty": stats["empty"],
        }))
    return sw, sh, entries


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
        "version": "4.1.0",
        "totalExpected": 343,
        "assets": {},
        "categories": {},
        "reservedPhase4": {
            "avatar/hairs_extra": "헤어/수염 확장 16종 시트 (추후 추가 시 자동 크롭)",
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

    print("\n[B-1b] 16:9 순수 배경 2종 가공 (bg_clean_16_9)")
    manifest["categories"]["backgrounds"] = []
    for src_name, dst_name in BG_16_9_MAPPING:
        src_path = RAW_DIR / src_name
        dst_path = OUT_ROOT / "backgrounds" / dst_name
        if not src_path.exists():
            print(f"  [MISS] {src_name}")
            return 1
        info = clean_bg_16_9(src_path, dst_path)
        key = dst_name[:-4]
        manifest["assets"][f"backgrounds/{key}"] = info
        manifest["categories"]["backgrounds"].append(info["file"])
        produced_files.add(info["file"])
        print(f"  [OK] {src_name} -> public/assets/{info['file']}")

    print("\n[B-1c] 3차 길드 방 모듈 12종 가공 (2x2 room_tile_clean 640x360)")
    manifest["categories"]["guild_rooms"] = []
    for src_name, room_names, clean_last in GUILD_ROOM_SHEETS:
        src_path = RAW_DIR / src_name
        used_fallback = False
        if not src_path.exists() and src_name == "기본 4시설 모듈 시트.png":
            src_path = RAW_DIR / "길드 내부 4시설 횡단면 순수 배경.png"
            used_fallback = True
        if not src_path.exists():
            print(f"  [MISS] {src_name}")
            return 1
        sheet_img = Image.open(src_path).convert("RGBA")
        sw, sh = sheet_img.size
        cw, ch = sw / 2.0, sh / 2.0
        for idx, rname in enumerate(room_names):
            r, c = idx // 2, idx % 2
            box = (int(round(c * cw)), int(round(r * ch)), int(round((c + 1) * cw)), int(round((r + 1) * ch)))
            cell = sheet_img.crop(box)
            dst_path = OUT_ROOT / "guild_rooms" / f"{rname}.png"
            info = clean_room_tile(cell, dst_path, clean_corner=(clean_last and idx == 3))
            info["source"] = src_path.name
            info["fallbackFromInteriorBg"] = used_fallback
            manifest["assets"][f"guild_rooms/{rname}"] = info
            manifest["categories"]["guild_rooms"].append(info["file"])
            produced_files.add(info["file"])
        note = " (폴백: 길드 내부 4시설 횡단면 순수 배경.png 분할)" if used_fallback else ""
        print(f"  [OK] {src_path.name} -> 4개 방 모듈{note}")

    print("\n[B-1d] 3차 길드 업그레이드/인터랙션 프롭 8종 가공 (4x2 256x256)")
    manifest["categories"]["guild_props"] = []
    gp_src_name, gp_items = GUILD_PROP_SHEET
    gp_src_path = RAW_DIR / gp_src_name
    if not gp_src_path.exists():
        print(f"  [MISS] {gp_src_name}")
        return 1
    gp_sheet = Image.open(gp_src_path).convert("RGBA")
    gsw, gsh = gp_sheet.size
    gcw, gch = gsw / 4.0, gsh / 2.0
    gp_out_dir = OUT_ROOT / "guild_props"
    gp_out_dir.mkdir(parents=True, exist_ok=True)
    for idx, (pname, pmode) in enumerate(gp_items):
        r, c = idx // 4, idx % 4
        mx, my = gcw * 0.015, gch * 0.015
        box = (
            int(round(c * gcw + mx)),
            int(round(r * gch + my)),
            int(round((c + 1) * gcw - mx)),
            int(round((r + 1) * gch - my)),
        )
        cell = gp_sheet.crop(box)
        if pname == "ui_room_plaque":
            carr = np.array(cell, dtype=np.uint8)
            carr = _clean_corner_watermark(carr, pw_ratio=0.14, ph_ratio=0.18)
            cell = Image.fromarray(carr, mode="RGBA")
        processed = apply_mode(cell, pmode)
        fitted = trim_and_fit(processed, 256, 0.07)
        dst_path = gp_out_dir / f"{pname}.png"
        save_png(fitted, dst_path)
        rel = str(dst_path.relative_to(OUT_ROOT)).replace("\\", "/")
        stats = analyze_output(dst_path, pmode)
        if stats["empty"]:
            empty_issues.append(rel)
        manifest["assets"][f"guild_props/{pname}"] = {
            "file": rel,
            "size": [256, 256],
            "mode": pmode,
            "source": gp_src_name,
            "cell": [r, c],
            "opaqueRatio": stats["opaqueRatio"],
            "whiteFringeRatio": stats["whiteFringeRatio"],
        }
        manifest["categories"]["guild_props"].append(rel)
        produced_files.add(rel)
    print(f"  [OK] {gp_src_name} -> 8개 길드 프롭")

    # 보강 UI 아이콘(사제/기수) & 전용 고무도장 4종 (3x2 = 6개)
    extra_ui_src = "보강 UI 아이콘 및 승패 도장 6종.png"
    extra_ui_path = RAW_DIR / extra_ui_src
    if not extra_ui_path.exists():
        print(f"  [MISS] {extra_ui_src}")
        return 1
    eu_sheet = Image.open(extra_ui_path).convert("RGBA")
    euw, euh = eu_sheet.size
    eucw, euch = euw / 3.0, euh / 2.0
    extra_ui_cells = [
        ("ui/icons", "class_cleric", 128, "flood_white", 0.06),
        ("ui/icons", "class_bannerman", 128, "flood_white", 0.06),
        ("ui/stamps", "stamp_victory", 256, "global_white_holes", 0.06),
        ("ui/stamps", "stamp_defeat", 256, "global_white_holes", 0.06),
        ("ui/stamps", "stamp_invasion", 256, "global_white_holes", 0.06),
        ("ui/stamps", "stamp_veteran", 256, "global_white_holes", 0.06),
    ]
    for idx, (subdir, ename, esize, emode, epad) in enumerate(extra_ui_cells):
        r, c = idx // 3, idx % 3
        mx, my = eucw * 0.015, euch * 0.015
        box = (
            int(round(c * eucw + mx)),
            int(round(r * euch + my)),
            int(round((c + 1) * eucw - mx)),
            int(round((r + 1) * euch - my)),
        )
        cell = eu_sheet.crop(box)
        processed = apply_mode(cell, emode)
        fitted = trim_and_fit(processed, esize, epad)
        dst_path = OUT_ROOT / subdir / f"{ename}.png"
        dst_path.parent.mkdir(parents=True, exist_ok=True)
        save_png(fitted, dst_path)
        rel = str(dst_path.relative_to(OUT_ROOT)).replace("\\", "/")
        stats = analyze_output(dst_path, emode)
        if stats["empty"]:
            empty_issues.append(rel)
        manifest["assets"][f"{subdir}/{ename}"] = {
            "file": rel,
            "size": [esize, esize],
            "mode": emode,
            "source": extra_ui_src,
            "cell": [r, c],
            "opaqueRatio": stats["opaqueRatio"],
            "whiteFringeRatio": stats["whiteFringeRatio"],
        }
        cat_list = manifest["categories"].setdefault(subdir, [])
        if rel not in cat_list:
            cat_list.append(rel)
        produced_files.add(rel)
    print(f"  [OK] {extra_ui_src} -> 6개 보강 UI 아이콘·고무도장")

    print("\n[B-2] 스프라이트 / VFX / UI / 아바타 시트 20종 크롭 및 투명화")
    for spec in SHEET_SPECS:
        if not (RAW_DIR / spec.source_file).exists():
            print(f"  [MISS] {spec.source_file}")
            return 1

    # 시트끼리는 서로 독립이므로 병렬 처리하고, 결과는 시트 순서대로 합친다
    with ProcessPoolExecutor(max_workers=4) as pool:
        for spec, (sw, sh, entries) in zip(SHEET_SPECS, pool.map(process_sheet, SHEET_SPECS)):
            print(f"  -> {spec.source_file} ({sw}x{sh}, {spec.cols}x{spec.rows}, {spec.size}px)")
            category = manifest["categories"].setdefault(spec.out_subdir, [])
            for name, entry in entries:
                rel = entry["file"]
                if entry.pop("empty"):
                    empty_issues.append(rel)
                if entry["whiteFringeRatio"] > 0.25:
                    fringe_warnings.append(f"{rel} ({entry['whiteFringeRatio']*100:.1f}%)")
                manifest["assets"][f"{spec.out_subdir}/{name}"] = entry
                if rel not in category:
                    category.append(rel)
                produced_files.add(rel)

    # 두상 중복 이목구비 제거 / 피부 레이어 분리 / NPC 팔 합성
    from avatar_postprocess import postprocess_all
    postprocess_all()

    # 파이썬 초안(또는 같은 이름으로 교체된 시트)을 기존 파츠 위에 덮어쓴다
    import draft_sheets
    draft_sheets.main()

    manifest["totalProduced"] = len(produced_files)
    manifest_path = OUT_ROOT / "manifest.json"
    with manifest_path.open("w", encoding="utf-8") as f:
        json.dump(manifest, f, ensure_ascii=False, indent=2)

    print("\n" + "=" * 72)
    print("검증 리포트")
    print("=" * 72)
    print(f"총 출력 고유 PNG 개수: {len(produced_files)} / 예상 381")
    for cat, items in sorted(manifest["categories"].items()):
        print(f"  - {cat:22s}: {len(items):2d}개")
    print(f"빈 이미지 의심(불투명 < 0.5%): {len(empty_issues)}건")
    for item in empty_issues:
        print(f"    ! {item}")
    print(f"잔여 흰 테두리 경고(외곽 순백 > 25%): {len(fringe_warnings)}건")
    for item in fringe_warnings:
        print(f"    ? {item}")
    print(f"manifest.json 저장 완료: {manifest_path}")

    if len(produced_files) != 381 or empty_issues:
        return 2
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
