import type {
  CombatTemperament,
  LoungeHabit,
  MercenaryStats,
  QuirkId,
  StatusTag,
} from '../types/game';

export interface TraitMeta {
  name: string;
  shortDesc: string;
  detail: string;
  bubble?: string;
}

export const COMBAT_TEMPERAMENTS: Record<CombatTemperament, TraitMeta> = {
  aggressive: {
    name: '호전적',
    shortDesc: '공격 +10%, 선봉 돌격',
    detail: '전투 시 가장 가까운 적군에 적극적으로 파고들며 기본 공격력이 10% 상승합니다.',
  },
  cautious: {
    name: '신중함',
    shortDesc: '방어 +12%, 회피 +6%',
    detail: '무리한 돌격을 자제하고 방어와 회피를 높여 안정적으로 전선을 유지합니다.',
  },
  berserker: {
    name: '광전사',
    shortDesc: '치명타 +10%, HP 감소 시 화력 폭증',
    detail: '체력이 50% 이하로 떨어지면 공격력과 공속이 크게 상승하지만 피격 위험도 커집니다.',
  },
  cowardly: {
    name: '겁쟁이',
    shortDesc: '위험 시 후퇴, 이속 +12%',
    detail: '체력이 30% 미만이면 잠시 후방으로 물러나 생존을 도모합니다.',
  },
  stoic_mind: {
    name: '냉철함',
    shortDesc: '스킬 쿨감 -10%, 명중·치명 안정',
    detail: '감정에 흔들리지 않고 무기 스킬과 콤보 타이밍을 정확하게 노립니다.',
  },
};

export const LOUNGE_HABITS: Record<LoungeHabit, TraitMeta> = {
  drunkard: {
    name: '애주가',
    shortDesc: '라운지 피로 회복 추가, 술자리 친교',
    detail: '주점에서 에일을 즐기며 피로를 빠르게 풀고 동료들과 쉽게 어울립니다.',
    bubble: '🍺 한 잔 더!',
  },
  train_maniac: {
    name: '수련광',
    shortDesc: '라운지에서도 소량 EXP 획득',
    detail: '휴식 시간에도 모의 대련과 근력 단련을 멈추지 않아 경험치를 얻습니다.',
    bubble: '⚔️ 대련하자!',
  },
  chatterbox: {
    name: '수다쟁이',
    shortDesc: '관계도 상승 속도 1.5배',
    detail: '길드 내 소식을 퍼뜨리며 동료들과의 친밀도 상승 속도를 크게 높입니다.',
    bubble: '💬 그 소식 들었어?',
  },
  loner: {
    name: '고독주의',
    shortDesc: '안정적 휴식, 갈등 회피',
    detail: '구석에서 홀로 장비를 손질하며 피로와 부상을 차분하게 회복합니다.',
    bubble: '💤 조용히 휴식',
  },
  gambler: {
    name: '도박꾼',
    shortDesc: '주사위 내기 (소소 골드/감정 변화)',
    detail: '라운지에서 주사위 내기를 즐겨 소소한 골드를 따거나 동료와 신경전을 벌입니다.',
    bubble: '🎲 한 판 걸자!',
  },
};

export const QUIRKS: Record<QuirkId, TraitMeta> = {
  altitude_sickness: {
    name: '고산병',
    shortDesc: '산악 지형 전투력 -14%',
    detail: '험준한 산악 지형에서 호흡이 가빠져 전투 효율이 떨어집니다.',
  },
  swamp_immune: {
    name: '늪지 면역',
    shortDesc: '늪지 이속 페널티 무시 · 전투력 +14%',
    detail: '독안개 늪지에서도 발이 빠지지 않으며 탁월한 적응력을 발휘합니다.',
  },
  nocturnal: {
    name: '야행성',
    shortDesc: '야간 지형 전투력 +16%, 치명 +6%',
    detail: '칠흑의 야간 전장에서 시야가 또렷해져 기습 효율이 크게 오릅니다.',
  },
  heirloom_refusal: {
    name: '유품 거부',
    shortDesc: '유품 장착 시 불화 · 일반 무기 +12%',
    detail: '남의 손때 묻은 유품을 꺼려하며 일반 무기를 들었을 때 본 실력이 나옵니다.',
  },
  greedy: {
    name: '탐욕',
    shortDesc: '처치 시 추가 골드 획득 보너스',
    detail: '전리품에 눈이 밝아 원정 승리 시 추가 보너스 골드를 챙겨옵니다.',
  },
  giant_slayer: {
    name: '대형 괴물 사냥꾼',
    shortDesc: '강적/보스·대규모전 화력 +15%',
    detail: '체력이 높은 정예 몬스터나 대규모 군세를 상대로 거침없는 공격을 퍼붓습니다.',
  },
};

export const STAT_META: {
  key: keyof MercenaryStats;
  code: string;
  label: string;
  group: 'combat' | 'utility';
  desc: string;
  barColor: string;
}[] = [
  { key: 'str', code: 'STR', label: '힘', group: 'combat', desc: '근접 공격력 및 넉백 위력', barColor: 'bg-rose-500' },
  { key: 'agi', code: 'AGI', label: '민첩', group: 'combat', desc: '공격 속도, 이동 속도, 회피율', barColor: 'bg-emerald-500' },
  { key: 'int', code: 'INT', label: '지능', group: 'combat', desc: '마법·무기 스킬 위력 및 쿨감', barColor: 'bg-violet-500' },
  { key: 'vit', code: 'VIT', label: '체력', group: 'combat', desc: '최대 HP, 방어력, 피로 저항', barColor: 'bg-amber-500' },
  { key: 'per', code: 'PER', label: '통찰', group: 'utility', desc: '명중, 치명타, 대공, ? 의뢰 해독', barColor: 'bg-sky-500' },
  { key: 'wil', code: 'WIL', label: '의지', group: 'utility', desc: '멘탈 저항 및 빈사 생존 확률', barColor: 'bg-indigo-500' },
  { key: 'cha', code: 'CHA', label: '사교', group: 'utility', desc: '케미 상승률 및 상담가 중재 효율', barColor: 'bg-pink-500' },
  { key: 'tec', code: 'TEC', label: '기량', group: 'utility', desc: '무기 스킬·콤보 효율 및 교관 성장 보정', barColor: 'bg-teal-500' },
];

export const STATUS_TAG_LABELS: Record<StatusTag, string> = {
  wet: '젖음',
  lightning: '번개',
  frost: '냉기/빙결',
  fire: '화염',
  heavy_knockback: '강타/넉백',
  stun: '기절/파쇄',
  vital_strike: '급소',
  poison_oil: '독/출혈',
  arrow_rain: '대공/화살비',
  meteor_zone: '장판/운석',
  holy: '신성/축복',
  curse: '저주',
};
