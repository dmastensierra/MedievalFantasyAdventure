/**
 * Characters for the tests, standing in for Foundry's Actor: the system's
 * real data models, with the character's items in a real Collection, so
 * derived data that reads the items (spell attacks) is prepared as in Foundry.
 *
 * Import Foundry's common code (common/server.mjs) before calling these.
 */

/**
 * Data models must have a data model as their parent, so the stand-in actor
 * is one, with no fields of its own. Its empty TYPES tells the system data it
 * is provided by no package.
 */
function testActorClass() {
  return class TestActor extends foundry.abstract.DataModel {
    static TYPES = [];
    static defineSchema() { return {}; }
  };
}

/** Apply "system.x.y" changes to an item or actor's system data, as a document update would. */
function applySystemChanges(model, changes) {
  const expanded = foundry.utils.expandObject(changes);
  if ( expanded.system ) model.updateSource(expanded.system);
}

/**
 * Build a character from a fixture: {name, system, items}.
 * @param {object} models
 * @param {typeof foundry.abstract.TypeDataModel} models.CharacterData
 * @param {Record<string, typeof foundry.abstract.TypeDataModel>} models.ITEM_MODELS
 * @param {{name?: string, system: object, items?: object[]}} fixture
 * @param {object} [changes]  system fields to replace
 * @returns {object}  the actor: id, name, img, system, items, update() recording each change in `updates`,
 *                    and updateEmbeddedDocuments() for its items
 */
export function makeCharacter({CharacterData, ITEM_MODELS}, fixture, changes={}) {
  const TestActor = testActorClass();
  const actor = new TestActor();
  const items = (fixture.items ?? []).map(data => {
    const item = {
      id: data._id, name: data.name, type: data.type, img: data.img, parent: actor, updates: [],
      system: new ITEM_MODELS[data.type](structuredClone(data.system)),
      async update(update) {
        this.updates.push(update);
        applySystemChanges(this.system, update);
        return this;
      }
    };
    return [item.id, item];
  });
  Object.assign(actor, {
    id: "testActor0000001",
    name: fixture.name ?? "Test character",
    img: "icons/svg/mystery-man.svg",
    items: new foundry.utils.Collection(items),
    updates: [],
    async update(update) {
      this.updates.push(update);
      return this;
    },
    /** Each item's update is recorded on the item, as if it had been updated by itself. */
    async updateEmbeddedDocuments(type, updates) {
      return Promise.all(updates.map(({_id, ...update}) => this.items.get(_id).update(update)));
    }
  });
  actor.system = new CharacterData({...structuredClone(fixture.system), ...changes}, {parent: actor});
  actor.system.prepareDerivedData();
  return actor;
}
