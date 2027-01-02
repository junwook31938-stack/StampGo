import { BattleView } from './components/BattleView';
import { FacilityBoard } from './components/FacilityBoard';
import { GrandAssaultView } from './components/GrandAssaultView';
import { GuildMapView } from './components/GuildMapView';
import { GuildReportModal } from './components/GuildReportModal';
import { HeirloomForgeModal } from './components/HeirloomForgeModal';
import { MainMenuView } from './components/MainMenuView';
import { MercenaryChronicle } from './components/MercenaryChronicle';
import { PartyBuilder } from './components/PartyBuilder';
import { ScoutMarketModal } from './components/ScoutMarketModal';
import { ShopModal } from './components/ShopModal';
import { StageResultView } from './components/StageResultView';
import { StatusDashboardView } from './components/StatusDashboardView';
import { TopNavShell } from './components/TopNavShell';
import { useGameStore } from './store/useGameStore';

/** 기존 대륙 지도 화면 보류 플래그 (삭제 금지, 추후 재도입 시 true로 전환) */
const ENABLE_WORLD_MAP = false;

export default function App() {
  const showMainMenu = useGameStore((state) => state.showMainMenu);
  const activeTab = useGameStore((state) => state.activeTab);
  const stageStatus = useGameStore((state) => state.stageStatus);
  const fighting = useGameStore((state) => state.expeditions.find((e) => e.phase === 'arrived'));
  const raidSetupOpen = useGameStore((state) => state.raidSetupOpen);
  const awaitingRaidNext = useGameStore((state) => Boolean(state.activeRaid?.awaitingNext));

  if (showMainMenu) {
    return <MainMenuView />;
  }

  // 도장을 찍으면 바로 전투로 넘어가고, 전투를 마칠 때까지 머문다 (새로 고쳐도 같은 전투로 돌아온다)
  if (fighting) {
    return <BattleView key={fighting.id} expedition={fighting} />;
  }

  if (stageStatus !== 'playing') {
    return <StageResultView />;
  }

  // 총력 출격 편성 또는 전선 간 중간 브리핑
  if (raidSetupOpen || awaitingRaidNext) {
    return <GrandAssaultView />;
  }

  return (
    <TopNavShell>
      {activeTab === 'map' && (ENABLE_WORLD_MAP ? <GuildMapView /> : <StatusDashboardView />)}
      {activeTab === 'contracts' && <PartyBuilder />}
      {activeTab === 'guild' && <FacilityBoard />}
      {activeTab === 'roster' && <MercenaryChronicle />}

      <GuildReportModal />
      <ScoutMarketModal />
      <ShopModal />
      <HeirloomForgeModal />
    </TopNavShell>
  );
}
