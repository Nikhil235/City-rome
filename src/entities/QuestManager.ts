import { BlockId } from '../world/blocks';
import type { Hotbar } from '../ui/Hotbar';

export interface QuestDef {
  id: string;
  title: string;
  giverName: string;
  description: string;
  goal: number;
  rewardEmeralds: number;
  rewardBlock: BlockId;
  rewardBlockCount: number;
  rewardLabel: string;
}

export interface QuestState {
  def: QuestDef;
  status: 'available' | 'active' | 'ready_to_claim' | 'completed';
  progress: number;
}

export const QUEST_DEFS: QuestDef[] = [
  {
    id: 'quest_bell',
    title: 'Bell Warden',
    giverName: 'Lina',
    description: 'Ring the bronze plaza bell once to test the village alarm.',
    goal: 1,
    rewardEmeralds: 3,
    rewardBlock: BlockId.LANTERN_BLOCK,
    rewardBlockCount: 4,
    rewardLabel: '3 Emeralds + 4 Lantern Blocks',
  },
  {
    id: 'quest_mason',
    title: 'Village Mason',
    giverName: 'Alden',
    description: 'Place 5 building blocks anywhere to reinforce or decorate the village.',
    goal: 5,
    rewardEmeralds: 3,
    rewardBlock: BlockId.STONE_BRICK,
    rewardBlockCount: 12,
    rewardLabel: '3 Emeralds + 12 Stone Bricks',
  },
  {
    id: 'quest_herbalist',
    title: 'Herbalist Harvest',
    giverName: 'Mira',
    description: 'Gather 4 blocks of moss, grass, or timber from around the forest.',
    goal: 4,
    rewardEmeralds: 2,
    rewardBlock: BlockId.MOSSY_COBBLE,
    rewardBlockCount: 10,
    rewardLabel: '2 Emeralds + 10 Mossy Cobble',
  },
  {
    id: 'quest_waterfall',
    title: 'Waterfall Scout',
    giverName: 'Toma',
    description: 'Hike north along the winding stream to the cliff waterfall pool.',
    goal: 1,
    rewardEmeralds: 3,
    rewardBlock: BlockId.WINDOW_GLASS,
    rewardBlockCount: 8,
    rewardLabel: '3 Emeralds + 8 Window Frames',
  },
  {
    id: 'quest_watch',
    title: 'Night Watch',
    giverName: 'Bram',
    description: 'Repel 1 forest creature (left-click) on the outer woods or night perimeter.',
    goal: 1,
    rewardEmeralds: 5,
    rewardBlock: BlockId.DARK_OAK_LOG,
    rewardBlockCount: 12,
    rewardLabel: '5 Emeralds + 12 Dark Oak Logs',
  },
];

type GuideStepId = 'wood' | 'talk' | 'city';

interface GuideStep {
  id: GuideStepId;
  label: string;
  done: boolean;
}

export class QuestManager {
  private readonly quests = new Map<string, QuestState>();
  private readonly trackerEl = document.createElement('div');
  private activeQuestId: string | null = null;
  private readonly hotbar: Hotbar;
  private readonly onQuestCompleteSfx?: () => void;
  private readonly onGuideEvent?: (event: 'step' | 'complete', text: string) => void;
  private guide: GuideStep[] = [
    { id: 'wood', label: 'Punch a tree for logs', done: false },
    { id: 'talk', label: 'Talk to a villager (E)', done: false },
    { id: 'city', label: 'Walk south through the gatehouse', done: false },
  ];
  private guideDismissed = false;

  constructor(
    container: HTMLElement,
    hotbar: Hotbar,
    onQuestCompleteSfx?: () => void,
    onGuideEvent?: (event: 'step' | 'complete', text: string) => void,
  ) {
    this.hotbar = hotbar;
    this.onQuestCompleteSfx = onQuestCompleteSfx;
    this.onGuideEvent = onGuideEvent;

    for (const def of QUEST_DEFS) {
      this.quests.set(def.id, {
        def,
        status: 'available',
        progress: 0,
      });
    }

    this.trackerEl.className = 'hud-quest-tracker';
    this.trackerEl.style.display = 'none';
    container.appendChild(this.trackerEl);
    this.refreshTracker();
  }

  public getQuest(id: string): QuestState | null {
    return this.quests.get(id) ?? null;
  }

  public getActiveSummary(): string {
    if (!this.activeQuestId) return 'none';
    const q = this.quests.get(this.activeQuestId);
    if (!q) return 'none';
    return `${q.def.title} (${q.progress}/${q.def.goal}, ${q.status})`;
  }

  public acceptQuest(id: string): boolean {
    const q = this.quests.get(id);
    if (!q) return false;
    if (q.status === 'completed') {
      // Allow replaying completed quests!
      q.progress = 0;
    }
    if (q.status === 'available' || q.status === 'completed') {
      q.status = 'active';
      q.progress = 0;
    }
    this.activeQuestId = id;
    this.refreshTracker();
    return true;
  }

  public claimQuest(id: string): boolean {
    const q = this.quests.get(id);
    if (!q || q.status !== 'ready_to_claim') return false;
    q.status = 'completed';
    this.hotbar.addEmeralds(q.def.rewardEmeralds);
    this.hotbar.addBlock(q.def.rewardBlock, q.def.rewardBlockCount);
    this.onQuestCompleteSfx?.();

    if (this.activeQuestId === id) {
      const another = Array.from(this.quests.values()).find(
        (item) => item.status === 'active' || item.status === 'ready_to_claim',
      );
      this.activeQuestId = another ? another.def.id : null;
    }
    this.refreshTracker();
    return true;
  }

  private advance(id: string, delta = 1): void {
    const q = this.quests.get(id);
    if (!q || q.status !== 'active') return;
    q.progress = Math.min(q.def.goal, q.progress + delta);
    if (q.progress >= q.def.goal) {
      q.status = 'ready_to_claim';
      this.onQuestCompleteSfx?.();
    }
    if (this.activeQuestId === id) {
      this.refreshTracker();
    }
  }

  public onBellRung(): void {
    this.advance('quest_bell', 1);
  }

  public onBlockPlaced(): void {
    this.advance('quest_mason', 1);
  }

  public onBlockBroken(): void {
    this.advance('quest_herbalist', 1);
  }

  public onMobDefeated(): void {
    this.advance('quest_watch', 1);
  }

  /** City Guide: first tree punch (drops logs). */
  public onTreePunched(): void {
    this.completeGuideStep('wood');
  }

  /** City Guide: opened a villager dialogue. */
  public onTalkedToVillager(): void {
    this.completeGuideStep('talk');
  }

  /** Reset the onboarding checklist for a brand-new world. */
  public resetGuide(): void {
    for (const step of this.guide) step.done = false;
    this.guideDismissed = false;
    this.refreshTracker();
  }

  /** Hide the onboarding checklist for returning players loading a saved world. */
  public dismissGuide(): void {
    if (this.guideDismissed) return;
    this.guideDismissed = true;
    this.refreshTracker();
  }

  private completeGuideStep(id: GuideStepId): void {
    const step = this.guide.find((s) => s.id === id);
    if (!step || step.done) return;
    step.done = true;
    const remaining = this.guide.filter((s) => !s.done).length;
    if (remaining === 0) {
      this.guideDismissed = true;
      this.onGuideEvent?.('complete', 'City Guide complete!');
    } else {
      this.onGuideEvent?.('step', `City Guide: ${step.label} ✓`);
    }
    this.refreshTracker();
  }

  public updatePlayerPosition(px: number, pz: number): void {
    const wf = this.quests.get('quest_waterfall');
    if (wf && wf.status === 'active' && pz <= -33 && Math.abs(px - 3) < 10) {
      this.advance('quest_waterfall', 1);
    }
    // Passing the Main South Gatehouse (wall sits at z = 25) counts as entering the city.
    if (!this.guideDismissed && pz > 25.5) {
      this.completeGuideStep('city');
    }
  }

  private refreshTracker(): void {
    if (!this.activeQuestId) {
      if (this.guideDismissed) {
        this.trackerEl.style.display = 'none';
        return;
      }
      const doneCount = this.guide.filter((s) => s.done).length;
      this.trackerEl.style.display = 'block';
      this.trackerEl.classList.remove('quest-ready');
      const stepsHtml = this.guide
        .map(
          (s) =>
            `<div class="guide-step${s.done ? ' done' : ''}"><span class="guide-check">${s.done ? '✓' : '○'}</span><span>${s.label}</span></div>`,
        )
        .join('');
      this.trackerEl.innerHTML =
        `<div class="quest-tag">City Guide · ${doneCount}/${this.guide.length}</div>` +
        `<div class="quest-name">First Steps in the City</div>` +
        `<div class="guide-list">${stepsHtml}</div>`;
      return;
    }
    const q = this.quests.get(this.activeQuestId);
    if (!q) {
      this.trackerEl.style.display = 'none';
      return;
    }

    this.trackerEl.style.display = 'block';
    const ready = q.status === 'ready_to_claim';
    this.trackerEl.classList.toggle('quest-ready', ready);
    this.trackerEl.innerHTML = ready
      ? `<div class="quest-tag">★ Quest Complete</div><div class="quest-name">${q.def.title}</div><div class="quest-sub">Return to ${q.def.giverName} (E)</div>`
      : `<div class="quest-tag">Active Quest</div><div class="quest-name">${q.def.title} (${q.progress}/${q.def.goal})</div><div class="quest-sub">${q.def.description}</div>`;
  }
}
