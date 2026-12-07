// SPDX-FileCopyrightText: 2024 Ethaks <ethaks@pm.me>
//
// SPDX-License-Identifier: MIT

import { convertDistance, getOtherUnit, getUnitFromString, getUnitSystem } from "../utils.mjs";

/**
 * Converts the data for a given senses/movement field, returning an object
 * suitable for merging into the update data.
 *
 * @param {object} field - The field data
 * @param {UnitSystem} target - The target unit system
 * @returns {object} The converted data
 */
export function convertDistanceField(field, target) {
	if (!field) return {};
	const units = getUnitFromString(
		field.units ??
			game.dnd5e?.utils.defaultUnits("length") ??
			Object.keys(CONFIG.DND5E.movementUnits)[0].toLowerCase(),
	);
	if (!units) throw new Error(`Unknown distance unit: ${field.units}`);

	// No conversion required, field matches target system
	if (getUnitSystem(units) === target) return {};

	const updateData = {};
	updateData.units = getOtherUnit(units);
	const convertValue = (value) => {
		if (typeof value === "number") return convertDistance(value, units);
		if (typeof value !== "string" || !value.trim()) return value;
		if (Number.isFinite(Number(value))) return `${convertDistance(Number(value), units)}`;
		const imperial = getUnitSystem(units) === "imperial";
		const factor = convertDistance(1, imperial ? units : getOtherUnit(units));
		return `(${value}) ${imperial ? "*" : "/"} ${factor}`;
	};
	for (const key of ["speeds", "ranges"]) {
		if (field[key]) {
			updateData[key] = Object.fromEntries(
				Object.entries(field[key]).map(([name, value]) => [name, convertValue(value)]),
			);
		}
	}
	if (field.bonus) updateData.bonus = convertValue(field.bonus);
	// Keep supporting pre-6.0 flat fields without converting flags or multipliers.
	for (const key of [
		...Object.keys(CONFIG.DND5E.movementTypes ?? {}),
		...Object.keys(CONFIG.DND5E.senses ?? {}),
		"walk",
		"burrow",
		"climb",
		"fly",
		"swim",
		"run",
		"darkvision",
		"blindsight",
		"tremorsense",
		"truesight",
	]) {
		if (!field.speeds && !field.ranges && typeof field[key] === "number") {
			updateData[key] = convertValue(field[key]);
		}
	}
	return updateData;
}
