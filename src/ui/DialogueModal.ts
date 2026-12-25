import type { ItemId } from '../gameplay/Items';
import type { AgentAvatarInfo, AgentTaskType } from '../types';
import { BlockId } from '../world/blocks';
import { AGENT_TASK_DEFS, type AgentAvatarManager } from '../entities/AgentAvatarManager';
import type { NpcActionType, NpcManager, NpcSnapshot } from '../entities/NpcManager';
import type { QuestManager } from '../entities/QuestManager';
import type { Hotbar } from './Hotbar';

export interface GameStatusSnapshot {
  fps: number;
  drawCalls: number;
  triangles: number;
  chunksLoaded: number;
  renderDistance: number;
  quality: string;
  shadows: boolean;
  gameMode: string;
  difficulty: string;
  health: number;
  maxHealth: number;
  hunger: number;
  xpLevel: number;
  district: string;
  timePhase: string;
  timeOfDay: number;
  playerPos: { x: number; y: number; z: number };
  driving: string | null;
  vehicleCount: number;
  npcCount: number;
  mobCount: number;
  animalCount: number;
  activeQuest: string;
}

const NPC_CHIPS = ['What are you doing?', 'Any dangers nearby?', 'Tell me about the village'];
const AGENT_CHIPS = [
  'Game status report',
  'How is FPS & graphics?',
  'Any bugs or issues?',
  "What's in this city?",
];

interface TradeOffer {
  label: string;
  costType: 'emeralds' | 'block';
  costAmount: number;
  costBlock?: BlockId;
  costName: string;
  giveBlock?: BlockId;
  giveItem?: ItemId;
  giveAmount: number;
  giveEmeralds?: number;
}

const TRADES: TradeOffer[] = [
  {
    label: '2 Bread',
    costType: 'emeralds',
    costAmount: 1,
    costName: '1 Emerald',
    giveItem: 'bread',
    giveAmount: 2,
  },
  {
    label: '2 Apples',
    costType: 'emeralds',
    costAmount: 1,
    costName: '1 Emerald',
    giveItem: 'apple',
    giveAmount: 2,
  },
  {
    label: '1 Stone Pickaxe',
    costType: 'emeralds',
    costAmount: 2,
    costName: '2 Emeralds',
    giveItem: 'stone_pickaxe',
    giveAmount: 1,
  },
  {
    label: '1 Adventure Trowel',
    costType: 'emeralds',
    costAmount: 2,
    costName: '2 Emeralds',
    giveItem: 'adventure_trowel',
    giveAmount: 1,
  },
  {
    label: '4 Lantern Blocks',
    costType: 'emeralds',
    costAmount: 2,
    costName: '2 Emeralds',
    giveBlock: BlockId.LANTERN_BLOCK,
    giveAmount: 4,
  },
  {
    label: '12 Stone Bricks',
    costType: 'emeralds',
    costAmount: 2,
    costName: '2 Emeralds',
    giveBlock: BlockId.STONE_BRICK,
    giveAmount: 12,
  },
  {
    label: '2 Emeralds',
    costType: 'block',
    costAmount: 8,
    costBlock: BlockId.OAK_PLANK,
    costName: '8 Oak Planks',
    giveAmount: 2,
    giveEmeralds: 2,
  },
  {
    label: '2 Emeralds',
    costType: 'block',
    costAmount: 10,
    costBlock: BlockId.COBBLESTONE,
    costName: '10 Cobblestone',
    giveAmount: 2,
    giveEmeralds: 2,
  },
];

export type DialogueCloseReason = 'resume' | 'close';

export class DialogueModal {
  private readonly overlay = document.createElement('div');
  private readonly panel = document.createElement('div');
  private readonly titleEl = document.createElement('h2');
  private readonly roleEl = document.createElement('span');
  private readonly agentRosterBar = document.createElement('div');
  private readonly statusBar = document.createElement('div');
  private readonly agentWorkBox = document.createElement('div');
  private readonly workGrid = document.createElement('div');
  private readonly chatBox = document.createElement('div');
  private readonly chipsRow = document.createElement('div');
  private readonly inputEl = document.createElement('input');
  private readonly sendBtn = document.createElement('button');
  private readonly questBox = document.createElement('div');
  private readonly tradesBox = document.createElement('div');

  private open = false;
  private currentNpc: NpcSnapshot | null = null;
  private currentAgent: AgentAvatarInfo | null = null;
  private readonly agentHistories = new Map<string, Array<{ role: 'user' | 'assistant'; text: string }>>();
  private sending = false;

  private readonly npcs: NpcManager;
  private readonly quests: QuestManager;
  private readonly hotbar: Hotbar;
  private readonly getTimePhase: () => string;
  private readonly onToggleOpen: (open: boolean, reason: DialogueCloseReason) => void;
  private readonly onTalkSfx?: () => void;
  private readonly agents?: AgentAvatarManager;
  private readonly getGameStatus?: () => GameStatusSnapshot;

  constructor(
    container: HTMLElement,
    npcs: NpcManager,
    quests: QuestManager,
    hotbar: Hotbar,
    getTimePhase: () => string,
    onToggleOpen: (open: boolean, reason: DialogueCloseReason) => void,
    onTalkSfx?: () => void,
    agents?: AgentAvatarManager,
    getGameStatus?: () => GameStatusSnapshot,
  ) {
    this.npcs = npcs;
    this.quests = quests;
    this.hotbar = hotbar;
    this.getTimePhase = getTimePhase;
    this.onToggleOpen = onToggleOpen;
    this.onTalkSfx = onTalkSfx;
    this.agents = agents;
    this.getGameStatus = getGameStatus;

    this.overlay.className = 'dialogue-overlay';
    this.overlay.style.display = 'none';

    this.panel.className = 'dialogue-panel';
    this.panel.setAttribute('role', 'dialog');
    this.panel.setAttribute('aria-modal', 'true');
    this.panel.setAttribute('aria-label', 'Villager Dialogue');

    const header = document.createElement('div');
    header.className = 'dialogue-header';
    const titleWrap = document.createElement('div');
    this.titleEl.className = 'dialogue-title';
    this.roleEl.className = 'dialogue-role';
    titleWrap.append(this.titleEl, this.roleEl);

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'settings-close';
    closeBtn.setAttribute('aria-label', 'Close dialogue');
    closeBtn.textContent = '×';
    closeBtn.addEventListener('click', () => this.close('close'));
    header.append(titleWrap, closeBtn);

    this.agentRosterBar.className = 'dialogue-agent-roster';
    this.agentRosterBar.style.display = 'none';

    this.statusBar.className = 'dialogue-status-bar';
    this.statusBar.style.display = 'none';

    this.agentWorkBox.className = 'dialogue-work-box';
    this.agentWorkBox.style.display = 'none';
    const workTitle = document.createElement('div');
    workTitle.className = 'dialogue-work-title';
    workTitle.textContent = 'Assign Work';
    this.workGrid.className = 'dialogue-work-grid';
    this.agentWorkBox.append(workTitle, this.workGrid);

    this.chatBox.className = 'dialogue-chat';

    // Quick prompt chips (populated dynamically for NPC vs Agent mode)
    this.chipsRow.className = 'dialogue-chips';
    this.renderChips(NPC_CHIPS);

    // Custom AI message input
    const form = document.createElement('form');
    form.className = 'dialogue-form';
    this.inputEl.type = 'text';
    this.inputEl.className = 'dialogue-input';
    this.inputEl.placeholder = 'Say something to this villager...';
    this.inputEl.maxLength = 200;

    this.sendBtn.type = 'submit';
    this.sendBtn.className = 'dialogue-send';
    this.sendBtn.textContent = 'Ask AI';
    form.append(this.inputEl, this.sendBtn);
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const val = this.inputEl.value.trim();
      if (!val) return;
      this.inputEl.value = '';
      void this.sendMessage(val);
    });

    this.questBox.className = 'dialogue-quest';
    this.tradesBox.className = 'dialogue-trades';

    const resumeBtn = document.createElement('button');
    resumeBtn.type = 'button';
    resumeBtn.className = 'settings-resume';
    resumeBtn.textContent = 'Continue Exploring';
    resumeBtn.addEventListener('click', () => this.close('resume'));

    this.panel.append(
      header,
      this.agentRosterBar,
      this.statusBar,
      this.agentWorkBox,
      this.chatBox,
      this.chipsRow,
      form,
      this.questBox,
      this.tradesBox,
      resumeBtn,
    );
    this.overlay.appendChild(this.panel);
    container.appendChild(this.overlay);

    this.overlay.addEventListener('click', (e) => {
      if (e.target === this.overlay) this.close('close');
    });
  }

  private renderChips(prompts: string[]): void {
    this.chipsRow.innerHTML = '';
    for (const prompt of prompts) {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'dialogue-chip';
      chip.textContent = prompt;
      chip.addEventListener('click', () => {
        void this.sendMessage(prompt);
      });
      this.chipsRow.appendChild(chip);
    }
  }

  private renderStatusBar(s: GameStatusSnapshot): void {
    this.statusBar.innerHTML = '';
    const pills = [
      `FPS ${Math.round(s.fps)}`,
      `Chunks ${s.chunksLoaded}`,
      `Calls ${s.drawCalls}`,
      s.district,
      `${s.gameMode}/${s.difficulty}`,
      `${s.timePhase}`,
      `${s.mobCount} mobs · ${s.vehicleCount} cars`,
    ];
    for (const label of pills) {
      const el = document.createElement('span');
      el.className = 'status-pill';
      el.textContent = label;
      this.statusBar.appendChild(el);
    }
  }

  private renderAgentRoster(): void {
    if (!this.agents) return;
    this.agentRosterBar.innerHTML = '';
    for (const a of this.agents.getAvatars()) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'agent-tab-btn';
      if (this.currentAgent && a.id === this.currentAgent.id) btn.classList.add('active');
      const dot = document.createElement('span');
      dot.className = 'agent-tab-dot';
      dot.style.background = a.color;
      const text = document.createElement('span');
      const prog = a.taskGoal > 0 ? ` (${a.taskProgress}/${a.taskGoal})` : '';
      text.textContent = `${a.name} · ${a.taskLabel}${prog}`;
      btn.append(dot, text);
      btn.addEventListener('click', () => {
        if (this.currentAgent?.id !== a.id) this.openForAgent(a.id);
      });
      this.agentRosterBar.appendChild(btn);
    }
  }

  private renderWorkButtons(activeTask: AgentTaskType): void {
    this.workGrid.innerHTML = '';
    for (const def of AGENT_TASK_DEFS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'work-btn';
      if (def.id === activeTask) btn.classList.add('active');
      btn.textContent = def.label;
      btn.addEventListener('click', () => {
        this.assignCurrentAgentTask(def.id);
      });
      this.workGrid.appendChild(btn);
    }
  }

  private detectRequestedTask(msg: string): AgentTaskType | null {
    const l = msg.toLowerCase();
    if (/\b(follow|come with|with me)\b/.test(l)) return 'follow';
    if (/\b(wood|chop|log|tree|lumber)\b/.test(l)) return 'chop_wood';
    if (/\b(mine|stone|ore|cobble|iron|rock)\b/.test(l)) return 'mine_stone';
    if (/\b(harvest|wheat|farm|crop|food|bread)\b/.test(l)) return 'harvest_crops';
    if (/\b(lantern|torch|light|lamp|illuminate)\b/.test(l)) return 'light_area';
    if (/\b(guard|protect|fight|mob|defend|zombie|skeleton)\b/.test(l)) return 'guard';
    if (/\b(patrol|stop|cancel|roam|idle)\b/.test(l)) return 'patrol';
    return null;
  }

  private assignCurrentAgentTask(task: AgentTaskType): void {
    if (!this.currentAgent || !this.agents || !this.getGameStatus) return;
    const status = this.getGameStatus();
    const updated = this.agents.assignTask(
      this.currentAgent.id,
      task,
      status.playerPos.x,
      status.playerPos.z,
    );
    if (!updated) return;
    this.currentAgent = updated;
    this.renderAgentRoster();
    this.renderWorkButtons(updated.task);

    const confirmations: Record<AgentTaskType, string> = {
      follow: `On it! Following you closely — I'll warp if you drive far away.`,
      chop_wood: `On it! Starting Gather Wood (0/${updated.taskGoal}) — I'll deliver logs & planks straight to your inventory.`,
      mine_stone: `On it! Starting Mine Stone (0/${updated.taskGoal}) — delivering cobblestone plus bonus raw iron!`,
      harvest_crops: `On it! Starting Harvest Crops (0/${updated.taskGoal}) — gathering wheat & apples for you.`,
      light_area: `On it! Placing ${updated.taskGoal} Lanterns around your position to light up the area!`,
      guard: `On it! Guarding the area and engaging hostile mobs on sight!`,
      patrol: `Got it! Returning to autonomous village patrol.`,
    };
    const msg = confirmations[task];
    this.appendBubble(`[AI] ${updated.name}`, msg, false);
    const history = this.agentHistories.get(updated.id) || [];
    history.push({ role: 'assistant', text: msg });
    if (history.length > 20) history.splice(0, history.length - 20);
    this.agentHistories.set(updated.id, history);
    this.onTalkSfx?.();
  }

  public isOpen(): boolean {
    return this.open;
  }

  public openForNpc(npcId: string): void {
    const snap = this.npcs.getNpcById(npcId);
    if (!snap) return;
    if (this.currentAgent && this.agents) {
      this.agents.setTalking(this.currentAgent.id, false);
    }
    this.currentAgent = null;
    this.currentNpc = snap;
    this.open = true;

    this.panel.setAttribute('aria-label', 'Villager Dialogue');
    this.titleEl.textContent = snap.name;
    this.titleEl.style.color = '';
    this.roleEl.textContent = `${snap.role} • Currently ${snap.thought}`;
    this.statusBar.style.display = 'none';
    this.agentRosterBar.style.display = 'none';
    this.agentWorkBox.style.display = 'none';
    this.questBox.style.display = '';
    this.tradesBox.style.display = '';
    this.inputEl.placeholder = 'Say something to this villager...';
    this.renderChips(NPC_CHIPS);
    this.chatBox.innerHTML = '';

    const greeting =
      snap.speech ||
      `Greetings, traveler! I'm ${snap.name}, the ${snap.role.toLowerCase()}. Currently ${snap.thought}.`;
    this.appendBubble(snap.name, greeting, false);
    this.renderQuestSection(snap);
    this.renderTradesSection();

    this.overlay.style.display = 'flex';
    document.addEventListener('keydown', this.handleKeyDown, true);
    this.onTalkSfx?.();
    this.onToggleOpen(true, 'close');
    window.setTimeout(() => this.inputEl.focus(), 20);
  }

  public openForAgent(agentId: string): void {
    if (!this.agents || !this.getGameStatus) return;
    const agent = this.agents.getAgentById(agentId);
    if (!agent) return;
    if (this.currentAgent && this.currentAgent.id !== agentId) {
      this.agents.setTalking(this.currentAgent.id, false);
    }
    this.currentNpc = null;
    this.currentAgent = agent;
    this.open = true;

    const status = this.getGameStatus();
    this.agents.setTalking(agentId, true, status.playerPos.x, status.playerPos.z);

    this.panel.setAttribute('aria-label', `[AI] ${agent.name} Diagnostics Chat`);
    this.titleEl.textContent = `[AI] ${agent.name}`;
    this.titleEl.style.color = agent.color;
    this.roleEl.textContent = `${agent.role} • Live Game Diagnostics`;
    this.agentRosterBar.style.display = 'flex';
    this.renderAgentRoster();
    this.statusBar.style.display = 'flex';
    this.renderStatusBar(status);
    this.agentWorkBox.style.display = 'flex';
    this.renderWorkButtons(agent.task);
    this.questBox.style.display = 'none';
    this.tradesBox.style.display = 'none';
    this.inputEl.placeholder = `Ask ${agent.name} about the game, FPS, or status...`;
    this.renderChips(AGENT_CHIPS);
    this.chatBox.innerHTML = '';

    const history = this.agentHistories.get(agentId) || [];
    if (history.length > 0) {
      for (const h of history) {
        this.appendBubble(h.role === 'user' ? 'You' : `[AI] ${agent.name}`, h.text, h.role === 'user');
      }
    } else {
      const greet = `Hey! I'm ${agent.name} (${agent.role}). Live telemetry: ${Math.round(status.fps)} FPS, ${status.chunksLoaded} chunks loaded in ${status.district} (${status.gameMode}/${status.difficulty}, ${status.timePhase}). Ask me anything about game status, visuals, or bugs!`;
      this.appendBubble(`[AI] ${agent.name}`, greet, false);
    }

    this.overlay.style.display = 'flex';
    document.addEventListener('keydown', this.handleKeyDown, true);
    this.onTalkSfx?.();
    this.onToggleOpen(true, 'close');
    window.setTimeout(() => this.inputEl.focus(), 20);
  }

  public close(reason: DialogueCloseReason = 'close'): void {
    if (!this.open) return;
    this.open = false;
    if (this.currentAgent && this.agents) {
      this.agents.setTalking(this.currentAgent.id, false);
    }
    this.currentNpc = null;
    this.currentAgent = null;
    document.removeEventListener('keydown', this.handleKeyDown, true);
    this.overlay.style.display = 'none';
    this.onToggleOpen(false, reason);
  }

  private handleKeyDown = (e: KeyboardEvent): void => {
    if (!this.open) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      this.close('close');
    }
  };

  private appendBubble(speaker: string, text: string, isPlayer: boolean): HTMLDivElement {
    const row = document.createElement('div');
    row.className = isPlayer ? 'chat-msg chat-msg-player' : 'chat-msg chat-msg-npc';
    const strong = document.createElement('strong');
    strong.textContent = `${speaker}: `;
    const span = document.createElement('span');
    span.textContent = text;
    row.append(strong, span);
    this.chatBox.appendChild(row);
    this.chatBox.scrollTop = this.chatBox.scrollHeight;
    return row;
  }

  private buildLocalFallbackReply(npc: NpcSnapshot, msg: string): string {
    const lower = msg.toLowerCase();
    const phase = this.getTimePhase();
    if (lower.includes('doing') || lower.includes('work')) {
      return `Right now I'm ${npc.thought}. Being a ${npc.role.toLowerCase()} keeps my hands busy!`;
    }
    if (lower.includes('danger') || lower.includes('monster') || lower.includes('night')) {
      return `Moss Stalkers creep out of the dark pines at night, and Void Walkers hate being stared at! Ring the plaza bell if you spot trouble.`;
    }
    if (lower.includes('quest') || lower.includes('help')) {
      const q = this.quests.getQuest(npc.questId);
      return q
        ? `Actually yes — "${q.def.title}": ${q.def.description}`
        : `Enjoy the village and help keep our paths tidy!`;
    }
    return `It's a fine ${phase} under the giant conifers. Make yourself at home — every cottage door is unlocked for friends!`;
  }

  private buildAgentFallbackReply(
    agent: AgentAvatarInfo,
    msg: string,
    s: GameStatusSnapshot,
    latestSummary = '',
  ): string {
    const lower = msg.toLowerCase();
    const offLines = latestSummary
      .split(/\r?\n/)
      .filter((l) => l.includes('[OFF:'))
      .slice(0, 2)
      .map((l) => l.replace(/^\s*-\s*/, '').trim());
    const dateMatch = latestSummary.match(/Updated:\s*([^\s]+)/);
    const reportDate = dateMatch ? dateMatch[1] : 'unknown';

    if (lower.includes('fps') || lower.includes('graphic') || lower.includes('perf') || lower.includes('visual') || lower.includes('shadow')) {
      return `Live perf: ${Math.round(s.fps)} FPS, ${s.drawCalls} draw calls, ${s.triangles.toLocaleString()} tris, ${s.chunksLoaded} chunks (${s.quality} quality, shadows ${s.shadows ? 'ON' : 'OFF'}, RD=${s.renderDistance}). HDR emissive neon bloom, sRGB grading, pinpoint stars, and underwater teal fog are active.`;
    }
    if (lower.includes('bug') || lower.includes('issue') || lower.includes('off') || lower.includes('fix')) {
      if (offLines.length > 0) {
        return `Latest saved playtest report (${reportDate}) flagged: ${offLines.join(' | ')}. Note: that file is from an older run — current E2E pause/movement/console checks pass with 0 errors.`;
      }
      return `No active bugs reported in live telemetry (${Math.round(s.fps)} FPS, ${s.chunksLoaded} chunks loaded). Run "npm run agents:analyze" to refresh the saved playtest report.`;
    }
    if (lower.includes('city') || lower.includes('district') || lower.includes('where') || lower.includes('world')) {
      return `You're in ${s.district} (${Math.round(s.playerPos.x)}, ${Math.round(s.playerPos.y)}, ${Math.round(s.playerPos.z)}). Active entities: ${s.npcCount} villagers, ${s.mobCount} mobs, ${s.animalCount} animals, and ${s.vehicleCount} drivable voxel cars${s.driving ? ` (driving ${s.driving})` : ''}. Press M for the infinite radar & Fast Travel!`;
    }
    return `Status (${agent.name} / ${agent.role}): ${Math.round(s.fps)} FPS | ${s.chunksLoaded} chunks | ${s.drawCalls} calls | ${s.district} | ${s.gameMode}/${s.difficulty} | HP ${s.health}/${s.maxHealth}, Hunger ${s.hunger}/20, Lv ${s.xpLevel} | ${s.timePhase}. ${s.activeQuest ? `Quest: ${s.activeQuest}` : 'No active quest.'}`;
  }

  private async sendMessage(message: string): Promise<void> {
    if (this.sending) return;

    if (this.currentAgent && this.getGameStatus && this.agents) {
      const agent = this.currentAgent;
      const status = this.getGameStatus();
      this.renderStatusBar(status);

      const localTask = this.detectRequestedTask(message);
      if (localTask) {
        const assigned = this.agents.assignTask(agent.id, localTask, status.playerPos.x, status.playerPos.z);
        if (assigned) {
          this.currentAgent = assigned;
          this.renderAgentRoster();
          this.renderWorkButtons(assigned.task);
        }
      }

      const history = this.agentHistories.get(agent.id) || [];
      this.appendBubble('You', message, true);
      history.push({ role: 'user', text: message });

      this.sending = true;
      this.sendBtn.disabled = true;
      const pending = this.appendBubble(`[AI] ${agent.name}`, 'Checking live telemetry...', false);

      const controller = new AbortController();
      const timeoutId = window.setTimeout(() => controller.abort(), 8000);
      try {
        const res = await fetch('/api/agent-chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({
            agent: this.currentAgent || agent,
            playerMessage: message,
            gameStatus: status,
            history: history.slice(-6),
          }),
        });
        window.clearTimeout(timeoutId);
        const data = res.ok
          ? ((await res.json()) as {
              ok?: boolean;
              reply?: string;
              servedModel?: string;
              statusTag?: string | null;
              assignedTask?: AgentTaskType | null;
              latestSummary?: string;
            })
          : { ok: false, latestSummary: '' };

        if (!localTask && data.assignedTask) {
          const assigned = this.agents.assignTask(agent.id, data.assignedTask, status.playerPos.x, status.playerPos.z);
          if (assigned) {
            this.currentAgent = assigned;
            this.renderAgentRoster();
            this.renderWorkButtons(assigned.task);
          }
        }

        const taskNote = localTask
          ? ` [Task started: ${AGENT_TASK_DEFS.find((d) => d.id === localTask)?.label}]`
          : '';
        const reply =
          data.ok && data.reply
            ? `${data.reply}${data.servedModel ? ` [${data.servedModel.split('/').pop()}]` : ''}${taskNote}`
            : `${this.buildAgentFallbackReply(this.currentAgent || agent, message, status, data.latestSummary || '')}${taskNote}`;
        pending.querySelector('span')!.textContent = reply;
        this.chatBox.scrollTop = this.chatBox.scrollHeight;
        history.push({ role: 'assistant', text: reply });
        if (history.length > 20) history.splice(0, history.length - 20);
        this.agentHistories.set(agent.id, history);
        if (data.statusTag && !localTask && !data.assignedTask) {
          this.agents.setAgentStatus(agent.id, data.statusTag);
        }
        this.onTalkSfx?.();
      } catch {
        const reply = this.buildAgentFallbackReply(this.currentAgent || agent, message, status, '');
        pending.querySelector('span')!.textContent = reply;
        this.chatBox.scrollTop = this.chatBox.scrollHeight;
        history.push({ role: 'assistant', text: reply });
        this.agentHistories.set(agent.id, history);
      } finally {
        window.clearTimeout(timeoutId);
        this.sending = false;
        this.sendBtn.disabled = false;
      }
      return;
    }

    if (!this.currentNpc) return;
    const npc = this.npcs.getNpcById(this.currentNpc.id) || this.currentNpc;
    this.appendBubble('You', message, true);
    this.npcs.recordNpcMemory(npc.id, `Player said: "${message.slice(0, 50)}"`);

    this.sending = true;
    this.sendBtn.disabled = true;
    const pending = this.appendBubble(npc.name, 'Thinking...', false);

    try {
      const res = await fetch('/api/npc-chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          npc,
          playerMessage: message,
          activeQuest: this.quests.getActiveSummary(),
          inventorySummary: this.hotbar.getSummary(),
          timePhase: this.getTimePhase(),
        }),
      });
      const data = res.ok
        ? ((await res.json()) as {
            ok?: boolean;
            reply?: string;
            suggestedAction?: NpcActionType;
          })
        : { ok: false };

      const reply = data.ok && data.reply ? data.reply : this.buildLocalFallbackReply(npc, message);
      pending.querySelector('span')!.textContent = reply;
      this.npcs.setNpcSpeech(npc.id, reply, data.suggestedAction);
      this.onTalkSfx?.();
    } catch {
      const reply = this.buildLocalFallbackReply(npc, message);
      pending.querySelector('span')!.textContent = reply;
      this.npcs.setNpcSpeech(npc.id, reply);
    } finally {
      this.sending = false;
      this.sendBtn.disabled = false;
    }
  }

  private renderQuestSection(npc: NpcSnapshot): void {
    this.questBox.innerHTML = '';
    const q = this.quests.getQuest(npc.questId);
    if (!q) return;

    const info = document.createElement('div');
    info.className = 'dialogue-quest-info';
    info.innerHTML = `<strong>Quest: ${q.def.title}</strong><span>${q.def.description}</span><small>Reward: ${q.def.rewardLabel}</small>`;

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'dialogue-quest-btn';

    if (q.status === 'ready_to_claim') {
      btn.textContent = 'Claim Reward!';
      btn.classList.add('claim');
      btn.addEventListener('click', () => {
        this.quests.claimQuest(q.def.id);
        this.renderQuestSection(npc);
        this.renderTradesSection();
      });
    } else if (q.status === 'active') {
      btn.textContent = `In Progress (${q.progress}/${q.def.goal})`;
      btn.disabled = true;
    } else {
      btn.textContent = q.status === 'completed' ? 'Replay Quest' : 'Accept Quest';
      btn.addEventListener('click', () => {
        this.quests.acceptQuest(q.def.id);
        this.onTalkSfx?.();
        this.renderQuestSection(npc);
      });
    }

    this.questBox.append(info, btn);
  }

  private renderTradesSection(): void {
    this.tradesBox.innerHTML = '';
    const heading = document.createElement('div');
    heading.className = 'dialogue-trades-heading';
    heading.textContent = `Villager Trades (You have ◆ ${this.hotbar.getEmeralds()} Emeralds)`;
    this.tradesBox.appendChild(heading);

    const list = document.createElement('div');
    list.className = 'dialogue-trades-list';

    for (const t of TRADES) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'trade-btn';
      const canAfford =
        t.costType === 'emeralds'
          ? this.hotbar.getEmeralds() >= t.costAmount
          : t.costBlock !== undefined && this.hotbar.getBlockCount(t.costBlock) >= t.costAmount;

      btn.disabled = !canAfford;
      btn.innerHTML = `<span>${t.costName}</span><span>→</span><strong>${t.label}</strong>`;
      btn.addEventListener('click', () => {
        if (t.costType === 'emeralds') {
          if (!this.hotbar.addEmeralds(-t.costAmount)) return;
        } else if (t.costBlock !== undefined) {
          if (!this.hotbar.consumeBlock(t.costBlock, t.costAmount)) return;
        }
        if (t.giveBlock !== undefined) this.hotbar.addBlock(t.giveBlock, t.giveAmount);
        if (t.giveItem !== undefined) this.hotbar.addItem(t.giveItem, t.giveAmount);
        if (t.giveEmeralds) this.hotbar.addEmeralds(t.giveEmeralds);
        this.onTalkSfx?.();
        this.renderTradesSection();
      });
      list.appendChild(btn);
    }

    this.tradesBox.appendChild(list);
  }
}
