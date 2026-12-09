import type { PublicWizardGameState } from "../../backend/src/game/wizard/models/wizardGame";

// Whether a card just played is showcased (held big in front of the trick
// before it settles; table-cards.ts, PLAYED_CARDS.showcase*). Only Sabotage
// ("Expanded") keeps it. Classic and Roles send the card straight to its place:
// in Roles swaps and picks follow plays quickly, and a card still on its way
// made them hard to follow.
export function showcasesPlays(state: Pick<PublicWizardGameState, "options"> | null | undefined): boolean {
  return state?.options?.mode === "sabotage";
}
