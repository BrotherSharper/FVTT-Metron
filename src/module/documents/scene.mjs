// SPDX-FileCopyrightText: 2022 Ethaks <ethaks@pm.me>
//
// SPDX-License-Identifier: MIT

import {
	convertDistance,
	getConversionOptions,
	getOtherUnit,
	getUnitFromString,
	getUnitSystem,
	UNITS,
} from "../utils.mjs";
import { convertActorData } from "./actor.mjs";

/**
 * Creates an object containing data with which a scene can be updated to convert its data
 * to a specific unit system.
 *
 * @param {object} scene - A scene's data object
 * @param {ConversionOptions} [options] - Options for conversion
 * @returns {object} The update data
 */
export const convertSceneData = (scene, options = {}) => {
	const sceneUpdateData = {};
	const { target } = getConversionOptions(options);

	// Convert grid distance and units if necessary
	const units = getUnitFromString(scene.grid.units);
	const currentSystem = getUnitSystem(units);
	if (units && currentSystem !== target) {
		sceneUpdateData.grid = {
			units: getOtherUnit(units),
			distance: convertDistance(scene.grid.distance, units),
		};
	}

	const sceneTokens = Array.isArray(scene.tokens) ? scene.tokens : scene.tokens.contents;
	const tokens = sceneTokens.flatMap((token) => {
		const tokenData = "toObject" in token ? token.toObject() : token;
		const tokenActorData = convertTokenActorData(tokenData, { target }) ?? {};
		const tokenVisionData =
			convertTokenVisionData(tokenData, { target: target, current: units }) ?? {};
		const updateData = { ...tokenActorData, ...tokenVisionData };
		if (!foundry.utils.isEmpty(updateData)) {
			return [{ _id: tokenData._id, ...updateData }];
		} else {
			return [];
		}
	});

	const sceneLights = Array.isArray(scene.lights) ? scene.lights : scene.lights.contents;
	const lights = sceneLights.flatMap((light) => {
		const updateData = convertLightData(light, { target, current: units });
		if (!foundry.utils.isEmpty(updateData)) {
			return [{ _id: light._id, ...updateData }];
		} else {
			return [];
		}
	});

	return { ...sceneUpdateData, tokens, lights };
};

/**
 * Converts an unlinked token's synthetic actor using its base actor and delta.
 *
 *
 * @param {object} tokenData - A token's complete data object
 * @param {ConversionOptions} [options] - Options for conversion
 * @returns {{delta?: object}} A partial update object
 */
const convertTokenActorData = (tokenData, options = {}) => {
	if (!tokenData.actorId || tokenData.actorLink) return {};
	const baseActor = game.actors.get(tokenData.actorId);
	if (!baseActor)
		throw new Error(`Metron | Missing actor ${tokenData.actorId} for token ${tokenData._id}`);
	const delta = new foundry.documents.ActorDelta(tokenData.delta ?? {});
	const actor = foundry.documents.ActorDelta.applyDelta(delta, baseActor);
	if (!actor) throw new Error(`Metron | Unable to prepare actor for token ${tokenData._id}`);
	const actorUpdate = convertActorData(actor.toObject(), options);
	delete actorUpdate.prototypeToken;
	return { delta: actorUpdate };
};

/**
 * Converts a token's sight, detection modes and emitted light distances.
 *
 * @param {object} tokenData - A {@link TokenDocument} or its data object
 * @param {ConversionOptions} [options] - Options for conversion
 * @returns {object} A partial update object
 */
export const convertTokenVisionData = (tokenData, options = {}) => {
	const { target } = getConversionOptions(options);
	const current = options.current ?? UNITS.FEET;
	const currentUnitSystem = getUnitSystem(current);
	if (target === currentUnitSystem) return {};

	const updateData = {};
	if (tokenData.sight?.range) {
		updateData.sight = { range: convertDistance(tokenData.sight.range, current) };
	}
	const detectionModes = tokenData.detectionModes;
	if (Array.isArray(detectionModes)) {
		if (detectionModes.some((mode) => mode?.range > 0)) {
			updateData.detectionModes = detectionModes.map((mode) => ({
				...mode,
				range: mode.range > 0 ? convertDistance(mode.range, current) : mode.range,
			}));
		}
	} else if (detectionModes && typeof detectionModes === "object") {
		// V14 stores detection modes as an object keyed by mode ID.
		for (const [id, mode] of Object.entries(detectionModes)) {
			if (!(mode?.range > 0)) continue;
			updateData.detectionModes ??= {};
			updateData.detectionModes[id] = { range: convertDistance(mode.range, current) };
		}
	}
	for (const field of ["dim", "bright"]) {
		if (tokenData.light?.[field]) {
			updateData.light ??= {};
			updateData.light[field] = convertDistance(tokenData.light[field], current);
		}
	}
	return updateData;
};

/**
 * Converts a light's `dim` and `bright` values
 *
 * @param {AmbientLight | object} light
 * @param {ConversionOptions} [options]
 * @returns {{config?: object}} A partial update object
 */
const convertLightData = (light, options = {}) => {
	const lightData = "toObject" in light ? light.toObject() : light;
	const { target, current = UNITS.FEET } = options;
	const currentUnitSystem = getUnitSystem(current);
	if (target === currentUnitSystem) return {};
	const config = {};
	for (const field of ["dim", "bright"]) {
		if (lightData.config[field])
			config[field] = convertDistance(lightData.config[field], current);
	}
	return foundry.utils.isEmpty(config) ? {} : { config };
};

export const convertScene = async (scene, options) => {
	const updateData = convertSceneData(scene.toObject(), options);
	await scene.update(updateData);
};
