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
import { TopNavShell } from './components/TopNavShell';
import { useGameStore } from './store/useGameStore';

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
      {activeTab === 'map' && <GuildMapView />}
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
