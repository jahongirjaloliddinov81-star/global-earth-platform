import { afterEach, describe, expect, it } from "vitest";
import { coordText, compassShort, compassText, apply, dateText, numText, place, tr, trAny, unitText } from "@/i18n/text";
import ru from "@/i18n/ru";
import uz from "@/i18n/uz";
import { collect } from "./i18n-keys";

const { keys, bare } = collect();
const vars = (s: string) => [...s.matchAll(/\{\w+\}/g)].map((m) => m[0]).sort().join(" ");

describe.each([["Uzbek", uz], ["Russian", ru]] as const)("%s", (_, l) => {
  it("has every sentence people can see", () => expect(keys.filter((k) => !Object.hasOwn(l.text, k))).toEqual([]));
  it("has no leftovers of sentences that are gone", () => expect(Object.keys(l.text).filter((k) => !keys.includes(k))).toEqual([]));
  it("keeps every number and name in its sentence", () => {
    for (const [k, v] of Object.entries(l.text)) expect(`${k}: ${vars(v)}`).toBe(`${k}: ${vars(k)}`);
    for (const [k, v] of l.patterns) for (const x of vars(v).split(" ").filter(Boolean)) expect(k).toContain(x);
  });
});
it("understands the same provider texts in both languages", () => {
  const names = (l: typeof uz) => new Set(l.patterns.map((p) => p[0]));
  expect([...names(ru)].filter((p) => !names(uz).has(p))).toEqual([]);
});
it("leaves no plain English text in the panels", () => expect(bare).toEqual([]));

describe("live data", () => {
  afterEach(() => apply("en", null));
  it("says earthquake places in Uzbek and Russian", () => {
    apply("uz", uz);
    expect(trAny("13 km ESE of Bagadó, Colombia")).toBe("Bagadó, Kolumbiya: 13 km janubi-sharqda");
    expect(trAny("south of the Kermadec Islands")).toBe("Kermadek orollari: janubda");
    expect(trAny("Tonga region")).toBe("Tonga hududi");
    apply("ru", ru);
    expect(trAny("13 km ESE of Bagadó, Colombia")).toBe("Bagadó, Колумбия: 13 км к ВЮВ");
  });
  it("says alerts and their size", () => {
    apply("uz", uz);
    expect(trAny("Forest fires in Côte d'Ivoire")).toContain("Oʻrmon yongʻinlari: ");
    expect(trAny("Green impact for forestfire in 13914 ha")).toBe("Yongʻin maydoni 13914 ga, taʼsiri past");
    expect(trAny("Tropical Storm (maximum wind speed of 83 km/h)")).toBe("Tropik boʻron, shamol 83 km/soat gacha");
    expect(trAny("The data provider did not respond (Timed out).")).toBe("Maʼlumot manbasi javob bermadi (Javob vaqti tugadi).");
  });
  it("names countries, seas and features", () => {
    apply("uz", uz);
    expect(place("Germany")).toBe("Germaniya");
    expect(place("Russian Federation", "RU")).toBe("Rossiya");
    expect(place("Indian Ocean Territories", "AU")).toBe("Indian Ocean Territories"); // not Australia
    expect(place("Caspian Sea")).toBe("Kaspiy dengizi");
    expect(place("Karakum Desert")).toBe("Karakum choʻli");
    expect(trAny("Chilanzar District, Tashkent, Uzbekistan")).toBe("Chilanzar tumani, Toshkent, Oʻzbekiston");
    expect(trAny("Samarkand Region, Uzbekistan")).toBe("Samarqand viloyati, Oʻzbekiston");
    expect(trAny("Republic of Uzbekistan")).toBe("Oʻzbekiston Respublikasi");
    apply("ru", ru);
    expect(place("Arctic Ocean")).toBe("Северный Ледовитый океан");
  });
  it("leaves what it does not know alone, and English untouched", () => {
    apply("uz", uz);
    expect(trAny("Bagadó")).toBe("Bagadó");
    expect(tr("constructor")).toBe("constructor");
    apply("en", null);
    expect(trAny("Forest fires in Brazil")).toBe("Forest fires in Brazil");
    expect([numText(1234.5, 1), compassText(45), unitText("m/s"), coordText(41.3, 69.2, 1)]).toEqual(["1,234.5", "NE", "m/s", "41.3° N, 69.2° E"]);
  });
  it("writes Uzbek dates and numbers itself, because browsers cannot", () => {
    apply("uz", uz);
    const t = "2026-12-06T13:05:00Z", o = { timeZone: "UTC" } as const;
    expect(dateText(t, { ...o, weekday: "short", day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" })).toBe("Yak, 6-dek 2026, 13:05");
    expect(dateText(t, { ...o, day: "numeric", month: "short" })).toBe("6-dek");
    expect(dateText(t, { ...o, month: "long" })).toBe("dekabr");
    expect(dateText(t, { ...o, month: "short", year: "numeric" })).toBe("dek 2026");
    expect(dateText(t, { ...o, year: "numeric" })).toBe("2026");
    expect(dateText(t, { ...o, hour: "2-digit", minute: "2-digit" })).toBe("13:05");
    expect([numText(12345.678, 1), numText(0.5, 0, 2), numText(-3)]).toEqual(["12\u00a0345,7", "0,5", "-3"]);
  });
  it("writes directions, units and coordinates", () => {
    apply("ru", ru);
    expect([compassText(350), compassShort(135), unitText("m/s"), coordText(-33.9, -18.4, 1)]).toEqual(["С", "ЮВ", "м/с", "33.9° ю. ш., 18.4° з. д."]);
    apply("uz", uz);
    expect([compassText(350), compassText(225), unitText("km/h")]).toEqual(["shimol", "janubi-gʻarb", "km/soat"]);
  });
});
