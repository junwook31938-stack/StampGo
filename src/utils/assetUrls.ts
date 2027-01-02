import type { ClassId, GuildRoomType, RaceId, ReadinessSealKind, TerrainId } from '../types/game';

const BASE = import.meta.env.BASE_URL || './';

function joinAsset(rel: string): string {
  const cleanBase = BASE.endsWith('/') ? BASE : `${BASE}/`;
  return `${cleanBase}assets/${rel}`;
}

export const AVATAR_BASE_RACE_IDS = new Set([
  'body_standard', 'body_stocky', 'body_slim', 'outfit_basic_tunic',
  'race_horn_demon', 'race_ear_elf', 'race_ear_wolf', 'race_ear_fox',
  'hair_dwarf_beard', 'hair_spiky_tint', 'hair_topknot_bone', 'hair_punk_mohawk',
  'back_demon_tail', 'back_wolf_tail', 'back_fox_tail', 'back_angel_wings',
  'back_wolf_tail_dark', 'back_demon_tail_violet',
]);

export const AVATAR_OUTFIT_HAT_IDS = new Set([
  'outfit_paladin', 'outfit_knight', 'outfit_assassin', 'outfit_barbarian',
  'outfit_wizard', 'outfit_wizard_patched', 'outfit_ranger', 'outfit_tavern_apron',
  'hat_knight_helm', 'hat_dwarf_helm', 'hat_assassin_hood', 'hat_wizard_patched',
  'hat_cooking_pot', 'hat_ranger_feather', 'hat_paper_crown', 'hat_nightcap',
]);

export function getAvatarPartUrl(partId: string): string {
  if (partId.startsWith('head_') || partId.startsWith('unit_')) return joinAsset(`avatar/heads/${partId}.png`);
  if (partId.startsWith('set_')) return joinAsset(`avatar/bodies/${partId}.png`);
  if (partId.startsWith('face_default_')) return joinAsset(`avatar/faces_default/${partId}.png`);
  if (partId.startsWith('face_')) return joinAsset(`avatar/faces/${partId}.png`);
  if (partId.startsWith('muzzle_')) return joinAsset(`avatar/muzzles/${partId}.png`);
  if (partId.startsWith('fx2_')) return joinAsset(`avatar/comics_2/${partId}.png`);
  if (partId.startsWith('prop_') || partId.startsWith('fx_')) {
    return joinAsset(`avatar/comics/${partId}.png`);
  }
  if (partId.startsWith('arm_') || partId.startsWith('leg_') || partId.startsWith('boot_')) {
    return joinAsset(`avatar/limbs/${partId}.png`);
  }
  if (partId.startsWith('hatf_')) return joinAsset(`avatar/hats_front/${partId}.png`);
  if (AVATAR_BASE_RACE_IDS.has(partId)) return joinAsset(`avatar/base_race/${partId}.png`);
  if (AVATAR_OUTFIT_HAT_IDS.has(partId.replace(/_skin$/, ''))) return joinAsset(`avatar/outfit_hat/${partId}.png`);
  return joinAsset(`avatar/base_race/${partId}.png`);
}

export function getEnemySpriteUrl(enemyId: string): string {
  return joinAsset(`sprites/enemies/${enemyId}.png`);
}

export function getAllySpriteUrl(allyId: string): string {
  return joinAsset(`sprites/allies/${allyId}.png`);
}

export function getPropSpriteUrl(propId: string): string {
  return joinAsset(`sprites/props/${propId}.png`);
}

export function getWeaponSpriteUrl(weaponKey: string): string {
  return joinAsset(`sprites/weapons/${weaponKey}.png`);
}

export function getNpcSpriteUrl(npcKey: string): string {
  return joinAsset(`sprites/npcs/${npcKey}.png`);
}

export function getVfxUrl(vfxId: string): string {
  return joinAsset(`vfx/${vfxId}.png`);
}

export function getTileUrl(terrainId: TerrainId): string {
  const fileMap: Record<TerrainId, string> = {
    forest: 'tile_forest.png',
    mountain: 'tile_mountain.png',
    swamp: 'tile_swamp.png',
    night: 'tile_night.png',
    rampart: 'tile_fortress.png',
  };
  return joinAsset(`tiles/${fileMap[terrainId]}`);
}

export function getBackgroundUrl(bgKey: 'bg_world_map' | 'bg_guild_interior'): string {
  return joinAsset(`backgrounds/${bgKey}.png`);
}

export function getSealUrl(sealKind: ReadinessSealKind): string {
  return joinAsset(`ui/seals/seal_${sealKind}.png`);
}

export function getMapMarkerUrl(markerKey: string): string {
  return joinAsset(`ui/map_markers/${markerKey}.png`);
}

export function getUiIconUrl(iconId: string): string {
  return joinAsset(`ui/icons/${iconId}.png`);
}

export function getRaceIconUrl(raceId: RaceId): string {
  return getUiIconUrl(`race_${raceId}`);
}

export function getClassIconUrl(classId: ClassId): string {
  // 사제와 기수는 아직 전용 그림이 없어 가까운 직업의 것을 쓴다
  const id = classId === 'cleric' ? 'mage' : classId === 'bannerman' ? 'warrior' : classId;
  return getUiIconUrl(`class_${id}`);
}

export function getTerrainIconUrl(terrainId: TerrainId): string {
  const id = terrainId === 'rampart' ? 'fortress' : terrainId;
  return getUiIconUrl(`terrain_${id}`);
}

export type StampId =
  | 'dispatch'
  | 'hire'
  | 'approve'
  | 'mediate'
  | 'inherit'
  | 'reject'
  | 'expired'
  | 'claimed';

export function getStampUrl(stampId: StampId): string {
  return joinAsset(`ui/stamps/stamp_${stampId}.png`);
}

export function getItemIconUrl(itemId: string): string {
  return joinAsset(`ui/items/${itemId}.png`);
}

export function getGuildRoomUrl(roomType: GuildRoomType | 'stair_core'): string {
  return joinAsset(`guild_rooms/room_${roomType}.png`);
}

export function getGuildPropUrl(propKey: string): string {
  return joinAsset(`guild_props/${propKey}.png`);
}
