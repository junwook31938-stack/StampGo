import { RACES } from '../data/races';
import type { ClassId, RaceId } from '../types/game';

interface CharacterAvatarProps {
  raceId: RaceId;
  classId: ClassId;
  name: string;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  shape?: 'square' | 'circle';
  grayscale?: boolean;
}

const SIZE_MAP = {
  xs: 'h-9 w-9',
  sm: 'h-11 w-11',
  md: 'h-16 w-16',
  lg: 'h-24 w-24',
  xl: 'h-36 w-36',
};

const BG_BY_CLASS: Record<ClassId, string> = {
  warrior: '#4a6b8c',
  rogue: '#4b5563',
  archer: '#3f6e49',
  mage: '#5c3c72',
  barbarian: '#7f3c2d',
};

/**
 * 시안 3~8 화풍에 맞춘 굵은 검은 잉크 외곽선 + 단색 셀 셰이딩 카툰 초상화 SVG.
 * 추후 public/assets/portraits/*.png 로 교체 시 이 컴포넌트 내부만 <img>로 바꾸면 전체 UI에 즉시 반영된다.
 */
export function CharacterAvatar({
  raceId,
  classId,
  name,
  size = 'md',
  shape = 'square',
  grayscale = false,
}: CharacterAvatarProps) {
  const race = RACES[raceId];
  const bg = grayscale ? '#e4e4e7' : BG_BY_CLASS[classId];
  const skin = grayscale ? '#f4f4f5' : race.bodyHex;
  const armor = grayscale ? '#71717a' : race.accentHex;

  return (
    <div
      className={`relative shrink-0 overflow-hidden border-[2.5px] border-[#160d07] shadow-inner ${SIZE_MAP[size]} ${
        shape === 'circle' ? 'rounded-full' : 'rounded-lg'
      }`}
      style={{ backgroundColor: bg }}
      title={name}
    >
      <svg viewBox="0 0 64 64" className="h-full w-full">
        {/* 배경 은은한 광채 */}
        <circle cx="32" cy="28" r="24" fill="#ffffff" fillOpacity="0.14" />

        {/* 어깨/갑옷 */}
        <path
          d="M10 64 C12 46 20 42 32 42 C44 42 52 46 54 64 Z"
          fill={armor}
          stroke="#160d07"
          strokeWidth="3"
        />

        {/* 종족 특징: 엘프 귀 / 수인 귀 / 티플링 뿔 / 오크 송곳니 */}
        {raceId === 'elf' && (
          <>
            <polygon points="15,28 6,22 16,34" fill={skin} stroke="#160d07" strokeWidth="2.5" />
            <polygon points="49,28 58,22 48,34" fill={skin} stroke="#160d07" strokeWidth="2.5" />
          </>
        )}
        {raceId === 'beastkin' && (
          <>
            <polygon points="17,19 13,6 26,14" fill="#8b5e34" stroke="#160d07" strokeWidth="2.5" />
            <polygon points="47,19 51,6 38,14" fill="#8b5e34" stroke="#160d07" strokeWidth="2.5" />
          </>
        )}
        {raceId === 'tiefling' && (
          <>
            <path d="M21 16 C16 8 10 8 12 4 C18 6 24 10 26 15 Z" fill="#3b1d2e" stroke="#160d07" strokeWidth="2.5" />
            <path d="M43 16 C48 8 54 8 52 4 C46 6 40 10 38 15 Z" fill="#3b1d2e" stroke="#160d07" strokeWidth="2.5" />
          </>
        )}

        {/* 얼굴 */}
        <circle cx="32" cy="29" r="15" fill={skin} stroke="#160d07" strokeWidth="3" />

        {/* 클래스 헤드기어 (전사 투구 / 궁수 두건 / 드워프 수염 / 마법사 서클릿) */}
        {classId === 'warrior' && (
          <path
            d="M16 25 C17 11 47 11 48 25 L45 26 C40 21 24 21 19 26 Z"
            fill="#94a3b8"
            stroke="#160d07"
            strokeWidth="2.8"
          />
        )}
        {(classId === 'archer' || classId === 'rogue') && (
          <path
            d="M15 28 C16 11 48 11 49 28 C44 19 20 19 15 28 Z"
            fill={classId === 'archer' ? '#2e6f40' : '#27272a'}
            stroke="#160d07"
            strokeWidth="2.8"
          />
        )}
        {raceId === 'dwarf' && (
          <path
            d="M18 33 C20 47 44 47 46 33 C40 37 24 37 18 33 Z"
            fill="#b45309"
            stroke="#160d07"
            strokeWidth="2.5"
          />
        )}
        {raceId === 'orc' && (
          <>
            <polygon points="24,38 26,33 28,38" fill="#fef3c7" stroke="#160d07" strokeWidth="1.5" />
            <polygon points="36,38 38,33 40,38" fill="#fef3c7" stroke="#160d07" strokeWidth="1.5" />
          </>
        )}

        {/* 눈 & 눈썹 */}
        <circle cx="26" cy="29" r="2.2" fill="#160d07" />
        <circle cx="38" cy="29" r="2.2" fill="#160d07" />
        <path d="M22 25 L29 26" stroke="#160d07" strokeWidth="2.2" strokeLinecap="round" />
        <path d="M42 25 L35 26" stroke="#160d07" strokeWidth="2.2" strokeLinecap="round" />

        {/* 입 */}
        <path d="M28 36 Q32 38 36 36" fill="none" stroke="#160d07" strokeWidth="2" strokeLinecap="round" />
      </svg>
    </div>
  );
}
