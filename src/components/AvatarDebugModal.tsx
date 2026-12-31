import { useState } from 'react';
import { Copy, RotateCcw, SlidersHorizontal, X } from 'lucide-react';
import {
  DEFAULT_AVATAR_ANCHORS,
  type AvatarSlotKey,
  type SlotAnchorConfig,
} from '../data/avatarAnchors';
import {
  ALL_COMICS2_IDS,
  ALL_DEFAULT_FACE_IDS,
  ALL_HEAD_IDS,
  AVATAR_DEBUG_SAMPLES,
} from '../utils/avatarBuilder';
import { SdAvatar } from './SdAvatar';

interface AvatarDebugModalProps {
  open: boolean;
  onClose: () => void;
}

const EDITABLE_SLOTS: AvatarSlotKey[] = [
  'back',
  'body',
  'outfit',
  'head',
  'raceHead',
  'hair',
  'face',
  'traitProp',
  'hat',
  'comicFx',
];

/**
 * 개발용 SD 아바타 오프셋 튜닝 디버그 모달 (2차 확장):
 * - headId / defaultFaceId / comics_2 선택 드롭다운 포함
 * - 조합 샘플 6종 실시간 검수 + JSON 복사
 */
export function AvatarDebugModal({ open, onClose }: AvatarDebugModalProps) {
  const [selectedSlot, setSelectedSlot] = useState<AvatarSlotKey>('head');
  const [overrides, setOverrides] = useState<Partial<Record<AvatarSlotKey, Partial<SlotAnchorConfig>>>>({});
  const [headOverride, setHeadOverride] = useState<string>('');
  const [faceOverride, setFaceOverride] = useState<string>('');
  const [comicFxOverride, setComicFxOverride] = useState<string>('');
  const [copied, setCopied] = useState(false);

  if (!open) return null;

  const base = DEFAULT_AVATAR_ANCHORS[selectedSlot];
  const cur = {
    dx: overrides[selectedSlot]?.dx ?? base.dx,
    dy: overrides[selectedSlot]?.dy ?? base.dy,
    scale: overrides[selectedSlot]?.scale ?? base.scale,
  };

  const updateField = (field: 'dx' | 'dy' | 'scale', value: number) => {
    setOverrides((prev) => ({
      ...prev,
      [selectedSlot]: {
        ...prev[selectedSlot],
        [field]: value,
      },
    }));
  };

  const handleCopyJson = async () => {
    const merged: Record<string, { dx: number; dy: number; scale: number }> = {};
    for (const slot of EDITABLE_SLOTS) {
      const b = DEFAULT_AVATAR_ANCHORS[slot];
      merged[slot] = {
        dx: overrides[slot]?.dx ?? b.dx,
        dy: overrides[slot]?.dy ?? b.dy,
        scale: Number((overrides[slot]?.scale ?? b.scale).toFixed(2)),
      };
    }
    await navigator.clipboard.writeText(
      JSON.stringify(
        {
          anchors: merged,
          previewOverrides: {
            headId: headOverride || 'auto',
            defaultFaceId: faceOverride || 'auto',
            comicFxId: comicFxOverride || 'auto',
          },
        },
        null,
        2
      )
    );
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4">
      <div className="wood-frame flex max-h-[90dvh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl">
        <div className="flex items-center justify-between border-b-2 border-[#160d07] bg-[#2a1d14] px-5 py-3">
          <div className="flex items-center gap-2 text-amber-200">
            <SlidersHorizontal className="h-5 w-5 text-amber-400" />
            <h2 className="text-sm font-black">SD 아바타 오프셋 튜닝 디버그 (256×256 · 2차 확장)</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-9 w-9 items-center justify-center rounded-lg border-2 border-[#160d07] bg-[#140e0b] text-stone-300 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="parchment-board grid flex-1 grid-cols-1 gap-4 overflow-y-auto p-4 lg:grid-cols-12">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:col-span-8">
            {AVATAR_DEBUG_SAMPLES.map((sample) => (
              <div
                key={sample.label}
                className="parchment-card flex flex-col items-center gap-2 rounded-xl p-3"
              >
                <SdAvatar
                  {...sample.input}
                  name={sample.input.name ?? sample.label}
                  size={128}
                  shape="square"
                  anchorOverrides={overrides}
                  headOverride={headOverride || undefined}
                  faceOverride={faceOverride || undefined}
                  comicFxOverride={comicFxOverride || undefined}
                />
                <div className="text-center text-[11px] font-black text-[#2a1c11]">
                  {sample.label}
                </div>
              </div>
            ))}
          </div>

          <div className="flex flex-col gap-3 rounded-xl border-2 border-[#8a6d45] bg-[#efe0bf] p-3.5 lg:col-span-4">
            {/* 2차 파츠 즉시 검수 드롭다운 */}
            <div className="space-y-1.5 border-b border-[#b99966] pb-2.5 text-[11px] font-black text-[#2a1c11]">
              <label className="block">
                <span className="mb-0.5 block">headId 강제 테스트</span>
                <select
                  value={headOverride}
                  onChange={(e) => setHeadOverride(e.target.value)}
                  className="w-full rounded-lg border-2 border-[#160d07] bg-[#24170f] px-2 py-1 text-[11px] text-amber-100"
                >
                  <option value="">(자동 매핑)</option>
                  {ALL_HEAD_IDS.map((id) => (
                    <option key={id} value={id}>{id}</option>
                  ))}
                </select>
              </label>

              <label className="block">
                <span className="mb-0.5 block">defaultFaceId 강제 테스트</span>
                <select
                  value={faceOverride}
                  onChange={(e) => setFaceOverride(e.target.value)}
                  className="w-full rounded-lg border-2 border-[#160d07] bg-[#24170f] px-2 py-1 text-[11px] text-amber-100"
                >
                  <option value="">(자동 매핑)</option>
                  {ALL_DEFAULT_FACE_IDS.map((id) => (
                    <option key={id} value={id}>{id}</option>
                  ))}
                </select>
              </label>

              <label className="block">
                <span className="mb-0.5 block">comics_2 강제 테스트</span>
                <select
                  value={comicFxOverride}
                  onChange={(e) => setComicFxOverride(e.target.value)}
                  className="w-full rounded-lg border-2 border-[#160d07] bg-[#24170f] px-2 py-1 text-[11px] text-amber-100"
                >
                  <option value="">(자동 매핑)</option>
                  {ALL_COMICS2_IDS.map((id) => (
                    <option key={id} value={id}>{id}</option>
                  ))}
                </select>
              </label>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {EDITABLE_SLOTS.map((slot) => (
                <button
                  key={slot}
                  type="button"
                  onClick={() => setSelectedSlot(slot)}
                  className={`rounded-lg border-2 px-2 py-1 text-[10px] font-black ${
                    selectedSlot === slot
                      ? 'border-[#160d07] bg-amber-400 text-[#160d07]'
                      : 'border-[#8a6d45] bg-[#f8edd7] text-[#4e341e]'
                  }`}
                >
                  {slot}
                </button>
              ))}
            </div>

            <div className="space-y-2.5 text-xs font-black text-[#2a1c11]">
              <label className="block">
                <div className="mb-0.5 flex justify-between">
                  <span>dx</span>
                  <span className="font-mono">{cur.dx}px</span>
                </div>
                <input
                  type="range"
                  min={-120}
                  max={120}
                  value={cur.dx}
                  onChange={(e) => updateField('dx', Number(e.target.value))}
                  className="w-full"
                />
              </label>

              <label className="block">
                <div className="mb-0.5 flex justify-between">
                  <span>dy</span>
                  <span className="font-mono">{cur.dy}px</span>
                </div>
                <input
                  type="range"
                  min={-240}
                  max={60}
                  value={cur.dy}
                  onChange={(e) => updateField('dy', Number(e.target.value))}
                  className="w-full"
                />
              </label>

              <label className="block">
                <div className="mb-0.5 flex justify-between">
                  <span>scale</span>
                  <span className="font-mono">{cur.scale.toFixed(2)}</span>
                </div>
                <input
                  type="range"
                  min={0.2}
                  max={1.6}
                  step={0.02}
                  value={cur.scale}
                  onChange={(e) => updateField('scale', Number(e.target.value))}
                  className="w-full"
                />
              </label>
            </div>

            <div className="mt-auto flex gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  setOverrides({});
                  setHeadOverride('');
                  setFaceOverride('');
                  setComicFxOverride('');
                }}
                className="steel-btn flex min-h-[40px] flex-1 items-center justify-center gap-1 rounded-xl text-xs font-black"
              >
                <RotateCcw className="h-3.5 w-3.5" /> 초기화
              </button>
              <button
                type="button"
                onClick={handleCopyJson}
                className="brass-btn flex min-h-[40px] flex-1 items-center justify-center gap-1 rounded-xl text-xs font-black"
              >
                <Copy className="h-3.5 w-3.5" /> {copied ? '복사됨!' : 'JSON 복사'}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
