import {
  FLAGS, callForMorale, evaluateInitiative, postInitiative, resolveCastings
} from "../dice/combat.mjs";

/**
 * MFA combats (12-encounters-and-combat.md, Order of Combat): everyone rolls
 * initiative again at the start of every round, groups roll together, spells
 * take effect their casting time after they are begun, and at the end of each
 * round a side that has lost enough checks morale.
 *
 * The Judge's client does the rolling and the bookkeeping: Foundry runs the
 * turn events (_onStartRound and the rest) for the active GM only.
 */
export default class MFACombat extends foundry.documents.Combat {
  /**
   * Begin the combat, rolling for anyone who has not rolled yet: the Judge
   * adds the combatants, and starting the combat rolls the first round
   * (FoundryScripts, Initiative Roller).
   * @inheritDoc
   */
  async startCombat() {
    if ( game.user.isGM && this.combatants.some(c => !Number.isFinite(c.initiative)) ) await this.rollAll();
    return super.startCombat();
  }

  /**
   * Roll initiative, one roll for each combatant or group, posted together.
   * @inheritDoc
   */
  async rollInitiative(ids, {formula=null, updateTurn=true, messageMode}={}) {
    ids = typeof ids === "string" ? [ids] : ids;
    const {updates, results} = await evaluateInitiative(this, ids, formula);
    if ( !updates.length ) return this;
    const updateOptions = {turnEvents: false};
    if ( !updateTurn ) updateOptions.combatTurn = this.turn;
    await this.updateEmbeddedDocuments("Combatant", updates, updateOptions);
    await postInitiative(this, results, {messageMode});
    return this;
  }

  /**
   * Advance to the next round, everyone rolling initiative for it. The rolls
   * and the new round go in one update, so the round starts with the
   * combatant who rolled highest. A player who ends the round's last turn
   * cannot change other combatants; the Judge's client rolls for them then.
   * @inheritDoc
   */
  async nextRound() {
    if ( !game.user.isGM || !this.combatants.size ) return super.nextRound();
    const round = this.round + 1;
    const {updates, results} = await evaluateInitiative(this, this.combatants.map(c => c.id));
    for ( const {_id, initiative} of updates ) this.combatants.get(_id).updateSource({initiative});
    const order = this.combatants.contents.sort(this._sortCombatants);
    let turn = 0;
    if ( this.settings.skipDefeated ) turn = Math.max(0, order.findIndex(c => !c.isDefeated));
    const updateData = {round, turn, combatants: this.combatants.toObject(), [`flags.${FLAGS}.initiativeRound`]: round};
    const updateOptions = {direction: 1, worldTime: {delta: this.getTimeDelta(this.round, this.turn, round, turn)}, diff: false};
    Hooks.callAll("combatRound", this, updateData, updateOptions);
    await this.update(updateData, updateOptions);
    await postInitiative(this, results, {round});
    return this;
  }

  /** @inheritDoc */
  async _onStartRound(context) {
    await super._onStartRound(context);
    if ( context.skipped || (context.round < 2) || (this.getFlag(FLAGS, "initiativeRound") === context.round) ) return;
    // The round was advanced by a player: roll for it now.
    const {updates, results} = await evaluateInitiative(this, this.combatants.map(c => c.id));
    await this.updateEmbeddedDocuments("Combatant", updates, {turnEvents: false, combatTurn: 0});
    await this.setFlag(FLAGS, "initiativeRound", context.round);
    await postInitiative(this, results, {round: context.round});
  }

  /** Spells take effect just after their count: before the next turn below it. @inheritDoc */
  async _onStartTurn(combatant, context) {
    await super._onStartTurn(combatant, context);
    await resolveCastings(this, {round: context.round, count: combatant.initiative});
  }

  /** At the end of a round: spells still to take effect in it do, then morale (Order of Combat, 3). @inheritDoc */
  async _onEndRound(context) {
    await super._onEndRound(context);
    await resolveCastings(this, {round: context.round, count: null});
    await callForMorale(this);
  }
}
