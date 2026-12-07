// SPDX-FileCopyrightText: 2026 Metron contributors
//
// SPDX-License-Identifier: MIT

import { afterEach, describe, expect, it, vi } from "vitest";
import { convertActor, convertActorData } from "../src/module/documents/actor.mjs";
import { convertItem, convertItemData } from "../src/module/documents/item.mjs";
import { convertSceneData, convertTokenVisionData } from "../src/module/documents/scene.mjs";
import { onSheetHeaderButtons } from "../src/module/sheets.mjs";
import { convertPack } from "../src/module/documents/packs.mjs";

afterEach(() => vi.unstubAllGlobals());

const creature = () => ({
	_id: "actor",
	type: "character",
	items: [],
	system: {
		attributes: {
			movement: { units: "ft", speeds: { walk: "30", fly: "" }, bonus: "5" },
			senses: { units: "ft", ranges: { darkvision: 60, blindsight: null } },
		},
	},
	prototypeToken: {
		sight: { range: 60 },
		detectionModes: [{ id: "seeInvisibility", enabled: true, range: 30 }],
		light: { dim: 20, bright: 10 },
	},
});

describe("actor and species conversion", () => {
	it("persists actor movement, darkvision and prototype ranges and is repeatable and reversible", async () => {
		const data = creature();
		const actor = {
			toObject: () => structuredClone(data),
			update: vi.fn(async (update) => foundry.utils.mergeObject(data, update)),
		};
		await convertActor(actor, { target: "metric" });
		expect(actor.update).toHaveBeenCalledOnce();
		expect(data.system.attributes.movement.speeds.walk).to.equal("9");
		expect(data.system.attributes.movement.bonus).to.equal("1.5");
		expect(data.system.attributes.senses.ranges.darkvision).to.equal(18);
		expect(data.prototypeToken.sight.range).to.equal(18);
		expect(data.prototypeToken.detectionModes[0].range).to.equal(9);
		expect(data.prototypeToken.light).to.deep.equal({ dim: 6, bright: 3 });
		const metric = structuredClone(data);
		await convertActor(actor, { target: "metric" });
		expect(data).to.deep.equal(metric);
		await convertActor(actor, { target: "imperial" });
		expect(data.system).to.deep.equal(creature().system);
		expect(data.prototypeToken).to.deep.equal(creature().prototypeToken);
	});

	it("converts species and actor overrides without filling in inherited values or mutating input", () => {
		const actor = creature();
		actor.items = [
			{
				_id: "species",
				type: "race",
				system: {
					movement: { units: "ft", speeds: { walk: "30" } },
					senses: { units: "ft", ranges: { darkvision: 60 } },
				},
			},
		];
		actor.system.details = { race: "species" };
		actor.system.attributes.movement = { units: null, speeds: { walk: "", fly: "60" } };
		actor.system.attributes.senses = {
			units: null,
			ranges: { darkvision: null, blindsight: 10 },
		};
		const original = structuredClone(actor);
		const update = convertActorData(actor, { target: "metric" });
		expect(update.items[0].system.movement).to.deep.equal({
			units: "m",
			speeds: { walk: "9" },
		});
		expect(update.items[0].system.senses.ranges.darkvision).to.equal(18);
		expect(update.system.attributes.movement).to.deep.equal({
			units: "m",
			speeds: { walk: "", fly: "18" },
		});
		expect(update.system.attributes.senses).to.deep.equal({
			units: "m",
			ranges: { darkvision: null, blindsight: 3 },
		});
		expect(update.prototypeToken.sight.range).to.equal(18);
		expect(actor).to.deep.equal(original);
	});

	it("handles actors without creature attributes, items or flags", () => {
		expect(convertActorData({ type: "group", system: {} })).to.deep.equal({ system: {} });
	});

	it("preserves item weight and range conversion with modern species data", () => {
		const update = convertItemData(
			{
				type: "weapon",
				system: {
					weight: { units: "lb", value: 2 },
					range: { units: "ft", value: 30, long: 60 },
				},
			},
			{ target: "metric" },
		);
		expect(update.system.weight).to.deep.equal({ units: "kg", value: 1 });
		expect(update.system.range).to.deep.equal({ units: "m", value: 9, long: 18 });
	});

	it("updates a container itself when content conversion is not requested", async () => {
		const item = {
			type: "container",
			toObject: () => ({ type: "container", system: { weight: { units: "lb", value: 2 } } }),
			update: vi.fn(),
		};
		await convertItem(item, { target: "metric" });
		expect(item.update).toHaveBeenCalledWith(
			expect.objectContaining({
				system: { weight: { units: "kg", value: 1 } },
			}),
		);
	});
});

describe("scene token conversion", () => {
	it("converts detection ranges while preserving unlimited sight, disabled modes and input data", () => {
		const token = {
			sight: { range: 0 },
			detectionModes: [
				{ id: "basicSight", enabled: true, range: -1 },
				{ id: "seeAll", enabled: false, range: 60 },
			],
		};
		const original = structuredClone(token);
		expect(convertTokenVisionData(token, { target: "metric", current: "ft" })).to.deep.equal({
			detectionModes: [
				{ id: "basicSight", enabled: true, range: -1 },
				{ id: "seeAll", enabled: false, range: 18 },
			],
		});
		expect(token).to.deep.equal(original);
		expect(convertTokenVisionData(token, { target: "imperial", current: "ft" })).to.deep.equal(
			{},
		);
	});

	it("converts V14 keyed detection modes, including an empty object", () => {
		const token = {
			sight: { range: 0 },
			detectionModes: {
				basicSight: { enabled: true, range: -1 },
				seeInvisibility: { enabled: true, range: 30 },
			},
		};
		expect(convertTokenVisionData(token, { target: "metric", current: "ft" })).to.deep.equal({
			detectionModes: { seeInvisibility: { range: 9 } },
		});
		expect(
			convertTokenVisionData({ sight: { range: 0 }, detectionModes: {} }, { target: "metric" }),
		).to.deep.equal({});
	});

	it("uses the full synthetic actor and writes modern delta updates without changing the base actor", () => {
		const baseData = creature();
		const baseActor = { toObject: () => structuredClone(baseData) };
		game.actors = new Map([["actor", baseActor]]);
		const applyDelta = vi.fn((delta, actor) => ({
			toObject: () => foundry.utils.mergeObject(actor.toObject(), delta.data),
		}));
		class ActorDelta {
			constructor(data) {
				this.data = data;
			}
			static applyDelta = applyDelta;
		}
		vi.stubGlobal("foundry", { ...foundry, documents: { ActorDelta } });
		const scene = {
			grid: { units: "ft", distance: 5 },
			tokens: [
				{
					_id: "token",
					actorId: "actor",
					actorLink: false,
					delta: { system: { attributes: { senses: { ranges: { darkvision: 120 } } } } },
					sight: { range: 120 },
				},
				{
					_id: "linked",
					actorId: "actor",
					actorLink: true,
					sight: { range: 60 },
				},
			],
			lights: [{ _id: "light", config: { dim: 30, bright: 15 } }],
		};
		const original = structuredClone(scene);
		const update = convertSceneData(scene, { target: "metric" });
		expect(applyDelta).toHaveBeenCalledOnce();
		expect(update.grid).to.deep.equal({ units: "m", distance: 1.5 });
		expect(update.tokens[0].delta.system.attributes.movement.speeds.walk).to.equal("9");
		expect(update.tokens[0].delta.system.attributes.senses.ranges.darkvision).to.equal(36);
		expect(update.tokens[0]).not.toHaveProperty("actorData");
		expect(update.tokens[0].delta).not.toHaveProperty("prototypeToken");
		expect(update.tokens[1]).not.toHaveProperty("delta");
		expect(update.lights[0].config).to.deep.equal({ dim: 9, bright: 4.5 });
		expect(scene).to.deep.equal(original);
		expect(baseData).to.deep.equal(creature());
	});
});

describe("compendium conversion", () => {
	it("persists modern actor conversions and restores the lock when conversion fails", async () => {
		const data = creature();
		const pack = {
			documentName: "Actor",
			locked: true,
			metadata: { id: "world.actors" },
			configure: vi.fn(async () => {}),
			migrate: vi.fn(async () => {}),
			getDocuments: async () => [{ id: data._id, toObject: () => structuredClone(data) }],
			documentClass: { updateDocuments: vi.fn(async () => {}) },
		};
		await convertPack(pack, { target: "metric" });
		const [updates, operation] = pack.documentClass.updateDocuments.mock.calls[0];
		expect(updates[0].system.attributes.senses.ranges.darkvision).to.equal(18);
		expect(operation).to.deep.equal({ pack: "world.actors" });
		expect(pack.configure).toHaveBeenLastCalledWith({ locked: true });
		data.system.attributes.senses.units = "unknown";
		await expect(convertPack(pack, { target: "metric" })).rejects.toThrow(
			"Unknown distance unit",
		);
		expect(pack.configure).toHaveBeenLastCalledWith({ locked: true });
		expect(pack.documentClass.updateDocuments).toHaveBeenCalledOnce();
	});
});

describe("modern sheet conversion control", () => {
	it("registers V14 scene context callbacks that persist scene conversions", async () => {
		const hooks = new Map();
		vi.stubGlobal("Hooks", {
			once: vi.fn(),
			on: (name, callback) => hooks.set(name, callback),
		});
		await import("../src/module/metron.mjs");
		const scene = {
			toObject: () => ({ grid: { units: "ft", distance: 5 }, tokens: [], lights: [] }),
			update: vi.fn(async () => {}),
		};
		game.scenes = new Map([["scene", scene]]);
		const entries = [];
		hooks.get("getSceneContextOptions")(null, entries);
		expect(entries[0].label).to.equal("METRON.Convert");
		await entries[0].onClick({}, { dataset: { entryId: "scene" } });
		expect(scene.update).toHaveBeenCalledWith({
			grid: { units: "m", distance: 1.5 },
			tokens: [],
			lights: [],
		});
		expect(hooks.has("getHeaderControlsJournalEntrySheet")).to.equal(true);
		const packEntries = [];
		hooks.get("getCompendiumContextOptions")(null, packEntries);
		expect(packEntries[0].onClick).toBeTypeOf("function");
	});

	it("converts through the V2 onClick handler and supports Shift-click reversal", async () => {
		vi.stubGlobal("CONST", { DOCUMENT_OWNERSHIP_LEVELS: { OWNER: 3 } });
		game.settings = { get: () => "metric" };
		try {
			const document = {
				documentName: "Actor",
				toObject: creature,
				update: vi.fn(async () => {}),
			};
			const sheet = { document, isEditable: true, render: vi.fn() };
			const controls = [];
			onSheetHeaderButtons(sheet, controls);
			await controls[0].onClick({ shiftKey: false });
			expect(
				document.update.mock.calls[0][0].system.attributes.senses.ranges.darkvision,
			).to.equal(18);
			await controls[0].onClick({ shiftKey: true });
			expect(document.update.mock.calls[1][0].system.attributes).toBeUndefined();
			expect(sheet.render).toHaveBeenCalledTimes(2);
		} finally {
			delete game.settings;
		}
	});
});
