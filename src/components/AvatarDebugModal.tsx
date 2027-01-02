import { useEffect, useState } from 'react';
import {
  Check,
  Copy,
  Minus,
  Paintbrush,
  Plus,
  RotateCcw,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import {
  DEFAULT_SLOT_ADJUST,
  headAllowsHair,
  isUnitHead,
  type AvatarSlotKey,
} from '../data/avatarAnchors';
import { useAvatarStudioStore } from '../store/useAvatarStudioStore';
import { useGameStore } from '../store/useGameStore';
import type { MercAppearance } from '../types/game';
import { getAvatarPartUrl } from '../utils/assetUrls';
import { AVATAR_PART_CATALOG, buildMercAppearance } from '../utils/avatarBuilder';
import { SdAvatar } from './SdAvatar';

interface AvatarDebugModalProps {
  open: boolean;
  onClose: () => void;
}

const SLOT_LABELS: { key: AvatarSlotKey; label: string }[] = [
  { key: 'head', label: '두상' },
  { key: 'face', label: '표정' },
  { key: 'hat', label: '모자·투구' },
  { key: 'hair', label: '헤어·수염' },
  { key: 'outfit', label: '복장' },
  { key: 'arms', label: '팔·장갑' },
  { key: 'boots', label: '신발·다리' },
  { key: 'traitProp', label: '얼굴 소품' },
  { key: 'comicFx', label: '만화 FX' },
  { key: 'back', label: '꼬리·날개' },
];

type PartCategoryKey =
  | 'headId'
  | 'faceId'
  | 'hatId'
  | 'hairId'
  | 'outfitId'
  | 'armsId'
  | 'bootsId'
  | 'traitPropId'
  | 'comicFxId';

const PART_CATEGORIES: {
  key: PartCategoryKey;
  label: string;
  items: readonly string[];
  allowNone?: boolean;
}[] = [
  { key: 'headId', label: '두상', items: AVATAR_PART_CATALOG.heads },
  { key: 'faceId', label: '표정', items: AVATAR_PART_CATALOG.faces },
  { key: 'hatId', label: '모자·투구', items: AVATAR_PART_CATALOG.hats, allowNone: true },
  { key: 'hairId', label: '헤어·수염', items: AVATAR_PART_CATALOG.hairs, allowNone: true },
  { key: 'outfitId', label: '복장', items: AVATAR_PART_CATALOG.outfits },
  { key: 'armsId', label: '팔·장갑', items: AVATAR_PART_CATALOG.arms, allowNone: true },
  { key: 'bootsId', label: '신발·다리', items: AVATAR_PART_CATALOG.boots, allowNone: true },
  { key: 'traitPropId', label: '얼굴 소품', items: AVATAR_PART_CATALOG.props, allowNone: true },
  { key: 'comicFxId', label: '만화 FX', items: AVATAR_PART_CATALOG.comics, allowNone: true },
];

/**
 * 사용자 친화적 '외형·위치 스튜디오':
 * - [외형 꾸미기] 길드 용병을 직접 선택해 두상/표정/모자/복장/팔/신발/소품/FX를 클릭 한 번으로 즉시 교체
 * - [위치·크기 조정] 슬롯별 좌우/상하/크기를 슬라이더 및 ±2px 버튼으로 미세 보정 후 게임 전체 실시간 반영 & 자동 저장
 */
export function AvatarDebugModal({ open, onClose }: AvatarDebugModalProps) {
  const roster = useGameStore((s) => s.roster);
  const {
    globalAnchors,
    mercOverrides,
    setGlobalSlotAnchor,
    resetGlobalAnchors,
    setMercPart,
    resetMercOverride,
  } = useAvatarStudioStore();

  const [mode, setMode] = useState<'parts' | 'layout'>('parts');
  const [selectedMercId, setSelectedMercId] = useState<string>(roster[0]?.id ?? 'm1');
  const [selectedCat, setSelectedCat] = useState<PartCategoryKey>('hatId');
  const [selectedSlot, setSelectedSlot] = useState<AvatarSlotKey>('hat');
  const [copiedText, setCopiedText] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const activeMerc = roster.find((m) => m.id === selectedMercId) ?? roster[0];
  const currentRecipe: MercAppearance | null = activeMerc
    ? buildMercAppearance({
        id: activeMerc.id,
        name: activeMerc.name,
        raceId: activeMerc.raceId,
        classId: activeMerc.classId,
        personality: activeMerc.personality,
        fatigue: activeMerc.fatigue,
        injury: activeMerc.injury,
        facility: activeMerc.facility,
      })
    : null;

  const baseAnchor = DEFAULT_SLOT_ADJUST;
  const curAnchor = {
    dx: globalAnchors[selectedSlot]?.dx ?? baseAnchor.dx,
    dy: globalAnchors[selectedSlot]?.dy ?? baseAnchor.dy,
    scale: globalAnchors[selectedSlot]?.scale ?? baseAnchor.scale,
  };

  const activeCategory = PART_CATEGORIES.find((c) => c.key === selectedCat) ?? PART_CATEGORIES[0];

  // 그림이 맞지 않는 조합은 고를 수 없게 한다
  const blockedReason =
    (activeCategory.key === 'hatId' || activeCategory.key === 'hairId') && isUnitHead(currentRecipe?.headId)
      ? '이 용병은 머리카락과 모자까지 한 장으로 그린 완성형 머리를 쓰고 있습니다. 따로 바꾸려면 [두상]에서 일반 두상을 고르세요.'
      : activeCategory.key === 'hairId' && !headAllowsHair(currentRecipe?.headId)
      ? '수인 두상은 귀와 털이 머리카락과 겹쳐서 따로 붙이지 않습니다.'
      : null;

  const handleCopyJson = async () => {
    const payload = JSON.stringify(
      { globalAnchors, mercOverrides },
      null,
      2
    );
    try {
      await navigator.clipboard.writeText(payload);
      setCopiedText('설정이 클립보드에 복사되었습니다!');
    } catch {
      setCopiedText('자동 저장 완료 (로컬 환경에서 복사 권한이 제한됨)');
    }
    window.setTimeout(() => setCopiedText(null), 2200);
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="wood-frame flex max-h-[90dvh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl"
      >
        {/* 헤더 */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b-2 border-[#160d07] bg-[#2a1d14] px-5 py-3">
          <div className="flex items-center gap-2 text-amber-200">
            <Paintbrush className="h-5 w-5 text-amber-400" />
            <div>
              <h2 className="text-sm font-black">캐릭터 외형 · 위치 스튜디오</h2>
              <p className="text-[10px] text-stone-300">
                여기서 변경하면 ROSTER · CONTRACTS · GUILD · 전투 화면에 즉시 반영되며 자동 저장됩니다.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="flex rounded-xl border-2 border-[#160d07] bg-[#1a110b] p-0.5 text-xs font-black">
              <button
                type="button"
                onClick={() => setMode('parts')}
                className={`flex items-center gap-1 rounded-lg px-3 py-1.5 transition ${
                  mode === 'parts' ? 'bg-amber-400 text-[#160d07]' : 'text-stone-300 hover:text-white'
                }`}
              >
                <Paintbrush className="h-3.5 w-3.5" /> 외형 꾸미기
              </button>
              <button
                type="button"
                onClick={() => setMode('layout')}
                className={`flex items-center gap-1 rounded-lg px-3 py-1.5 transition ${
                  mode === 'layout' ? 'bg-amber-400 text-[#160d07]' : 'text-stone-300 hover:text-white'
                }`}
              >
                <SlidersHorizontal className="h-3.5 w-3.5" /> 위치·크기 조정
              </button>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="flex h-9 w-9 items-center justify-center rounded-lg border-2 border-[#160d07] bg-[#140e0b] text-stone-300 hover:text-white"
              aria-label="닫기"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* 본문 */}
        <div className="parchment-board grid flex-1 grid-cols-1 gap-4 overflow-y-auto p-4 lg:grid-cols-12">
          {/* 좌측 4컬럼: 실시간 큰 미리보기 + 용병 선택 */}
          <div className="flex flex-col gap-3 lg:col-span-4">
            {activeMerc && (
              <div className="parchment-card flex flex-col items-center gap-2 rounded-2xl p-4">
                {/* 만화 효과는 게임에서 상호작용할 때만 나오므로 여기서만 미리 보여 준다 */}
                {currentRecipe?.comicFxId && (
                  <img
                    src={getAvatarPartUrl(currentRecipe.comicFxId)}
                    alt="만화 효과 미리보기"
                    title="상호작용할 때만 머리 위에 나타납니다"
                    className="-mb-3 h-14 w-14 object-contain"
                  />
                )}
                <SdAvatar
                  id={activeMerc.id}
                  raceId={activeMerc.raceId}
                  classId={activeMerc.classId}
                  name={activeMerc.name}
                  personality={activeMerc.personality}
                  fatigue={activeMerc.fatigue}
                  injury={activeMerc.injury}
                  facility={activeMerc.facility}
                  size={184}
                  shape="square"
                />
                <div className="text-center">
                  <div className="text-base font-black text-[#23150b]">{activeMerc.name}</div>
                  <div className="text-[11px] font-bold text-stone-600">
                    “{activeMerc.epithet}”
                  </div>
                </div>
                {mercOverrides[activeMerc.id] && (
                  <button
                    type="button"
                    onClick={() => resetMercOverride(activeMerc.id)}
                    className="mt-1 flex items-center gap-1 rounded-lg border border-rose-700 bg-rose-100 px-2.5 py-1 text-[10px] font-black text-rose-900 hover:bg-rose-200"
                  >
                    <RotateCcw className="h-3 w-3" /> 이 캐릭터 기본 외형으로 복원
                  </button>
                )}
              </div>
            )}

            {/* 길드 용병 선택 스트립 */}
            <div className="rounded-xl border-2 border-[#bfa170] bg-[#f7ecd5] p-2.5">
              <div className="mb-1.5 text-[11px] font-black text-[#5c3e1e]">
                편집할 용병 선택 ({roster.length}명)
              </div>
              <div className="grid grid-cols-4 gap-1.5">
                {roster.map((m) => {
                  const active = m.id === activeMerc?.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setSelectedMercId(m.id)}
                      className={`flex flex-col items-center rounded-xl border-2 p-1 transition ${
                        active
                          ? 'border-amber-500 bg-amber-100 ring-2 ring-amber-400'
                          : 'border-[#bfa170] bg-[#efe0bf] hover:brightness-105'
                      }`}
                    >
                      <SdAvatar
                        id={m.id}
                        raceId={m.raceId}
                        classId={m.classId}
                        name={m.name}
                        personality={m.personality}
                        fatigue={m.fatigue}
                        injury={m.injury}
                        facility={m.facility}
                        size={40}
                        shape="circle"
                      />
                      <span className="mt-0.5 w-full truncate text-center text-[10px] font-black text-[#23150b]">
                        {m.name}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* 우측 8컬럼: 파츠 썸네일 그리드 또는 위치·크기 슬라이더 */}
          <div className="flex flex-col gap-3 rounded-2xl border-2 border-[#bfa170] bg-[#efe0bf] p-4 lg:col-span-8">
            {mode === 'parts' && activeMerc && currentRecipe ? (
              <>
                <div className="flex flex-wrap gap-1.5">
                  {PART_CATEGORIES.map((cat) => (
                    <button
                      key={cat.key}
                      type="button"
                      onClick={() => setSelectedCat(cat.key)}
                      className={`rounded-lg border-2 px-2.5 py-1 text-xs font-black transition ${
                        selectedCat === cat.key
                          ? 'border-[#160d07] bg-amber-400 text-[#160d07]'
                          : 'border-[#a98a5b] bg-[#f8edd7] text-[#4e341e] hover:brightness-105'
                      }`}
                    >
                      {cat.label}
                    </button>
                  ))}
                </div>

                {blockedReason ? (
                  <p className="rounded-xl border-2 border-[#a98a5b] bg-[#f8edd7] p-4 text-sm font-bold text-[#4e341e]">
                    {blockedReason}
                  </p>
                ) : (
                <div className="grid max-h-[380px] grid-cols-4 gap-2 overflow-y-auto pr-1 sm:grid-cols-6">
                  {activeCategory.allowNone && (
                    <button
                      type="button"
                      onClick={() => setMercPart(activeMerc.id, activeCategory.key, undefined)}
                      className={`flex h-20 flex-col items-center justify-center rounded-xl border-2 text-xs font-black transition ${
                        !currentRecipe[activeCategory.key]
                          ? 'border-emerald-600 bg-emerald-100 text-emerald-900 ring-2 ring-emerald-400'
                          : 'border-[#a98a5b] bg-[#f8edd7] text-stone-600 hover:bg-white'
                      }`}
                    >
                      <X className="h-5 w-5" />
                      <span className="mt-1 text-[10px]">착용 안 함</span>
                    </button>
                  )}

                  {activeCategory.items.map((partId) => {
                    const selected = currentRecipe[activeCategory.key] === partId;
                    return (
                      <button
                        key={partId}
                        type="button"
                        onClick={() =>
                          setMercPart(activeMerc.id, activeCategory.key, partId as never)
                        }
                        title={partId}
                        className={`relative flex h-20 flex-col items-center justify-center rounded-xl border-2 p-1.5 transition ${
                          selected
                            ? 'border-amber-600 bg-amber-100 ring-2 ring-amber-400'
                            : 'border-[#a98a5b] bg-[#f8edd7] hover:bg-white'
                        }`}
                      >
                        <img
                          src={getAvatarPartUrl(partId)}
                          alt={partId}
                          className="h-12 w-12 object-contain"
                        />
                        <span className="mt-0.5 w-full truncate text-center text-[9px] font-bold text-stone-700">
                          {partId.replace(/^(unit_|head_|face_default_|face_|hatf_|outfit_|arm_|boot_|leg_|hair_|prop_|fx2_|fx_)/, '')}
                        </span>
                        {selected && (
                          <span className="absolute right-1 top-1 flex h-4 w-4 items-center justify-center rounded-full bg-emerald-600 text-white">
                            <Check className="h-3 w-3" />
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
                )}
              </>
            ) : (
              <>
                <div className="flex flex-wrap gap-1.5">
                  {SLOT_LABELS.map((s) => (
                    <button
                      key={s.key}
                      type="button"
                      onClick={() => setSelectedSlot(s.key)}
                      className={`rounded-lg border-2 px-2.5 py-1 text-xs font-black transition ${
                        selectedSlot === s.key
                          ? 'border-[#160d07] bg-amber-400 text-[#160d07]'
                          : 'border-[#a98a5b] bg-[#f8edd7] text-[#4e341e]'
                      }`}
                    >
                      {s.label}
                    </button>
                  ))}
                </div>

                {/* 전체 로스터 한눈에 비교 프리뷰 */}
                <div className="grid grid-cols-4 gap-2">
                  {roster.slice(0, 4).map((m) => (
                    <div key={m.id} className="flex flex-col items-center rounded-xl border border-[#bfa170] bg-[#f7ecd5] p-2">
                      <SdAvatar
                        id={m.id}
                        raceId={m.raceId}
                        classId={m.classId}
                        name={m.name}
                        personality={m.personality}
                        fatigue={m.fatigue}
                        injury={m.injury}
                        facility={m.facility}
                        size={76}
                        shape="square"
                      />
                      <span className="mt-1 text-[10px] font-black text-[#23150b]">{m.name}</span>
                    </div>
                  ))}
                </div>

                {/* 직관적 한글 슬라이더 + ±2 미세 조정 버튼 */}
                <div className="space-y-3 rounded-xl border border-[#bfa170] bg-[#f7ecd5] p-3.5 text-xs font-black text-[#2a1c11]">
                  <div>
                    <div className="mb-1 flex items-center justify-between">
                      <span>좌우 보정</span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => setGlobalSlotAnchor(selectedSlot, { dx: curAnchor.dx - 2 })}
                          className="rounded border border-[#160d07] bg-white p-0.5"
                        >
                          <Minus className="h-3 w-3" />
                        </button>
                        <span className="w-12 text-center font-mono">{curAnchor.dx}px</span>
                        <button
                          type="button"
                          onClick={() => setGlobalSlotAnchor(selectedSlot, { dx: curAnchor.dx + 2 })}
                          className="rounded border border-[#160d07] bg-white p-0.5"
                        >
                          <Plus className="h-3 w-3" />
                        </button>
                      </div>
                    </div>
                    <input
                      type="range"
                      min={-60}
                      max={60}
                      value={curAnchor.dx}
                      onChange={(e) => setGlobalSlotAnchor(selectedSlot, { dx: Number(e.target.value) })}
                      className="w-full"
                    />
                  </div>

                  <div>
                    <div className="mb-1 flex items-center justify-between">
                      <span>상하 보정</span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => setGlobalSlotAnchor(selectedSlot, { dy: curAnchor.dy - 2 })}
                          className="rounded border border-[#160d07] bg-white p-0.5"
                        >
                          <Minus className="h-3 w-3" />
                        </button>
                        <span className="w-12 text-center font-mono">{curAnchor.dy}px</span>
                        <button
                          type="button"
                          onClick={() => setGlobalSlotAnchor(selectedSlot, { dy: curAnchor.dy + 2 })}
                          className="rounded border border-[#160d07] bg-white p-0.5"
                        >
                          <Plus className="h-3 w-3" />
                        </button>
                      </div>
                    </div>
                    <input
                      type="range"
                      min={-60}
                      max={60}
                      value={curAnchor.dy}
                      onChange={(e) => setGlobalSlotAnchor(selectedSlot, { dy: Number(e.target.value) })}
                      className="w-full"
                    />
                  </div>

                  <div>
                    <div className="mb-1 flex items-center justify-between">
                      <span>크기 배율</span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() =>
                            setGlobalSlotAnchor(selectedSlot, {
                              scale: Math.max(0.5, Number((curAnchor.scale - 0.02).toFixed(2))),
                            })
                          }
                          className="rounded border border-[#160d07] bg-white p-0.5"
                        >
                          <Minus className="h-3 w-3" />
                        </button>
                        <span className="w-12 text-center font-mono">{curAnchor.scale.toFixed(2)}</span>
                        <button
                          type="button"
                          onClick={() =>
                            setGlobalSlotAnchor(selectedSlot, {
                              scale: Math.min(1.5, Number((curAnchor.scale + 0.02).toFixed(2))),
                            })
                          }
                          className="rounded border border-[#160d07] bg-white p-0.5"
                        >
                          <Plus className="h-3 w-3" />
                        </button>
                      </div>
                    </div>
                    <input
                      type="range"
                      min={0.5}
                      max={1.5}
                      step={0.02}
                      value={curAnchor.scale}
                      onChange={(e) =>
                        setGlobalSlotAnchor(selectedSlot, { scale: Number(e.target.value) })
                      }
                      className="w-full"
                    />
                  </div>
                </div>

                <div className="mt-auto flex flex-wrap items-center justify-between gap-2 pt-1">
                  <span className="text-[11px] font-bold text-emerald-800">
                    {copiedText ?? '✓ 모든 변경 사항은 즉시 게임 전체에 반영·저장됩니다'}
                  </span>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={resetGlobalAnchors}
                      className="steel-btn flex min-h-[38px] items-center gap-1 rounded-xl px-3 text-xs font-black"
                    >
                      <RotateCcw className="h-3.5 w-3.5" /> 위치 초기화
                    </button>
                    <button
                      type="button"
                      onClick={handleCopyJson}
                      className="brass-btn flex min-h-[38px] items-center gap-1 rounded-xl px-3 text-xs font-black"
                    >
                      <Copy className="h-3.5 w-3.5" /> JSON 복사
                    </button>
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
