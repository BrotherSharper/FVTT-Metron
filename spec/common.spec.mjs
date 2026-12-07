// SPDX-FileCopyrightText: 2024 Ethaks <ethaks@pm.me>
//
// SPDX-License-Identifier: MIT

import { describe, it, expect, vi } from "vitest";
import { convertDistanceField } from "../src/module/documents/common.mjs";

describe("convertDistanceField", function () {
	it("should return an empty object if the field is already in the target system", function () {
		const field = { units: "ft", walk: 5 };
		expect(convertDistanceField(field, "imperial")).to.deep.equal({});
	});

	it("should throw an error if the unit cannot be recognised", function () {
		const field = { units: "foo", walk: 5 };
		expect(() => convertDistanceField(field, "imperial")).to.throw(Error);
	});

	it("should consider null/automatic to be feet and not convert to imperial", function () {
		const field = { walk: 5, units: null };
		expect(convertDistanceField(field, "imperial")).to.deep.equal({});
	});

	it("should consider null/automatic to be feet and convert to metric", function () {
		const field = { walk: 5, units: null };
		expect(convertDistanceField(field, "metric")).to.deep.equal({
			units: "m",
			walk: 1.5,
		});
	});

	it("should convert feet to meters", function () {
		const field = { walk: 5, units: "ft", run: 10 };
		expect(convertDistanceField(field, "metric")).to.deep.equal({
			units: "m",
			walk: 1.5,
			run: 3,
		});
	});

	it("should convert meters to feet", function () {
		const field = { walk: 1.5, units: "m" };
		expect(convertDistanceField(field, "imperial")).to.deep.equal({
			units: "ft",
			walk: 5,
		});
	});

	it("should not touch non-unit non-number fields", function () {
		const field = { walk: "foo", units: "ft" };
		expect(convertDistanceField(field, "metric")).to.deep.equal({
			units: "m",
		});
	});

	it("converts modern movement mappings, numeric strings and bonuses without changing multipliers", () => {
		const field = {
			units: "ft",
			speeds: { walk: "30", fly: "60", swim: "", climb: null, jump: 10 },
			bonus: "5",
			multiplier: 2,
			hover: true,
		};
		expect(convertDistanceField(field, "metric")).to.deep.equal({
			units: "m",
			speeds: { walk: "9", fly: "18", swim: "", climb: null, jump: 3 },
			bonus: "1.5",
		});
		expect(field.speeds.walk).to.equal("30");
	});

	it("scales movement formulas without evaluating their actor references", () => {
		expect(
			convertDistanceField(
				{
					units: "ft",
					speeds: { walk: "30 + @abilities.str.mod" },
					bonus: "max(5, 10)",
				},
				"metric",
			),
		).to.deep.equal({
			units: "m",
			speeds: { walk: "(30 + @abilities.str.mod) * 0.3" },
			bonus: "(max(5, 10)) * 0.3",
		});
	});

	it("reverses formula scaling without a rounded reciprocal conversion factor", () => {
		const metric = convertDistanceField(
			{
				units: "ft",
				speeds: { walk: "30 + @abilities.str.mod" },
			},
			"metric",
		);
		expect(convertDistanceField(metric, "imperial").speeds.walk).to.equal(
			"((30 + @abilities.str.mod) * 0.3) / 0.3",
		);
	});

	it("converts modern senses and preserves unset and zero ranges on a round trip", () => {
		const field = {
			units: "ft",
			ranges: { darkvision: 60, blindsight: 10, truesight: 0, tremorsense: null },
		};
		const metric = convertDistanceField(field, "metric");
		expect(metric).to.deep.equal({
			units: "m",
			ranges: { darkvision: 18, blindsight: 3, truesight: 0, tremorsense: null },
		});
		expect(convertDistanceField(metric, "metric")).to.deep.equal({});
		expect(convertDistanceField(metric, "imperial")).to.deep.equal(field);
	});

	it("uses the system's metric default for automatic units", () => {
		const defaultUnits = vi.fn(() => "m");
		game.dnd5e = { utils: { defaultUnits } };
		try {
			const field = { units: null, speeds: { walk: "9" } };
			expect(convertDistanceField(field, "metric")).to.deep.equal({});
			expect(convertDistanceField(field, "imperial")).to.deep.equal({
				units: "ft",
				speeds: { walk: "30" },
			});
			expect(defaultUnits).toHaveBeenCalledWith("length");
		} finally {
			delete game.dnd5e;
		}
	});
});
