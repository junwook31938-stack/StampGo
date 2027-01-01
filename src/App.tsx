import { useState } from 'react';
import { ArrivalModal } from './components/ArrivalModal';
import { AssembleView } from './components/AssembleView';
import { BattleView } from './components/BattleView';
import { FacilityBoard } from './components/FacilityBoard';
import { GuildMapView } from './components/GuildMapView';
import { HeirloomForgeModal } from './components/HeirloomForgeModal';
import { MercenaryChronicle } from './components/MercenaryChronicle';
import { PartyBuilder } from './components/PartyBuilder';
import { ScoutMarketModal } from './components/ScoutMarketModal';
import { StatusDashboardView } from './components/StatusDashboardView';
import { TopNavShell } from './components/TopNavShell';
import { useGameStore } from './store/useGameStore';

/** 기존 대륙 지도 화면 보류 플래그 (삭제 금지, 추후 재도입 시 true로 전환) */
const ENABLE_WORLD_MAP = false;

export default function App() {
  const activeTab = useGameStore((state) => state.activeTab);
  const turn = useGameStore((state) => state.turn);
  const maxTurns = useGameStore((state) => state.maxTurns);
  const watchingExpeditionId = useGameStore((state) => state.watchingExpeditionId);
  const [finalePreview, setFinalePreview] = useState(false);

  if (watchingExpeditionId) {
    return <BattleView />;
  }

  if (finalePreview || turn >= maxTurns) {
    return <AssembleView onBack={() => setFinalePreview(false)} />;
  }

  return (
    <TopNavShell onOpenFinalePreview={() => setFinalePreview(true)}>
      {activeTab === 'map' && (ENABLE_WORLD_MAP ? <GuildMapView /> : <StatusDashboardView />)}
      {activeTab === 'contracts' && <PartyBuilder />}
      {activeTab === 'guild' && <FacilityBoard />}
      {activeTab === 'roster' && <MercenaryChronicle />}

      {/* 대형 모달 3종 */}
      <ArrivalModal />
      <ScoutMarketModal />
      <HeirloomForgeModal />
    </TopNavShell>
  );
}
