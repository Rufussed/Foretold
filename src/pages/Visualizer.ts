import { API_BASE } from "../services/api";

import {
  getCurrentUser,
  getActiveGameToken,
  getGuestUsername,
} from "../services/auth";

import {
  connectGameSocket,
  type GameConnectionHandle,
} from "../services/gameSocket";

import type { PublicWizardGameState } from "../../backend/src/game/wizard/models/wizardGame";
import { isBotName, seatNameFor } from "../../backend/src/game/wizard/models/bot";
import { createAiEmotes } from "../visualizer/ai-emotes";
import { reactionPending, reactToOvertake, reactToTrick } from "../visualizer/trick-reactions";
import { createBackgroundMusic, type BackgroundMusic } from "../visualizer/background-music";
import { EMOTES } from "../visualizer/config";
import { createGuestSignupPrompt, type GuestSignupPrompt } from "../visualizer/guest-signup-prompt";
import { createHudScale } from "../visualizer/hud-scale";
import { createSabotageThiefPrompt, type SabotageThiefPrompt } from "../modes/sabotage/prompts/sabotage-thief-prompt";
import { createSabotageDevKeys, type SabotageDevKeys } from "../modes/sabotage/dev/sabotage-dev-keys";
import { createSuitViewer, type SuitViewer } from "../visualizer/suit-viewer";
import { isSabotageGame, setSabotageGame } from "../modes/sabotage/sabotage-game";
import { setCardDeckMode } from "../visualizer/card-decks";
import { createRoleLabels, type RoleLabels } from "../modes/roles/role-labels";
import { createRolesDevKeys, type RolesDevKeys } from "../modes/roles/dev/roles-dev-keys";
import { createRoleSeals, type RoleSeals } from "../modes/roles/role-seals";
import { createEventLog, type EventLog } from "../visualizer/hud/event-log";
import { createTableRoles, type TableRoles } from "../modes/roles/hud/table-roles";
import { createLookAround, type LookAround } from "../visualizer/look-around";
import { isAutoFollowOn, isLookAroundOn } from "../visualizer/camera-settings";
import { createIPhoneAppPrompts } from "../visualizer/iphone-app-prompts";
import { createFullscreenToggle, type FullscreenToggle } from "../visualizer/fullscreen-toggle";
import { createMusicToggle, type MusicToggle } from "../visualizer/music-toggle";
import { createEffectsToggle, type EffectsToggle } from "../visualizer/effects-toggle";
import { createInstallToggle, type InstallToggle } from "../visualizer/install-toggle";
import { createEmoteTrigger, type EmoteTrigger } from "../visualizer/emote-trigger";
import type { GameConnection } from "../visualizer/game-connection";
import { createGameHud, type GameHud } from "../visualizer/hud/game-hud";
import { useHeadshotRenderer } from "../visualizer/hud/headshots";
import { createCardTable, type CardTable } from "../visualizer/card-table";
import { createDiagnostics, type Diagnostics } from "../visualizer/diagnostics";
import {
  EMOTE_NAMES,
  SEAT_IDS,
  type Emote,
  type PlayerCharacters,
  type SeatId,
} from "../visualizer/player-characters";
import { gameWinners } from "../visualizer/hud/game-winner";
import { emoticonUrl, type Emoticon } from "../visualizer/emoticons";
import { createTableDirector, type TableDirector } from "../visualizer/table-director";
import { setPace } from "../visualizer/pace";
import { createPredictionPrompt, type PredictionPrompt } from "../visualizer/prediction-prompt";
import { createTrumpPrompt, type TrumpPrompt } from "../visualizer/trump-prompt";
import { createFishPick, type FishPick } from "../modes/roles/mechanics/fish-pick";
import { createGrantPick, type GrantPick } from "../modes/roles/mechanics/grant-pick";
import { createChoiceTimer, type ChoiceTimer } from "../modes/roles/choice-timer";
import { createStealPick, type StealPick } from "../modes/roles/mechanics/steal-pick";
import { createBetPick, type BetPick } from "../modes/roles/mechanics/bet-pick";
import { createTrickPick, type TrickPick } from "../modes/roles/mechanics/trick-pick";
import { createPowerPrompt, type PowerPrompt } from "../modes/sabotage/prompts/power-prompt";
import { characterForUsername, isCharacterId } from "../visualizer/seat-mapping";
import { createSeatSync, type SeatSync } from "../visualizer/seat-sync";
import { createSelfPortrait, type SelfPortrait } from "../visualizer/self-portrait";
import { hourglassEnabled, selfPortraitEnabled } from "../visualizer/device-limits";
import { createHourglassTurns, type HourglassTurns } from "../visualizer/hourglass-turns";
import { createTurnHourglass, type TurnHourglass } from "../visualizer/turn-hourglass";
import { createTurnTimeoutNotice, type TurnTimeoutNotice } from "../visualizer/turn-timeout-notice";
import { createTurnReadySignal, type TurnReadySignal } from "../visualizer/turn-ready-signal";
import { createTableLayout } from "../visualizer/table-layout";
import { centreForPlays, createBlindTour } from "../visualizer/portrait-camera";
import { createTurnCamera, type TurnCamera } from "../visualizer/turn-camera";
import { openLeaveDialog } from "../visualizer/leave-dialog";
import { createWizardScene, type SceneView, type WizardSceneHandle } from "../visualizer/three-scene";
import { t, type MessageKey } from "../i18n";
import { serverError } from "../i18n/server-error";

// Each emote button shows a drawn emoticon; the name is its tooltip and
// accessible label.
const EMOTE_BUTTONS: Record<Emote, { emoticon: Emoticon; name: MessageKey }> = {
  laugh: { emoticon: "laugh", name: "game.emote.laugh" },
  disbelief: { emoticon: "disbelief", name: "game.emote.disbelief" },
  disapproval: { emoticon: "thumbsDown", name: "game.emote.disapproval" },
  thumbsUp: { emoticon: "thumbsUp", name: "game.emote.thumbsUp" },
};


let teardown: (() => void) | null = null;

// The router swaps container.innerHTML on navigation, which would otherwise
// leak the previous three.js renderer (its animation loop keeps running
// independent of the DOM) and the game socket. Tear both down first.
export function destroyVisualizer(): void {
  teardown?.();
  teardown = null;
}

export async function renderVisualizerPage(
  container: HTMLElement,
  roomId: number,
): Promise<void> {
  destroyVisualizer();

  let destroyed = false;
  let scene: WizardSceneHandle | null = null;
  let socket: GameConnectionHandle | null = null;
  let selfPortrait: SelfPortrait | null = null;
  let cardTable: CardTable | null = null;
  let predictionPrompt: PredictionPrompt | null = null;
  let trumpPrompt: TrumpPrompt | null = null;
  let fishPick: FishPick | null = null;
  let grantPick: GrantPick | null = null;
  let choiceTimer: ChoiceTimer | null = null;
  let stealPick: StealPick | null = null;
  let betPick: BetPick | null = null;
  let trickPick: TrickPick | null = null;
  let powerPrompt: PowerPrompt | null = null;
  let roleLabels: RoleLabels | null = null;
  let roleSeals: RoleSeals | null = null;
  let gameHud: GameHud | null = null;
  let tableDirector: TableDirector | null = null;
  let diagnostics: Diagnostics | null = null;
  let music: BackgroundMusic | null = null;
  let musicToggle: MusicToggle | null = null;
  let effectsToggle: EffectsToggle | null = null;
  let installToggle: InstallToggle | null = null;
  let fullscreenToggle: FullscreenToggle | null = null;
  let iphonePrompts: { dispose(): void } | null = null;
  let hudScale: { dispose(): void } | null = null;
  let suitViewer: SuitViewer | null = null;
  let thiefPrompt: SabotageThiefPrompt | null = null;
  let devThiefKey: SabotageDevKeys | null = null;
  let rolesDevKeys: RolesDevKeys | null = null;
  let eventLog: EventLog | null = null;
  // Roles mode only: the roles at the table (modes/roles/hud/table-roles.ts).
  let tableRoles: TableRoles | null = null;
  let lookAround: LookAround | null = null;
  let guestPrompt: GuestSignupPrompt | null = null;
  let hourglass: TurnHourglass | null = null;
  let hourglassTurns: HourglassTurns | null = null;
  let timeoutNotice: TurnTimeoutNotice | null = null;
  let turnReady: TurnReadySignal | null = null;
  const isGuestGame =
    !localStorage.getItem("wizardToken") && Boolean(getGuestUsername());

  teardown = () => {
    destroyed = true;
    setSabotageGame(null);
    setCardDeckMode(null);
    musicToggle?.dispose();
    effectsToggle?.dispose();
    installToggle?.dispose();
    fullscreenToggle?.dispose();
    iphonePrompts?.dispose();
    hudScale?.dispose();
    suitViewer?.dispose();
    thiefPrompt?.dispose();
    devThiefKey?.dispose();
    rolesDevKeys?.dispose();
    eventLog?.dispose();
    tableRoles?.dispose();
    lookAround?.dispose();
    victoryTimers.forEach((timer) => window.clearTimeout(timer));
    guestPrompt?.dispose();
    music?.dispose();
    useHeadshotRenderer(null);
    diagnostics?.dispose();
    cardTable?.dispose();
    tableDirector?.dispose();
    predictionPrompt?.dispose();
    trumpPrompt?.dispose();
    fishPick?.dispose();
    grantPick?.dispose();
    choiceTimer?.dispose();
    stealPick?.dispose();
    betPick?.dispose();
    trickPick?.dispose();
    powerPrompt?.dispose();
    roleLabels?.dispose();
    roleSeals?.dispose();
    gameHud?.dispose();
    hourglass?.destroy();
    timeoutNotice?.dispose();
    socket?.close();
    selfPortrait?.destroy();
    scene?.destroy();
  };

  // add this in visualizer-nav to have tech view       /* <a href="#/game/${roomId}">Technical View</a>*/
  container.innerHTML = `
    <main class="visualizer-page">
      <div class="visualizer-canvas-wrap">
        <canvas id="wizard-visualizer-canvas"></canvas>
        <div id="wizard-visualizer-loading">${t("game.loading")}</div>
      </div>

      <nav class="visualizer-nav">
        <a href="${isGuestGame ? "#/home" : "#/lobby"}">${t("game.leave")}</a>
        <div class="visualizer-hourglass" id="visualizer-hourglass" hidden></div>

      </nav>

      <div class="visualizer-emotes" id="visualizer-emotes">
        ${EMOTE_NAMES.map(
          (emote) =>
            `<button type="button" data-emote="${emote}" title="${t(EMOTE_BUTTONS[emote].name)}" aria-label="${t(EMOTE_BUTTONS[emote].name)}"><span class="emoticon" style="--emoticon: url('${emoticonUrl(EMOTE_BUTTONS[emote].emoticon)}')"></span></button>`,
        ).join("")}
      </div>

      <figure class="visualizer-self" id="visualizer-self" hidden>
        <div class="visualizer-self-view"></div>
        <figcaption class="visualizer-self-name"></figcaption>
      </figure>
    </main>
  `;

  const pageEl = container.querySelector<HTMLElement>(".visualizer-page");
  // Keeps the music buttons first in the toolbar; filled once the mode is known.
  const musicSlot = document.createElement("div");
  musicSlot.style.display = "contents";
  if (pageEl) {
    const toolbar = document.createElement("div");
    toolbar.className = "hud-toolbar";
    pageEl.append(toolbar);
    toolbar.append(musicSlot);
    effectsToggle = createEffectsToggle(toolbar);
    installToggle = createInstallToggle(toolbar, pageEl);
    // The page itself, not the canvas: the HUD, the prompts and the emotes
    // have to come with it, or fullscreen would show a table and nothing to
    // play it with. Null where the browser will not do fullscreen at all.
    fullscreenToggle = createFullscreenToggle(toolbar, pageEl);
    iphonePrompts = createIPhoneAppPrompts(pageEl);
    hudScale = createHudScale(pageEl);
    if (isGuestGame) guestPrompt = createGuestSignupPrompt(pageEl, getGuestUsername() ?? "");
  }

  const canvas = container.querySelector<HTMLCanvasElement>(
    "#wizard-visualizer-canvas",
  );
  const loadingEl = container.querySelector<HTMLDivElement>(
    "#wizard-visualizer-loading",
  );
  const emoteBar = container.querySelector<HTMLDivElement>("#visualizer-emotes");

  // Dev builds: a trail of what the 3D view did, shown on screen after a crash,
  // a script error or a lost graphics context (see diagnostics.ts).
  if (import.meta.env.DEV) {
    diagnostics = createDiagnostics(container.querySelector<HTMLElement>(".visualizer-page") ?? container);
  }

  if (!canvas) {
    throw new Error("Visualizer canvas element was not found");
  }

  // A live game seats its real players. Without one (not started, or not
  // signed in) the demo table is shown, so the scene can still be worked on.
  const token = getActiveGameToken();
  let localUsername: string | null = null;
  let latestState: PublicWizardGameState | null = null;

  if (token) {
    try {
      localUsername = localStorage.getItem("wizardToken")
        ? (await getCurrentUser()).username
        : getGuestUsername();

      if (!localUsername) {
        throw new Error("Guest identity missing");
      }
      const response = await fetch(`${API_BASE}/wizard/games/${roomId}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (response.ok) {
        latestState = (await response.json()) as PublicWizardGameState;
        // An all-NPC game: you watch from your own NPC's seat.
        localUsername = seatNameFor(localUsername, latestState.players) ?? localUsername;
      } else if (response.status === 404) {
        // The game is over and gone (the server removes a finished game), as
        // when Back returns here from the lobby: go where Leave Table goes,
        // in place of this page, so Back does not lead here again.
        window.location.replace(isGuestGame ? "#/home" : "#/lobby");
        return;
      }
    } catch (error) {
      console.warn("[visualizer] no live game, showing the demo table:", error);
    }
  }

  if (destroyed) {
    return;
  }

  // The music plays while this view is open, with a mute button over the score
  // panel's corner. Roles mode only: just the stored tracks, never the live stream.
  // Sabotage only: starts on the live stream; Classic starts on the tracks.
  music = createBackgroundMusic({
    tracksOnly: latestState?.options?.mode === "roles",
    defaultSource: latestState?.options?.mode === "sabotage" ? "stream" : "tracks",
  });
  musicToggle = createMusicToggle(musicSlot, music);

  const live = latestState !== null && localUsername !== null;

  // A Sabotage game has its own deck, prompts and look (modes/sabotage/); set
  // before the scene is built so all of it knows.
  setSabotageGame(latestState);
  setCardDeckMode(latestState);
  if (isSabotageGame()) {
    pageEl?.classList.add("is-sabotage");
  }
  // Development aid, in every game mode: Shift+1..4 shows a whole suit of the deck.
  if (import.meta.env.DEV && pageEl) suitViewer = createSuitViewer(pageEl);

  // Leave Table asks first while the player still plays their own seat:
  // leave for now, or quit and let the server play it (leave-dialog.ts).
  // A guest, a player who quit and the watcher of an all-NPC game just go.
  container
    .querySelector<HTMLAnchorElement>(".visualizer-nav a")
    ?.addEventListener("click", (event) => {
      const me = latestState?.players.find((player) => player.username === localUsername);
      if (
        isGuestGame ||
        !token ||
        !me ||
        me.quit ||
        isBotName(me.username) ||
        latestState?.phase === "finished"
      ) {
        return;
      }
      event.preventDefault();
      openLeaveDialog(pageEl ?? container, roomId, token, "#/lobby");
    });
  let seatSync: SeatSync | null = null;
  let sceneView: SceneView | null = null;
  // The game is over: each winner plays their "victory" clip a few times, on
  // their seat at the table and, for you, in the corner portrait.
  const victoryTimers: number[] = [];
  const celebrate = (state: PublicWizardGameState) => {
    // The first winner starts at once; each after them a random while after
    // the one before.
    let delay = 0;
    for (const winner of gameWinners(state)) {
      victoryTimers.push(
        window.setTimeout(() => {
          if (winner.username === localUsername) selfPortrait?.victory();
          const seat = seatSync?.seatOf(winner.username);
          if (seat != null) characters?.victory(seat);
        }, delay * 1000),
      );
      delay +=
        EMOTES.victoryStaggerMinSeconds +
        Math.random() * (EMOTES.victoryStaggerMaxSeconds - EMOTES.victoryStaggerMinSeconds);
    }
  };
  let trigger: EmoteTrigger | null = null;
  let characters: PlayerCharacters | null = null;
  let victoryShown = false;
  let aiEmotes: { update(deltaSeconds: number): void } | null = null;
  let turnCamera: TurnCamera | null = null;

  // Your own character, bottom right: the avatar you claimed, or a stand-in
  // picked from your name when there's no game to read it from.
  const updateSelfPortrait = () => {
    if (!selfPortrait || !localUsername) return;
    const avatar = latestState?.players.find(
      (player) => player.username === localUsername,
    )?.avatar;
    const character = isCharacterId(avatar) ? avatar : characterForUsername(localUsername);
    selfPortrait.setCharacter(character);
    // The emote buttons wear their character's colour.
    container.querySelector<HTMLElement>("#visualizer-emotes")?.setAttribute("data-character", character);
  };

  const selfEl = container.querySelector<HTMLElement>("#visualizer-self");
  const selfView = selfEl?.querySelector<HTMLElement>(".visualizer-self-view");
  const selfName = selfEl?.querySelector<HTMLElement>(".visualizer-self-name");

  if (localUsername && selfEl && selfView && selfName && selfPortraitEnabled()) {
    selfName.textContent = localUsername;
    selfEl.hidden = false;
    // Its own WebGL context, and the first one this page asks for: a device
    // that has run out of them refuses here, before the table is even tried.
    // The portrait is a garnish, so losing it must not cost the game.
    try {
      selfPortrait = createSelfPortrait(selfView, selfEl);
      diagnostics?.note("portrait view created");
      updateSelfPortrait();
    } catch (error) {
      selfEl.hidden = true;
      diagnostics?.note(`no portrait view: ${String(error)}`);
      console.warn("[visualizer] no self portrait:", error);
    }

    if (import.meta.env.DEV) {
      (window as unknown as Record<string, unknown>).__wizardSelf = selfPortrait;
    }
  }

  // Your side of the live game, shared by everything that reads the game state
  // or sends a move. Null on the demo table.
  const gameConnection: GameConnection | null = live
    ? {
        localUsername: localUsername ?? "",
        state: () => latestState,
        send: (message) => {
          return socket?.send(message) ?? false;
        },
      }
    : null;

  // Plays each server snapshot out as a chain of steps (camera turns,
  // announcements, the trick reward, the deal), each starting when the one
  // before is done; see table-director.ts. The card table and the HUD follow
  // what it has shown so far.
  const blindTour = createBlindTour(localUsername ?? "", (username, done) =>
    turnCamera ? turnCamera.lookAt(username, done) : done(),
  );
  const director = createTableDirector({
    initial: null,
    localUsername: localUsername ?? "",
    applyTable: () => {
      cardTable?.applyState();
      // The player list lets go of last round's numbers as the deal starts.
      gameHud?.refreshPlayers();
    },
    applyHud: () => {
      predictionPrompt?.applyState();
      trumpPrompt?.applyState();
      fishPick?.applyState();
      grantPick?.applyState();
      stealPick?.applyState();
      betPick?.applyState();
      powerPrompt?.applyState();
      thiefPrompt?.applyState();
      gameHud?.applyState();
      hourglassTurns?.applyState();
      timeoutNotice?.applyState();
      turnReady?.applyState();
      // A guest's game is over: after the winner has been announced, offer to
      // record their deeds.
      const finished = director.hudState();
      if (finished?.phase === "finished") guestPrompt?.schedule();
      // The winners celebrate once the announcements have been read.
      if (finished?.phase === "finished" && !victoryShown) {
        victoryShown = true;
        gameHud?.whenIdle(() => celebrate(finished));
      }
    },
    dealing: () => cardTable?.dealing ?? false,
    lookAt: (username, done, seconds) =>
      turnCamera ? turnCamera.lookAt(username, done, seconds) : done(),
    centreForPlays,
    startBlindTour: (state) => blindTour.start(state),
    stopBlindTour: () => blindTour.stop(),
    whenAnnouncerIdle: (done) => (gameHud ? gameHud.whenIdle(done) : done()),
    announceTrump: (state) => gameHud?.announceTrump(state),
    playThiefSwap: (done) => {
      if (cardTable) cardTable.playThiefSwap(done);
      else done();
    },
    playTrickReward: (done) => {
      // The NPCs react as the trick is won.
      const state = director.tableState();
      if (state && trigger && seatSync) {
        reactToTrick(state, trigger, (username) => seatSync?.seatOf(username) ?? null);
      }
      if (cardTable) cardTable.playTrickReward(done);
      else done();
    },
  });
  tableDirector = director;
  const tableConnection: GameConnection | null = gameConnection && {
    ...gameConnection,
    state: () => director.tableState(),
  };
  const hudConnection: GameConnection | null = gameConnection && {
    ...gameConnection,
    state: () => director.hudState(),
  };

  const page = container.querySelector<HTMLElement>(".visualizer-page");
  if (gameConnection && page) {
    if (import.meta.env.DEV && isSabotageGame()) devThiefKey = createSabotageDevKeys(gameConnection, () => cardTable?.cards.selectedKey() ?? null);
    if (import.meta.env.DEV && latestState?.options?.mode === "roles") rolesDevKeys = createRolesDevKeys(gameConnection, () => cardTable?.cards.selectedKey() ?? null);
    // Bidding waits until every card has been dealt.
    // Prompts open once your turn has been announced.
    // Your move's time ran out: the game is making it, so the prompts close.
    const timedOut = () => timeoutNotice?.timedOut() ?? false;
    predictionPrompt = createPredictionPrompt(page, hudConnection!, {
      blocked: () => !cardTable || cardTable.dealing || !director.turnShown() || timedOut(),
    });
    // A Wizard or Jester turned up for trump: the round's first player picks the suit.
    trumpPrompt = createTrumpPrompt(page, hudConnection!, {
      blocked: () => !cardTable || cardTable.dealing || !director.turnShown() || timedOut(),
    });
    // A Sabotage game: winning a trick with a Seer or Trickster, its winner
    // chooses how to use it.
    powerPrompt = createPowerPrompt(page, hudConnection!, {
      blocked: () => !cardTable || cardTable.dealing || !director.turnShown() || timedOut(),
    });
    // A Sabotage game's Thief: pick a player, then a card of yours and one of theirs.
    thiefPrompt = createSabotageThiefPrompt(page, {
      heist: () => cardTable?.heist ?? null,
      blocked: () => !cardTable || cardTable.dealing || !director.turnShown() || timedOut(),
    });
    // The banner's gameplay lines wait until every card, trump included, has landed.
    // A Roles game keeps a log of what happened (hud/event-log.ts).
    if (latestState?.options?.mode === "roles") eventLog = createEventLog(page);
    // Roles mode only: a Roles button beside the Log (modes/roles/hud/table-roles.ts).
    if (latestState?.options?.mode === "roles") tableRoles = createTableRoles(page, latestState, localUsername ?? "");
    gameHud = createGameHud(page, hudConnection!, {
      onLog: (round, entries) => eventLog?.add(round, entries),
      blocked: () => !cardTable || cardTable.dealing,
      statusBlocked: () => !director.turnShown(),
      seatOf: (username) => seatSync?.seatOf(username) ?? null,
      tableWidthPx: () => canvas.clientWidth * (sceneView?.tableWidthFraction() ?? 1),
      tableRound: () => director.tableState()?.currentRound,
      turnShown: () => director.turnShown(),
      // A Seer or Trickster changed a prediction. Your own Seer's change gets the
      // bright chime and a green burst. A Trickster
      // sends a red tesseract from its player's head to its target's, which bursts
      // red with the falling chime when it arrives.
      onPredictionChanged: (byOther) => {
        // A Trickster's tesseract brings its own falling chime when it lands.
        if (!byOther) cardTable?.playChime("win");
      },
      onPredictionEffect: (username, byOther, source) => {
        // Sabotage's effects only: a Roles Prophet's lowered prediction just
        // flashes in the player list.
        if (latestState?.options?.mode === "roles") return;
        if (byOther && source) cardTable?.sendTesseract(source, username);
        else cardTable?.burstOnPlayer(username, byOther);
      },
    });

    // Your move's countdown starts once your table has shown you your turn.
    turnReady = createTurnReadySignal({
      localUsername: gameConnection.localUsername,
      state: () => director.hudState(),
      turnShown: () => director.turnShown(),
      send: (message) => gameConnection.send(message),
    });

    // A line about time or fate when your own move runs out of time.
    timeoutNotice = createTurnTimeoutNotice({
      localUsername: gameConnection.localUsername,
      state: () => director.hudState(),
      turnShown: () => director.turnShown(),
      latest: () => latestState,
      notice: (text) => gameHud?.notice(text),
      onTimedOut: () => {
        predictionPrompt?.applyState();
        trumpPrompt?.applyState();
        fishPick?.applyState();
        grantPick?.applyState();
        powerPrompt?.applyState();
        thiefPrompt?.applyState();
      },
    });

    // The hourglass times each human player's move. Its own WebGL context,
    // so a device that will not give one just plays without it.
    const hourglassView = container.querySelector<HTMLElement>("#visualizer-hourglass");
    if (hourglassView && hourglassEnabled()) {
      try {
        hourglass = createTurnHourglass(hourglassView);
        hourglassView.hidden = false;
        const view = hourglassView;
        hourglassTurns = createHourglassTurns(hourglass, {
          state: () => director.hudState(),
          turnShown: () => director.turnShown(),
          latest: () => latestState,
          setShown: (shown) => {
            view.hidden = !shown;
          },
        });
      } catch (error) {
        diagnostics?.note(`no hourglass: ${String(error)}`);
        console.warn("[visualizer] no hourglass:", error);
      }
    }
  }

  const applyLatestState = () => {
    // The server chose the pace in room setup and sends it with every snapshot;
    // the visualiser's beats scale to match, so the director never waits on an
    // animation the server has already moved past.
    if (latestState) setPace(latestState.pace);
    // A move's deadline can arrive before the table has caught up with it.
    hourglassTurns?.applyState();
    timeoutNotice?.applyState();
    if (seatSync && latestState && localUsername) {
      seatSync.applyPlayers(latestState.players, localUsername);
    }
    updateSelfPortrait();
    // Before the table exists the newest snapshot waits; onReady applies it.
    if (cardTable && latestState) director.push(latestState);
  };

  // A device that will not give out a WebGL context throws here, and it is
  // not rare: a phone whose graphics process has crashed a few times, or a
  // browser with too many 3D pages already open, refuses new ones. Say so on
  // the page rather than leaving "Loading scene..." up for good.
  try {
    scene = createWizardScene(canvas, {
    demo: !live,
    onLoading: (loading) => {
      loadingEl?.classList.toggle("hidden", !loading);
      diagnostics?.note(loading ? "loading the scene" : "scene loaded");
    },
    onError: (message) => {
      diagnostics?.note(`scene error: ${message}`);
      if (loadingEl) {
        loadingEl.textContent = message;
      }
      console.error(message);
    },
    onReady: (players, environment, view) => {
      sceneView = view;
      characters = players;
      if (import.meta.env.DEV) {
        // From the console: __wizardPlayers.victory(2) to preview the clip.
        (window as unknown as Record<string, unknown>).__wizardPlayers = players;
      }
      diagnostics?.note(`table ready (${live ? "live game" : "demo table"})`);
      useHeadshotRenderer(view.renderer);
      // Where everything sits around the table, read from the scene's targets.
      const layout = createTableLayout(environment);
      const sync = live ? createSeatSync(players, layout.clockwiseSeats) : null;
      seatSync = sync;

      // A Roles game: each other player's role above their head (modes/roles/).
      if (sync && localUsername && latestState?.options?.mode === "roles") {
        roleLabels = createRoleLabels({
          parent: environment,
          localUsername,
          seatOf: (username) => sync.seatOf(username),
          headOf: (seat) => players.headPosition(seat),
          headRadiusOf: (seat) => players.headRadius(seat),
          acrossSeat: layout.clockwiseSeats[2] ?? null,
          onUse: (username, hitYou) => gameHud?.flashRole(username, hitYou),
          onClear: (username) => gameHud?.clearRole(username),
        });
      }

      // Cards: the stack and dealing, every player's hand, the trick and the
      // trump. Plays go to the game socket.
      cardTable = createCardTable({
        environment,
        view,
        layout,
        game: tableConnection,
        seatOf: (username) => sync?.seatOf(username) ?? null,
        headOf: (seat) => players.headPosition(seat),
        headTurnOf: (seat) => players.headQuaternion(seat),
        headRadiusOf: (seat) => players.headRadius(seat),
        lookAt: (username, done, seconds) =>
          turnCamera ? turnCamera.lookAt(username, done, seconds) : done(),
        notice: (text) => gameHud?.notice(text),
        onDealDone: () => director.dealt(),
        // A Thief's trump 1 asks which card to take before it is sent.
        chooseSteal: (cardIndex) => stealPick?.ask(cardIndex) ?? Promise.resolve(undefined),
        chooseBet: (cardIndex) => betPick?.ask(cardIndex) ?? Promise.resolve(undefined),
        picking: () => trickPick?.picking() ?? false,
        // An NPC whose card was leading shows it did not like being beaten.
        onOvertaken: (previousLeader) => {
          if (trigger) reactToOvertake(previousLeader, trigger, (username) => sync?.seatOf(username) ?? null);
        },
      });
      // Roles games only: the Fisher's catch and the Thief's trump 1 are
      // picked on the table, the cards to choose from rising off it
      // (modes/roles/mechanics/trick-pick.ts), and so is the player a Duke
      // grants a trick to (grant-pick.ts); a Gambler's 10 asks whether to bet
      // (bet-pick.ts). No other mode has these.
      if (latestState?.options?.mode === "roles" && gameConnection && hudConnection) {
        // Every choice made with a card is timed on the hourglass
        // (modes/roles/choice-timer.ts).
        const timer = createChoiceTimer({
          turnDeadline: () => latestState?.turnDeadlineAt ?? null,
          onStart: (seconds) => hourglassTurns?.startChoice(seconds),
          onEnd: () => hourglassTurns?.endChoice(),
        });
        choiceTimer = timer;
        const pick = createTrickPick({ canvas, camera: view.camera, cards: cardTable.cards, page: pageEl ?? container });
        trickPick = pick;
        fishPick = createFishPick({
          pick,
          game: hudConnection,
          blocked: () => !director.turnShown() || (timeoutNotice?.timedOut() ?? false),
        });
        grantPick = createGrantPick({
          pick,
          game: hudConnection,
          blocked: () => !director.turnShown() || (timeoutNotice?.timedOut() ?? false),
        });
        betPick = createBetPick({
          canvas,
          camera: view.camera,
          cards: cardTable.cards,
          game: hudConnection,
          page: pageEl ?? container,
          timer,
        });
        stealPick = createStealPick({
          pick,
          game: hudConnection,
          timer,
          onChange: () => {
            if (stealPick?.asking()) gameHud?.notice(t("ann.youStealing"));
          },
        });
      }
      // A Roles game: a gold seal on each trick card played with its power on.
      if (latestState?.options?.mode === "roles") {
        roleSeals = createRoleSeals({
          parent: environment,
          camera: view.camera,
          cardWidth: cardTable.cardSize.width,
          cardLength: cardTable.cardSize.length,
        });
      }
      cardTable.heist.onChange(() => {
        thiefPrompt?.applyState();
        // The announcement box tells the winner what to do at each step.
        gameHud?.applyState();
      });
      if (import.meta.env.DEV) {
        (window as unknown as Record<string, unknown>).__wizardCards = cardTable.cards;
        (window as unknown as Record<string, unknown>).__wizardTable = cardTable;
      }

      // Live games: the camera turns toward players when the director says.
      const roles = latestState?.options?.mode === "roles";
      if (sync && gameConnection) {
        turnCamera = createTurnCamera({
          view,
          environment,
          layout,
          localUsername: gameConnection.localUsername,
          seatOf: (username) => sync.seatOf(username),
          // A Roles game, for trying it out: the camera stays put unless you
          // turn it yourself. Elsewhere, as switched (camera-settings.ts).
          follows: () => !roles && isAutoFollowOn(),
        });
        // A Roles game: you can look left and right yourself (look-around.ts).
        const camera = turnCamera;
        if (roles && isLookAroundOn()) {
          lookAround = createLookAround({
            canvas,
            cameraYaw: () => view.cameraYaw(),
            look: (yaw) => view.lookAround(yaw),
            range: () => camera.range(),
          });
        }
      }

      const emoteTrigger = createEmoteTrigger(players, (emote) =>
        selfPortrait?.emote(emote),
      );
      trigger = emoteTrigger;
      // A seat mid-emote, or about to react to a trick, is left alone by the random emoting.
      const busy = (seat: SeatId) =>
        reactionPending(seat) ||
        !!players.debug(seat)?.emote ||
        // A winner is celebrating for good; nothing random cuts in.
        players.debug(seat)?.idleVariant === "victory";

      if (sync) {
        // Seats first, so the card table knows where each player sits.
        applyLatestState();
        aiEmotes = createAiEmotes(emoteTrigger, () =>
          sync
            .seated()
            .filter(([, username]) => isBotName(username))
            .map(([seat]) => seat),
          busy,
        );
      } else {
        aiEmotes = createAiEmotes(emoteTrigger, () => SEAT_IDS, busy);
      }
    },
      onUpdate: (deltaSeconds) => {
        cardTable?.update(deltaSeconds);
        roleLabels?.update(director.tableState());
        if (cardTable) roleSeals?.update(director.tableState(), cardTable.cards.trickCardObjects());
        aiEmotes?.update(deltaSeconds);
        trigger?.update(deltaSeconds);
      },
    });
  } catch (error) {
    diagnostics?.note(`no 3D view: ${String(error)}`);
    if (loadingEl) {
      loadingEl.textContent =
        t("game.no3d");
      loadingEl.classList.remove("hidden");
    }
    console.error(error);
    return;
  }

  predictionPrompt?.applyState();
  gameHud?.applyState();

  if (live && token) {
    // Snapshots can arrive before the scene is ready; the newest is kept and
    // applied once the characters exist.
    const offline = document.createElement("div");
    offline.className = "visualizer-offline";
    offline.textContent = t("game.reconnecting");
    offline.hidden = true;
    container.appendChild(offline);

    socket = connectGameSocket(roomId, token, {
      onStatus: (online, refused) => {
        offline.textContent = refused
          ? t("game.refusedBack")
          : t("game.reconnecting");
        offline.hidden = online;
      },
      onMessage: (message) => {

      if (message.type === "game_state" && message.state) {
        latestState = message.state as PublicWizardGameState;
        applyLatestState();
      }

      if (message.type === "player_emote" && message.username && message.emote) {
        // Another player pressed an emote. Their character sits at the table,
        // so it plays there rather than on the corner portrait, which is only
        // ever your own.
        const seat = seatSync?.seatOf(message.username) ?? null;
        if (seat !== null && EMOTE_NAMES.includes(message.emote as Emote)) {
          trigger?.request({ target: seat, emote: message.emote as Emote, source: "network" });
        }
      }

      if (message.type === "error") {
        // Most likely a refused play, e.g. not your turn or a suit you must
        // follow: the card returns to your hand.
        console.warn("[visualizer] server refused:", message.error);
        cardTable?.refused();
        const refusal = serverError(message, "game.refused");
        predictionPrompt?.refused(refusal);
        trumpPrompt?.refused(refusal);
        fishPick?.refused();
        grantPick?.refused();
        powerPrompt?.refused(refusal);
        cardTable?.heist.refused();
        // The test shortcuts say why they could not do it.
        if (refusal.startsWith("[dev]")) gameHud?.notice(refusal);
        gameHud?.refused(message.error ?? "");
      }
      },
    });
  }

  // iOS Safari only applies :active (the pressed highlight) to elements with a
  // touch listener; this one does nothing else.
  emoteBar?.addEventListener("touchstart", () => {}, { passive: true });

  emoteBar?.addEventListener("click", (event) => {
    const button = (event.target as HTMLElement).closest<HTMLButtonElement>(
      "[data-emote]",
    );

    if (!button || !trigger) {
      return;
    }

    const emote = button.dataset.emote as Emote;
    trigger.request({ target: "self", emote, source: "local" });
    // The other players see it on this player's character at the table.
    gameConnection?.send({ type: "emote", emote });
  });
}
