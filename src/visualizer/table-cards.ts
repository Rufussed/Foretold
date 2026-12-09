import * as THREE from "three";
import { isJester, isWizard, type Card, type Suit } from "../../backend/src/game/wizard/models/card";
import type { CardFactory } from "./card-objects";
import { cardKey, cardTexture, trumpColor } from "./card-textures";
import { CARD_HANDLING, OPPONENT_PLAYS, PLAYED_CARDS } from "./config";
import { TRICK_SWAP, swapPlacement } from "../modes/roles/mechanics/trick-swap";
import { createLeadingOutlineMaterial, setLeadingOutlineTime } from "./leading-outline";
import { paced, unhurried } from "./pace";
import { applyPlacement, type Placement } from "./placement";
import { centredSlots, type TableLayout } from "./table-layout";

export interface HandTarget {
  key: string;
  home: THREE.Vector3; // world position in its hand slot
  raised: THREE.Vector3; // world position when raised to be read
  // Drop a dragged card above this to play it (CARD_HANDLING.playLineLengths).
  playLine: THREE.Vector3;
}

export interface TableCards {
  // Your hand, from game state. The order you've arranged cards still in hand
  // is kept; new cards join at the end, so a fresh deal arrives in server order.
  setHand(cards: readonly Card[]): void;
  // Cards played in the current trick, in play order. A newly played card
  // with an origin (the spot in another player's hand it came from) rises out
  // of it first, then turns into place on its played-card slot.
  // flyFromHand: cards played from your own hand by the server (your NPC, when
  // watching), which rise and fly from where they sit like other players' do.
  // byOwner: the same cards in the places they are shown in, when a Roles
  // power has swapped two of them (modes/roles/mechanics/trick-swap.ts); they trade
  // places once the card just played has landed.
  setTrick(
    cards: readonly Card[],
    origins?: ReadonlyMap<string, Placement>,
    flyFromHand?: ReadonlySet<string>,
    byOwner?: readonly Card[],
  ): void;
  // How many players are at the table, which decides how many of the six
  // played-card slots the trick uses: they are taken from the middle, so a
  // three player game sits centred rather than bunched to one side. It is the
  // player count rather than the cards played so far on purpose - keyed to the
  // latter, every new card would re-centre the ones already down.
  setPlayerCount(count: number): void;
  // The turned-up trump card, painted in the trump suit's colour; null hides it.
  setTrump(card: Card | null, trumpSuit: Suit | null): void;
  update(deltaSeconds: number): void;

  // The whole hand in your arranged order, including cards still being dealt.
  handOrder(): string[];
  // Hides these hand cards until each is dealt to you with releaseDealt; an
  // empty list releases any still held.
  holdForDeal(keys: readonly string[]): void;
  releaseDealt(key: string): void;
  // Keeps the trump card hidden while it's being dealt.
  holdTrump(held: boolean): void;

  // The cards showing in the trick, in play order, and the trump card if it's
  // showing: for the end-of-trick reward, which gathers copies of them.
  trickCardObjects(): Array<{ key: string; object: THREE.Object3D }>;
  // A card's object on the table, in your hand or the trick; null if none.
  cardObject(key: string): THREE.Object3D | null;
  trumpCardObject(): THREE.Object3D | null;
  // Outlines this trick card, the one winning so far, as hovering does; null for none.
  setLeading(key: string | null): void;
  // Hides these trick cards until they leave the trick.
  suppressTrick(keys: readonly string[]): void;
  // Hides the trump card until a different trump is set or a deal begins.
  suppressTrump(): void;

  // For a Sabotage Thief's swap (modes/sabotage/heist/). Hides these hand
  // cards, while they stay counted in the fan, until each is released: a card
  // taken by a Thief arrives by flight, not by appearing. Unlike a deal's
  // hold, the hand keeps turning with the camera meanwhile.
  holdForSwap(keys: readonly string[]): void;
  releaseSwapped(key: string): void;
  // Where a hand card is, in environment space; null if it isn't showing.
  placementOf(key: string): Placement | null;
  // The slots a hand of `count` cards would sit on, riding with the camera as
  // your hand does.
  frameSlots(count: number): Placement[];

  // The hand card under a ray, if any.
  cardAt(raycaster: THREE.Raycaster): string | null;
  // Roles mode only (modes/roles/mechanics/trick-pick.ts), for a Fisher's
  // catch or a Thief's trump 1: the trick card under the pointer, among
  // these keys only...
  trickCardAt(raycaster: THREE.Raycaster, keys: ReadonlySet<string>): string | null;
  // ...and these trick cards lifted off the table, as a raised hand card is,
  // for the player to pick one; an empty list sets them all down.
  setTrickRaised(keys: readonly string[]): void;
  // Roles mode only: the card you are playing while it waits to be sent (a
  // Gambler's 10 waiting on the bet), for the choice to sit under it.
  pendingCardObject(): THREE.Object3D | null;
  setHovered(key: string | null): void;
  // The hand card the pointer is on, else the one raised to be read.
  selectedKey(): string | null;
  toggleRaised(key: string): void;
  setRaised(key: string, raised: boolean): void;
  // Calls back once no Roles swap is waiting or moving in the trick: at once
  // if none is.
  whenSwapsDone(done: () => void): void;
  // Whether a card just played is showcased before it settles (on unless
  // turned off; only Sabotage keeps it on, played-card-showcase.ts).
  setShowcase(on: boolean): void;
  positionOf(key: string): THREE.Vector3 | null;
  startDrag(key: string): void;
  dragTo(key: string, world: THREE.Vector3): void;
  endDrag(key: string): void;
  handTargets(): HandTarget[];
  // Turns your hand about the vertical axis through a point (world space) so
  // it stays put relative to the camera as that turns. Held at 0 while cards
  // are still being dealt. Call every frame, before update.
  setHandFrame(yaw: number, pivot: THREE.Vector3): void;
  moveInHand(key: string, index: number): void;
  // Sends a hand card to the next free played slot; false if it can't go.
  play(key: string): boolean;
  // The pending play was refused: the card returns to the hand.
  cancelPlay(): void;
  // While a choice about the pending card is open (a Roles Thief's steal, a
  // Gambler's bet, a Prophet's prediction), it waits there without a limit;
  // released, it waits for the server's answer as usual, from then on.
  holdPlay(held: boolean): void;
  // Accepts the pending play locally, for the demo table with no server.
  confirmPlay(): void;
  // Development aid: what the trump target shows.
  debugTrump(): { visible: boolean; card: string | null; color: string | null };
  // Development aid.
  debug(): Array<{
    key: string;
    place: "hand" | "dealing" | "pending" | "trick" | "none";
    index: number;
    raised: boolean;
    dragging: boolean;
    outline: boolean;
    visible: boolean;
  }>;
}

interface TableCard {
  key: string;
  object: THREE.Object3D;
  outline: THREE.Mesh;
  // The shared hover look, to go back to after the leader's ring.
  outlineBase: { material: THREE.Material | THREE.Material[]; scale: THREE.Vector3 };
  raised: boolean;
  drag: THREE.Vector3 | null; // environment-local position while dragged
  placed: boolean;
  flight: { from: Placement; startedAt: number; via?: THREE.Vector3 | null } | null; // another player's play
  // Trading places with another card in the trick (a Roles swap).
  swap: { from: Placement; startedAt: number; high: boolean } | null;
}

const smoother = (x: number) => {
  const t = Math.min(Math.max(x, 0), 1);
  return t * t * t * (t * (t * 6 - 15) + 10);
};

// Your hand on card01..card20, the trick on played-card-1..6 and the trump:
// card objects that glide between those targets.
export function createTableCards(
  environment: THREE.Object3D,
  factory: CardFactory,
  layout: TableLayout,
  // A card has begun to leave a hand to be played (the deal's swish).
  onLeavesHand?: () => void,
): TableCards {
  const handSlots = layout.localHand;
  const playedSlots = layout.played;
  // Until a game says otherwise, every slot is in play: the demo table and a
  // table opened before any state arrives then look as they always did.
  let playerCount = playedSlots.length;

  const centroid = (slots: readonly Placement[]) =>
    slots
      .reduce((sum, slot) => sum.add(slot.position), new THREE.Vector3())
      .divideScalar(Math.max(slots.length, 1));

  // The played-card slots this round uses: the middle `playerCount` of the six,
  // shifted so the group sits on the centre of the full set.
  //
  // centredSlots alone is not enough here. It puts an odd spare slot on one
  // side, which is nothing across the twenty slot hand fan but is half a card
  // gap among six played slots: three players would sit visibly to one side.
  // Translating the group onto the full set's centre fixes the odd counts and
  // changes nothing for the even ones, and it keeps each slot's authored
  // spacing, rotation and scale rather than inventing new placements.
  const centredPlayedSlots = (count: number): readonly Placement[] => {
    const used = centredSlots(playedSlots, count);
    const offset = centroid(playedSlots).sub(centroid(used));
    if (offset.lengthSq() < 1e-12) return used;
    return used.map((slot) => ({ ...slot, position: slot.position.clone().add(offset) }));
  };

  // Recomputed only when the player count changes, since update() asks per card
  // per frame.
  let inUse = centredPlayedSlots(playerCount);
  const playedSlotsInUse = () => inUse;

  // The played slots, the same in every game mode, as they are drawn when `count` cards
  // are in play. The first card goes to the middle and the rest spread out
  // about it as they arrive: with `count` cards they take the middle `count`
  // slots, so the group stays centred on the full set. The fewer cards, the
  // bigger (see PLAYED_CARDS), with the spacing spread by the same amount to
  // keep the gaps, and raised by half the extra height so a card grows upward
  // from where its bottom edge was. Built once per count.
  const scaledPlayed = new Map<number, readonly Placement[]>();
  const playedSlotsFor = (count: number): readonly Placement[] => {
    const shown = Math.max(1, Math.min(count, playerCount));
    const cached = scaledPlayed.get(shown);
    if (cached) return cached;

    // The biggest with one card, smaller for each more, never below authored.
    const factor = Math.max(1, PLAYED_CARDS.oneCard - PLAYED_CARDS.stepPerCard * (shown - 1));
    const middle = centroid(playedSlots);
    const slots = centredPlayedSlots(shown).map((slot) => ({
      position: middle
        .clone()
        .add(slot.position.clone().sub(middle).multiplyScalar(factor))
        .addScaledVector(up, ((factor - 1) / 2) * factory.length * slot.scale.z),
      quaternion: slot.quaternion,
      scale: slot.scale.clone().multiplyScalar(factor),
    }));
    scaledPlayed.set(shown, slots);
    return slots;
  };
  // A card from the back half of the table passes to one side of the cards
  // already played on its way in, rather than through them: left of them from
  // the seat on your left, right of them from straight across and from the seat
  // on your right. Returns the point to pass through, or null for the front.
  const viaFor = (from: Placement, onTable: number): THREE.Vector3 | null => {
    const centre = centroid(playedSlots);
    const toViewer = centroid(handSlots).sub(centre);
    toViewer.y = 0;
    const rel = from.position.clone().sub(centre);
    rel.y = 0;
    const radius = rel.length();
    if (toViewer.lengthSq() < 1e-9 || radius < 1e-6) return null;
    toViewer.normalize();
    const behind = -rel.dot(toViewer) / radius;
    if (behind < PLAYED_CARDS.backHalfDepth) return null;
    // Your right as you face the table.
    const right = new THREE.Vector3().crossVectors(toViewer.clone().negate(), new THREE.Vector3(0, 1, 0)).normalize();
    const side = rel.dot(right) < -0.15 * radius ? -1 : 1;
    const row = playedSlotsFor(Math.max(onTable, 1));
    const halfRow = Math.max(...row.map((slot) => Math.abs(slot.position.clone().sub(centre).dot(right))));
    const base = playedSlotsFor(1)[0] ?? playedSlots[0]!;
    const cardWidth = factory.length * 0.75 * base.scale.z;
    const raisedY = from.position.y + OPPONENT_PLAYS.liftLengths * factory.length * from.scale.z;
    return centre
      .clone()
      .addScaledVector(right, side * (halfRow + cardWidth * PLAYED_CARDS.passClearanceCards))
      .setY((raisedY + base.position.y) / 2);
  };
  const trumpSlot = layout.trump;
  // The card just played, held out in front of the others at the one-card size
  // until `until` (PLAYED_CARDS.showcase*), while the rest keep their places.
  let showcase: { key: string; until: number } | null = null;
  let showcaseOn = true;
  let settle: { startedAt: number; from: Map<string, Placement> } | null = null;
  const showcaseSlotFor = (): Placement => {
    const base = playedSlotsFor(1)[0] ?? playedSlots[0]!;
    // On the line from where the first card lands straight towards the camera.
    const toCamera = handPivot.clone().sub(base.position);
    if (toCamera.lengthSq() < 1e-12) return base;
    const worldScale = environment.getWorldScale(new THREE.Vector3()).x || 1;
    return {
      position: base.position.clone().addScaledVector(toCamera.normalize(), PLAYED_CARDS.showcaseTowardViewerMetres / worldScale),
      quaternion: base.quaternion,
      scale: base.scale,
    };
  };
  const showcased = () => (showcase && trickOrder.includes(showcase.key) ? showcase.key : null);
  const up = new THREE.Vector3(0, 1, 0).transformDirection(environment.matrixWorld.clone().invert());
  const liftFor = (slot: Placement) => CARD_HANDLING.raiseLengths * factory.length * slot.scale.z;

  const cards = new Map<string, TableCard>();
  let handOrder: string[] = [];
  let trickOrder: string[] = [];
  // The trick's cards by the place each is shown in: the order played, until a
  // Roles power swaps two (see setTrick's byOwner).
  let trickPlaces: string[] = [];
  let trickRaised = new Set<string>();
  // A swap waiting for the card just played to land: the places after it, and
  // when it starts.
  let swapWaiting: { places: string[]; at: number } | null = null;
  let swapWaiters: (() => void)[] = [];
  const swapping = () =>
    !!swapWaiting || [...cards.values()].some((entry) => entry.swap && !suppressed.has(entry.key));
  // The card played and waiting for the server; while held (a Roles choice
  // still open, e.g. a Gambler's bet) it waits without a limit.
  let justPlayed: string | null = null;
  let pending: { key: string; since: number; held?: boolean } | null = null;
  let hovered: string | null = null;
  let leading: string | null = null;
  let held = new Set<string>();
  let trumpHeld = false;
  const suppressed = new Set<string>();
  let trumpSuppressed = false;
  let clock = 0;
  let warnedOverflow = false;

  // One material for every leader's ring, made from the first outline's
  // geometry, which all cards share.
  let leadingMaterial: THREE.ShaderMaterial | null = null;
  const applyOutlineStyle = (entry: TableCard, leader: boolean) => {
    const { outline, outlineBase } = entry;
    if (!leader) {
      outline.material = outlineBase.material;
      outline.scale.copy(outlineBase.scale);
      return;
    }
    leadingMaterial ??= createLeadingOutlineMaterial(outline.geometry);
    setLeadingOutlineTime(leadingMaterial, performance.now() / 1000);
    outline.material = leadingMaterial;
    const m = CARD_HANDLING.leadingOutlineWidthMultiplier;
    outline.scale.set(
      1 + (outlineBase.scale.x - 1) * m,
      outlineBase.scale.y,
      1 + (outlineBase.scale.z - 1) * m,
    );
  };

  const ensure = (card: Card): TableCard => {
    const key = cardKey(card);
    const existing = cards.get(key);
    if (existing) return existing;

    const { object, outline } = factory.build(`table-card-${key}`, cardTexture(card), undefined, {
      unsmoothed: true,
    });
    object.userData.cardKey = key;
    const entry: TableCard = {
      key,
      object,
      outline,
      outlineBase: { material: outline.material, scale: outline.scale.clone() },
      raised: false,
      drag: null,
      placed: false,
      flight: null,
      swap: null,
    };
    cards.set(key, entry);
    return entry;
  };

  let trump: {
    object: THREE.Object3D;
    face: THREE.MeshBasicMaterial | null;
    // Shown only when the turned-up card is a Wizard or a Jester, carrying the
    // trump colour its own face cannot.
    outline: THREE.Mesh;
    card: string | null;
    color: string | null;
  } | null = null;

  // Another player's card: up out of their hand, then over to its slot while
  // turning face up. Returns false once it has arrived.
  const flyFromHand = (entry: TableCard, slot: Placement): boolean => {
    const flight = entry.flight;
    if (!flight) return false;
    const lift = Math.max(paced(OPPONENT_PLAYS.liftSeconds), 1e-6);
    const travel = Math.max(paced(OPPONENT_PLAYS.travelSeconds), 1e-6);
    const t = clock - flight.startedAt;
    const raised = flight.from.position
      .clone()
      .addScaledVector(up, OPPONENT_PLAYS.liftLengths * factory.length * flight.from.scale.z);

    if (t < lift) {
      entry.object.position.lerpVectors(flight.from.position, raised, smoother(t / lift));
      entry.object.quaternion.copy(flight.from.quaternion);
      return true;
    }
    if (t < lift + travel) {
      const k = smoother((t - lift) / travel);
      if (flight.via) {
        // Passes through the via point at the half way: a quadratic curve whose
        // control point is chosen to put it there.
        const control = flight.via.clone().multiplyScalar(2).addScaledVector(raised, -0.5).addScaledVector(slot.position, -0.5);
        const a = 1 - k;
        entry.object.position
          .copy(raised)
          .multiplyScalar(a * a)
          .addScaledVector(control, 2 * a * k)
          .addScaledVector(slot.position, k * k);
      } else {
        entry.object.position.lerpVectors(raised, slot.position, k);
      }
      entry.object.quaternion.slerpQuaternions(flight.from.quaternion, slot.quaternion, k);
      entry.object.scale.copy(slot.scale);
      return true;
    }
    entry.flight = null;
    applyPlacement(entry.object, slot);
    return false;
  };

  // The trick as last set, so a card flies from the hand only once.
  let trickOrderShown = new Set<string>();

  let swapHeld = new Set<string>();
  const visibleHand = () =>
    handOrder.filter((key) => key !== pending?.key && !held.has(key) && !swapHeld.has(key));

  // A hand card's slot: centred for the whole hand, cards still being dealt
  // included, so each lands where it stays and nothing shifts mid-deal.
  // Your hand rides with the camera: its slots are turned by handYaw about
  // handPivot (environment space), which is how far the camera has turned.
  let handYaw = 0;
  const handPivot = new THREE.Vector3();
  const handTurn = new THREE.Quaternion();
  const turnAbout = (position: THREE.Vector3, by: number) =>
    position.sub(handPivot).applyAxisAngle(up, by).add(handPivot);

  const handSlotFor = (key: string): Placement | undefined => {
    const hand = handOrder.filter((candidate) => candidate !== pending?.key);
    const slot = centredSlots(handSlots, hand.length)[hand.indexOf(key)];
    if (!slot || handYaw === 0) return slot;
    handTurn.setFromAxisAngle(up, handYaw);
    return {
      position: turnAbout(slot.position.clone(), handYaw),
      quaternion: handTurn.clone().multiply(slot.quaternion),
      scale: slot.scale,
    };
  };

  const targetOf = (entry: TableCard): { slot: Placement; lift: number } | null => {
    if (visibleHand().includes(entry.key)) {
      const slot = handSlotFor(entry.key);
      if (!slot) return null;
      if (!entry.raised) return { slot, lift: 0 };
      // A raised card also grows to be read; the scale eases with the rest.
      const raised = { ...slot, scale: slot.scale.clone().multiplyScalar(CARD_HANDLING.raisedScale) };
      return { slot: raised, lift: liftFor(slot) };
    }
    // A card being played counts as in play already, so the others settle into their new size as it arrives.
    // The newest card is showcased first, and the others do not make room yet.
    const arriving = pending && !trickOrder.includes(pending.key) ? 1 : 0;
    const holding = showcased();
    const showcasing = holding !== null || (showcaseOn && arriving === 1 && trickOrder.length > 0);
    if (showcasing && (holding === entry.key || pending?.key === entry.key)) {
      return { slot: showcaseSlotFor(), lift: 0 };
    }
    const inPlay = playedSlotsFor(trickOrder.length + arriving - (showcasing ? 1 : 0));
    if (pending?.key === entry.key) {
      const slot = inPlay[trickOrder.length];
      return slot ? { slot, lift: 0 } : null;
    }
    const slot = inPlay[trickPlaces.indexOf(entry.key)];
    return slot ? { slot, lift: trickRaised.has(entry.key) ? liftFor(slot) : 0 } : null;
  };

  // A swapped card's move into its new place; false once it has arrived.
  const swapInTrick = (entry: TableCard, slot: Placement): boolean => {
    const swap = entry.swap;
    if (!swap) return false;
    const now = swapPlacement(swap.from, slot, clock - swap.startedAt, swap.high, up, factory.length);
    if (now) {
      applyPlacement(entry.object, now);
      return true;
    }
    entry.swap = null;
    applyPlacement(entry.object, slot);
    return false;
  };

  // Starts the waiting swap: every card whose place changes moves, the first
  // on the higher path.
  const startSwap = () => {
    if (!swapWaiting) return;
    let high = true;
    trickPlaces.forEach((key, index) => {
      if (swapWaiting!.places[index] === key) return;
      const entry = cards.get(key);
      if (!entry) return;
      entry.flight = null;
      entry.swap = {
        from: { position: entry.object.position.clone(), quaternion: entry.object.quaternion.clone(), scale: entry.object.scale.clone() },
        startedAt: clock,
        high,
      };
      high = !high;
    });
    trickPlaces = swapWaiting.places;
    swapWaiting = null;
  };

  return {
    setHand(cardsInHand) {
      const byKey = new Map(cardsInHand.map((card) => [cardKey(card), card]));
      const kept = handOrder.filter((key) => byKey.has(key));
      const added = [...byKey.keys()].filter((key) => !kept.includes(key));
      handOrder = [...kept, ...added];

      if (handOrder.length > handSlots.length && !warnedOverflow) {
        warnedOverflow = true;
        console.warn(`[cards] ${handOrder.length} cards in hand but only ${handSlots.length} slots`);
      }

      for (const card of byKey.values()) ensure(card);
      for (const entry of cards.values()) {
        if (byKey.has(entry.key)) continue;
        entry.raised = false;
        entry.drag = null;
      }
      // A card that has left the hand has been played.
      if (pending && !byKey.has(pending.key)) {
        // The hand update can come before the trick's: remember whose play it was.
        justPlayed = pending.key;
        pending = null;
      }
      if (hovered && !byKey.has(hovered)) hovered = null;
    },

    setPlayerCount(count) {
      const wanted = Math.max(1, Math.min(Math.round(count), playedSlots.length));
      if (wanted === playerCount) return;
      playerCount = wanted;
      inUse = centredPlayedSlots(playerCount);
      scaledPlayed.clear();
    },

    setTrump(card, trumpSuit) {
      if (!trumpSlot) return;
      if (!card) {
        trumpSuppressed = false;
        if (trump) {
          trump.object.visible = false;
          trump.card = null;
          trump.color = null;
        }
        return;
      }

      const texture = cardTexture(card);
      if (!trump) {
        const built = factory.build("trump-card-face", texture, {
          widthMultiplier: CARD_HANDLING.trumpOutlineWidthMultiplier,
          ownMaterial: true,
        }, { unsmoothed: true });
        applyPlacement(built.object, trumpSlot);
        trump = {
          object: built.object,
          face: built.face,
          outline: built.outline,
          card: null,
          color: null,
        };
      }
      if (trump.face) trump.face.map = texture;
      if (trump.card !== cardKey(card)) trumpSuppressed = false;
      trump.object.visible = !trumpHeld && !trumpSuppressed;
      trump.card = cardKey(card);
      trump.color = trumpColor(trumpSuit);

      // A Wizard or Jester turned up for trump shows no suit of its own: a
      // Wizard means the round's first player picks one, a Jester means there
      // is none. Either way the card alone cannot say what the trump is, so it
      // is ringed in the trump colour - the chosen suit's, or the no-trump
      // grey while a Wizard is still being decided. An ordinary trump card
      // already shows its suit on its face and needs no ring.
      const needsRing = isWizard(card) || isJester(card);
      trump.outline.visible = needsRing;
      if (needsRing) {
        (trump.outline.material as THREE.MeshBasicMaterial).color.set(trump.color);
      }
    },

    setTrick(cardsPlayed, origins, flyFromHand, byOwner) {
      const previousPlaces = trickPlaces;
      const wasPending = pending?.key ?? justPlayed;
      justPlayed = null;
      trickOrder = cardsPlayed.map(cardKey);
      for (const key of [...suppressed]) {
        if (!trickOrder.includes(key)) suppressed.delete(key);
      }
      for (const card of cardsPlayed) {
        const entry = ensure(card);
        const inHand = flyFromHand?.has(entry.key) && entry.placed && !entry.flight && !trickOrderShown.has(entry.key);
        const from = inHand
          ? {
              position: entry.object.position.clone(),
              quaternion: entry.object.quaternion.clone(),
              scale: entry.object.scale.clone(),
            }
          : origins?.get(entry.key);
        if (from && (!entry.placed || inHand)) {
          applyPlacement(entry.object, from);
          entry.flight = { from, startedAt: clock, via: inHand ? null : viaFor(from, trickOrder.length - 1) };
          entry.placed = true;
          onLeavesHand?.();
        }
      }
      if (pending && trickOrder.includes(pending.key)) pending = null;

      // The newest card of a trick with others in it: a play seen as it happens
      // (not a table opened mid-trick) is showcased once it has landed.
      const newest = trickOrder[trickOrder.length - 1];
      const entryNew = newest !== undefined ? cards.get(newest) : undefined;
      if (showcaseOn && newest !== undefined && trickOrder.length > 1 && !trickOrderShown.has(newest) && showcase?.key !== newest) {
        const seen = wasPending === newest || !!entryNew?.flight;
        if (seen) {
          const flight = entryNew?.flight;
          const lands = flight
            ? flight.startedAt + paced(OPPONENT_PLAYS.liftSeconds) + paced(OPPONENT_PLAYS.travelSeconds)
            : clock;
          showcase = { key: newest, until: lands + unhurried(PLAYED_CARDS.showcaseHoldSeconds) };
        }
      }
      if (trickOrder.length < 2) showcase = null;
      trickOrderShown = new Set(trickOrder);

      // Cards already on the table keep their places for now, and a new one
      // lands in its own turn's place; if the owners say otherwise, the cards
      // trade places once the newest has landed.
      const owned = (byOwner ?? cardsPlayed).map(cardKey);
      const shown = trickOrder.map((key, index) => previousPlaces[index] ?? key);
      const sameCards = shown.length === new Set(shown).size && shown.every((key) => trickOrder.includes(key));
      const settled = sameCards ? shown : trickOrder;
      trickPlaces = settled;
      const waiting = swapWaiting;
      swapWaiting = null;
      if (owned.join() !== settled.join()) {
        // When the cards just played have landed: one from another hand at
        // the end of its flight, your own once it has glided into place.
        const landing = trickOrder
          .filter((key) => !previousPlaces.includes(key))
          .map((key) => {
            const flight = cards.get(key)?.flight;
            return flight
              ? flight.startedAt + paced(OPPONENT_PLAYS.liftSeconds) + paced(OPPONENT_PLAYS.travelSeconds)
              : clock + paced(OPPONENT_PLAYS.travelSeconds);
          });
        const lands = Math.max(clock, ...landing, showcase?.until ?? 0);
        // A repeat of the same state keeps the swap's start where it was.
        const at = waiting?.places.join() === owned.join() ? waiting.at : lands + unhurried(TRICK_SWAP.pauseSeconds);
        swapWaiting = { places: owned, at };
      }
    },

    setHandFrame(yaw, pivot) {
      // Cards being dealt fly to unturned slots, so the hand waits for them.
      const wanted = held.size > 0 ? 0 : yaw;
      handPivot.copy(environment.worldToLocal(pivot.clone()));
      const by = wanted - handYaw;
      if (by !== 0) {
        handTurn.setFromAxisAngle(up, by);
        // Cards at rest in the hand move with the camera; ones being dragged
        // or lifted by the easing keep following their own target.
        for (const key of visibleHand()) {
          const entry = cards.get(key);
          if (!entry || !entry.placed || entry.drag) continue;
          turnAbout(entry.object.position, by);
          entry.object.quaternion.premultiply(handTurn);
        }
      }
      handYaw = wanted;
    },

    update(deltaSeconds) {
      clock += deltaSeconds;
      if (pending && !pending.held && clock - pending.since > CARD_HANDLING.pendingPlaySeconds) {
        console.warn(`[cards] no answer to playing ${pending.key}; back to the hand`);
        pending = null;
      }

      if (showcase && clock >= showcase.until) {
        // The showcase is over: every card in the trick eases from where it is
        // to its place, so the room made for the new one opens softly.
        showcase = null;
        settle = { startedAt: clock, from: new Map() };
        for (const key of trickOrder) {
          const object = cards.get(key)?.object;
          if (object) {
            settle.from.set(key, {
              position: object.position.clone(),
              quaternion: object.quaternion.clone(),
              scale: object.scale.clone(),
            });
          }
        }
      }
      if (settle && clock - settle.startedAt >= paced(PLAYED_CARDS.showcaseSettleSeconds)) settle = null;
      if (swapWaiting && clock >= swapWaiting.at) startSwap();

      const follow = 1 - Math.exp(-CARD_HANDLING.followSpeed * deltaSeconds);
      for (const entry of cards.values()) {
        const target = targetOf(entry);
        if (!target) {
          entry.object.visible = false;
          entry.placed = false;
          entry.flight = null;
          entry.swap = null;
          continue;
        }

        if (suppressed.has(entry.key)) {
          entry.object.visible = false;
          continue;
        }

        if (flyFromHand(entry, target.slot)) {
          entry.object.visible = true;
          entry.outline.visible = false;
          continue;
        }

        if (swapInTrick(entry, target.slot)) {
          entry.object.visible = true;
          continue;
        }

        const destination =
          entry.drag ?? target.slot.position.clone().addScaledVector(up, target.lift);

        if (!entry.placed) {
          // First appearance: drop in from just above where it belongs.
          entry.object.position.copy(destination).addScaledVector(up, factory.length * 0.5);
          entry.object.quaternion.copy(target.slot.quaternion);
          entry.object.scale.copy(target.slot.scale);
          entry.placed = true;
        }

        const start = settle?.from.get(entry.key);
        const gentle = showcased() === entry.key || (showcaseOn && pending?.key === entry.key);
        if (settle && start && !entry.drag) {
          const k = smoother((clock - settle.startedAt) / Math.max(paced(PLAYED_CARDS.showcaseSettleSeconds), 1e-6));
          entry.object.position.lerpVectors(start.position, destination, k);
          entry.object.quaternion.slerpQuaternions(start.quaternion, target.slot.quaternion, k);
          entry.object.scale.lerpVectors(start.scale, target.slot.scale, k);
        } else if (gentle) {
          const soft = 1 - Math.exp(-PLAYED_CARDS.showcaseFollowSpeed * deltaSeconds);
          entry.object.position.lerp(destination, soft);
          entry.object.quaternion.slerp(target.slot.quaternion, soft);
          entry.object.scale.lerp(target.slot.scale, soft);
        } else {
          entry.object.position.lerp(destination, follow);
          entry.object.quaternion.slerp(target.slot.quaternion, follow);
          entry.object.scale.lerp(target.slot.scale, follow);
        }
        // Scale eases with the rest. Your own card moves through here rather
        // than flyFromHand, so without this it keeps the hand slot's size all
        // the way to the played slot - invisible while the two matched, plain
        // as soon as they differ.
        entry.object.visible = true;
        const pointed = hovered === entry.key || entry.drag !== null;
        const isLeading = leading === entry.key && trickOrder.includes(entry.key);
        entry.outline.visible = pointed || isLeading;
        // The leader gets the thick, turning gold ring; pointing at a card
        // keeps the plain hover outline.
        applyOutlineStyle(entry, isLeading && !pointed);
      }

      // A finished swap lets whatever waits on it go on (the trick's gather).
      if (swapWaiters.length > 0 && !swapping()) {
        const waiters = swapWaiters;
        swapWaiters = [];
        waiters.forEach((done) => done());
      }
    },

    handOrder: () => [...handOrder],

    holdForDeal(keys) {
      held = new Set(keys);
      for (const key of keys) {
        const entry = cards.get(key);
        if (!entry) continue;
        entry.raised = false;
        entry.drag = null;
      }
    },

    releaseDealt(key) {
      if (!held.delete(key)) return;
      const entry = cards.get(key);
      const slot = handSlotFor(key);
      if (!entry || !slot) return;
      // Appear exactly where the dealt card came to rest: no drop-in.
      applyPlacement(entry.object, slot);
      entry.placed = true;
      entry.object.visible = true;
    },

    holdForSwap(keys) {
      swapHeld = new Set(keys);
    },

    releaseSwapped(key) {
      if (!swapHeld.delete(key)) return;
      const entry = cards.get(key);
      const slot = handSlotFor(key);
      if (!entry || !slot) return;
      applyPlacement(entry.object, slot);
      entry.placed = true;
      entry.object.visible = true;
    },

    placementOf(key) {
      const object = cards.get(key)?.object;
      if (!object?.visible) return null;
      return { position: object.position.clone(), quaternion: object.quaternion.clone(), scale: object.scale.clone() };
    },

    frameSlots(count) {
      return centredSlots(handSlots, count).map((slot) => {
        if (handYaw === 0) return { position: slot.position.clone(), quaternion: slot.quaternion.clone(), scale: slot.scale.clone() };
        return {
          position: turnAbout(slot.position.clone(), handYaw),
          quaternion: new THREE.Quaternion().setFromAxisAngle(up, handYaw).multiply(slot.quaternion),
          scale: slot.scale.clone(),
        };
      });
    },

    holdTrump(isHeld) {
      trumpHeld = isHeld;
      if (isHeld) trumpSuppressed = false;
      if (trump?.card) trump.object.visible = !isHeld && !trumpSuppressed;
    },

    cardObject(key) {
      return cards.get(key)?.object ?? null;
    },

    trickCardObjects() {
      return trickOrder.flatMap((key) => {
        const object = cards.get(key)?.object;
        return object?.visible && !suppressed.has(key) ? [{ key, object }] : [];
      });
    },

    setLeading(key) {
      leading = key;
    },

    trumpCardObject() {
      return trump?.card && trump.object.visible ? trump.object : null;
    },

    suppressTrick(keys) {
      for (const key of keys) {
        suppressed.add(key);
        const object = cards.get(key)?.object;
        if (object) object.visible = false;
      }
    },

    suppressTrump() {
      trumpSuppressed = true;
      if (trump) trump.object.visible = false;
    },

    cardAt(raycaster) {
      const candidates = visibleHand()
        .map((key) => cards.get(key)?.object)
        .filter((object): object is THREE.Object3D => !!object?.visible);
      const hit = raycaster.intersectObjects(candidates, true)[0];
      for (let object: THREE.Object3D | null = hit?.object ?? null; object; object = object.parent) {
        if (typeof object.userData.cardKey === "string") return object.userData.cardKey;
      }
      return null;
    },

    setHovered(key) {
      hovered = key;
    },

    trickCardAt(raycaster, keys) {
      const candidates = trickOrder
        .filter((key) => keys.has(key))
        .map((key) => cards.get(key)?.object)
        .filter((object): object is THREE.Object3D => !!object?.visible);
      const hit = raycaster.intersectObjects(candidates, true)[0];
      for (let object: THREE.Object3D | null = hit?.object ?? null; object; object = object.parent) {
        if (typeof object.userData.cardKey === "string") return object.userData.cardKey;
      }
      return null;
    },

    setTrickRaised(keys) {
      trickRaised = new Set(keys);
    },

    pendingCardObject() {
      return pending ? (cards.get(pending.key)?.object ?? null) : null;
    },

    toggleRaised(key) {
      const entry = cards.get(key);
      if (!entry) return;
      const raise = !entry.raised;
      // One card is read at a time.
      for (const other of cards.values()) other.raised = false;
      entry.raised = raise;
    },

    setShowcase(on) {
      showcaseOn = on;
      if (!on) showcase = null;
    },

    whenSwapsDone(done) {
      if (swapping()) swapWaiters.push(done);
      else done();
    },

    selectedKey() {
      const shown = visibleHand();
      if (hovered && shown.includes(hovered)) return hovered;
      return shown.find((key) => cards.get(key)?.raised) ?? null;
    },

    setRaised(key, raised) {
      const entry = cards.get(key);
      if (!entry) return;
      for (const other of cards.values()) other.raised = false;
      entry.raised = raised;
    },

    positionOf(key) {
      return cards.get(key)?.object.getWorldPosition(new THREE.Vector3()) ?? null;
    },

    startDrag(key) {
      const entry = cards.get(key);
      if (entry) entry.drag = entry.object.position.clone();
    },

    dragTo(key, world) {
      const entry = cards.get(key);
      if (entry) entry.drag = environment.worldToLocal(world.clone());
    },

    endDrag(key) {
      const entry = cards.get(key);
      if (!entry) return;
      entry.drag = null;
      entry.raised = false;
    },

    handTargets() {
      return visibleHand().flatMap((key) => {
        const slot = handSlotFor(key);
        if (!slot) return [];
        return [{
          key,
          home: environment.localToWorld(slot.position.clone()),
          raised: environment.localToWorld(
            slot.position.clone().addScaledVector(up, liftFor(slot)),
          ),
          playLine: environment.localToWorld(
            slot.position
              .clone()
              .addScaledVector(up, CARD_HANDLING.playLineLengths * factory.length * slot.scale.z),
          ),
        }];
      });
    },

    moveInHand(key, index) {
      const visible = visibleHand();
      const from = visible.indexOf(key);
      if (from === -1) return;
      const to = Math.max(0, Math.min(visible.length - 1, index));
      if (from === to) return;
      visible.splice(from, 1);
      visible.splice(to, 0, key);
      const hidden = handOrder.filter((other) => !visible.includes(other));
      handOrder = [...visible, ...hidden];
    },

    play(key) {
      const entry = cards.get(key);
      if (!entry || pending || !visibleHand().includes(key)) return false;
      if (trickOrder.length >= playedSlotsInUse().length) return false;
      entry.drag = null;
      entry.raised = false;
      if (hovered === key) hovered = null;
      pending = { key, since: clock };
      return true;
    },

    cancelPlay() {
      pending = null;
    },

    holdPlay(held) {
      if (pending) pending = { ...pending, held, since: clock };
    },

    confirmPlay() {
      if (!pending) return;
      const { key } = pending;
      trickOrder = [...trickOrder, key];
      handOrder = handOrder.filter((other) => other !== key);
      pending = null;
    },

    debugTrump() {
      return {
        visible: trump?.object.visible ?? false,
        card: trump?.card ?? null,
        color: trump?.color ?? null,
      };
    },

    debug() {
      const visible = visibleHand();
      return [...cards.values()].map((entry) => {
        const handIndex = visible.indexOf(entry.key);
        const trickIndex = trickOrder.indexOf(entry.key);
        const place =
          handIndex !== -1
            ? "hand"
            : held.has(entry.key)
              ? "dealing"
              : pending?.key === entry.key
                ? "pending"
                : trickIndex !== -1
                  ? "trick"
                  : "none";
        return {
          key: entry.key,
          place,
          index: place === "hand" ? handIndex : place === "pending" ? trickOrder.length : trickIndex,
          raised: entry.raised,
          dragging: entry.drag !== null,
          outline: entry.outline.visible,
          visible: entry.object.visible,
        };
      });
    },
  };
}
