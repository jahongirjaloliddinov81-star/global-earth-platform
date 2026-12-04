import type { Language } from "./text";
import places from "./ru-places.json"; // written by scripts/build-geo.mjs from Natural Earth's Russian names
import text from "./ru.json";

const SIDES: [string, string, string][] = [["northeast", "к северо-востоку", "северо-восточное"], ["northwest", "к северо-западу", "северо-западное"], ["southeast", "к юго-востоку", "юго-восточное"], ["southwest", "к юго-западу", "юго-западное"], ["north", "к северу", "северное"], ["south", "к югу", "южное"], ["east", "к востоку", "восточное"], ["west", "к западу", "западное"]];

const ru: Language = {
  text, places: { ...places, Nile: "Нил", Himalayas: "Гималаи", Antarctica: "Антарктида", Alaska: "Аляска", California: "Калифорния", Hawaii: "Гавайи", CA: "Калифорния", "Siachen Glacier": "ледник Сиачен", Somaliland: "Сомалиленд", "Northern Cyprus": "Северный Кипр", "Macquarie Island": "остров Маккуори", "Easter Island": "остров Пасхи" },
  placePatterns: [["{a} Islands", "острова {a}"], ["{a} Island", "остров {a}"], ["Lake {a}", "озеро {a}"], ["{a} Volcano", "вулкан {a}"]],
  units: {
    "m/s": "м/с", ppm: "млн⁻¹", ppb: "млрд⁻¹", "km/h": "км/ч", mph: "миль/ч", kn: "уз", m: "м", km: "км", cm: "см", mm: "мм", "mm/h": "мм/ч", hPa: "гПа", "km²": "км²", "m³/s": "м³/с", "million km²": "млн км²", h: "ч", min: "мин", s: "с", "µg/m³": "мкг/м³", "W/m²": "Вт/м²", "J/kg": "Дж/кг", "km/s": "км/с", nT: "нТл",
    "grains/m³": "зёрен/м³", "protons/cm³": "протонов/см³", in: "дюйм.", "in/h": "дюйм./ч", ft: "фут.", mi: "миль", "mi²": "кв. миль", "ft³/s": "фут³/с", inHg: "дюйм. рт. ст.",
  },
  compass: ["С", "ССВ", "СВ", "ВСВ", "В", "ВЮВ", "ЮВ", "ЮЮВ", "Ю", "ЮЮЗ", "ЮЗ", "ЗЮЗ", "З", "ЗСЗ", "СЗ", "ССЗ"],
  compassShort: ["С", "ССВ", "СВ", "ВСВ", "В", "ВЮВ", "ЮВ", "ЮЮВ", "Ю", "ЮЮЗ", "ЮЗ", "ЗЮЗ", "З", "ЗСЗ", "СЗ", "ССЗ"],
  sides: ["с. ш.", "ю. ш.", "в. д.", "з. д."],
  patterns: [
    ["{n} km {d} of {a}", "{a}: {n} км к {d}"],
    ...SIDES.flatMap(([en, to, coast]): [string, string][] => [[`${en} of the {a}`, `{a}: ${to}`], [`${en} of {a}`, `{a}: ${to}`], [`near the ${en} coast of the {a}`, `{a}: ${coast} побережье`], [`near the ${en} coast of {a}`, `{a}: ${coast} побережье`], [`off the ${en} coast of the {a}`, `{a}: ${coast} побережье`], [`off the ${en} coast of {a}`, `{a}: ${coast} побережье`]]),
    ["near the coast of {a}", "{a}: у побережья"], ["off the coast of {a}", "{a}: у побережья"], ["{a} border region", "{a}: район границы"], ["{a} region", "{a}: район"],
    ["northern Mid-Atlantic Ridge", "север Срединно-Атлантического хребта"], ["southern Mid-Atlantic Ridge", "юг Срединно-Атлантического хребта"],
    ["northern {a}", "{a}: север"], ["southern {a}", "{a}: юг"], ["eastern {a}", "{a}: восток"], ["western {a}", "{a}: запад"], ["central {a}", "{a}: центр"],
    ["Forest fires in {a}", "Лесные пожары: {a}"], ["Flood in {a}", "Наводнение: {a}"], ["Floods in {a}", "Наводнения: {a}"], ["Drought in {a}", "Засуха: {a}"], ["Earthquake in {a}", "Землетрясение: {a}"], ["Eruption {a}", "Извержение: {a}"], ["Volcanic eruption in {a}", "Извержение вулкана: {a}"],
    ["Green impact for forestfire in {n} ha", "Площадь пожара {n} га, последствия слабые"], ["Orange impact for forestfire in {n} ha", "Площадь пожара {n} га, последствия умеренные"], ["Red impact for forestfire in {n} ha", "Площадь пожара {n} га, последствия тяжёлые"],
    ["{a} impact for agricultural drought in {n} km2", "Площадь засухи {n} км²"], ["Magnitude {n}M, Depth:{n2}km", "Магнитуда {n}, глубина {n2} км"], ["Magnitude {n}", "Магнитуда {n}"],
    ["{a} (maximum wind speed of {n} km/h)", "{a}, ветер до {n} км/ч"], ["Hurricane/Typhoon > {n} mph", "Ураган или тайфун"], ["Violent Storm", "Сильный шторм"],
    ["Tropical Cyclone {a}", "Тропический циклон {a}"], ["Post-tropical cyclone {a}", "Бывший тропический циклон {a}"], ["Potential tropical cyclone {a}", "Возможный тропический циклон {a}"], ["Subtropical storm {a}", "Субтропический шторм {a}"], ["Subtropical depression {a}", "Субтропическая депрессия {a}"], ["Tropical Storm {a}", "Тропический шторм {a}"], ["Tropical Depression {a}", "Тропическая депрессия {a}"], ["Super Typhoon {a}", "Супертайфун {a}"], ["Hurricane {a}", "Ураган {a}"], ["Typhoon {a}", "Тайфун {a}"],
    ["Iceberg {a}", "Айсберг {a}"], ["Prescribed Fire {a}", "Плановый пал: {a}"], ["Wildfire {a}", "Пожар: {a}"], ["{a} Wildfire", "Пожар: {a}"], ["{a} Wildfire, {b}", "Пожар: {a}, {b}"], ["{a} Volcano, {b}", "Вулкан {a}, {b}"], ["Landslide in {a}", "Оползень: {a}"],
    ["{n} acres", "{n} акр."], ["{n} NM^2", "{n} кв. мор. миль"], ["{n} kts", "{n} уз"], ["{n} kt sustained wind", "постоянный ветер {n} уз"], ["{n} hectare", "{n} га"],
    ["The data provider did not respond ({e}).", "Источник данных не ответил ({e})."], ["Could not connect", "нет соединения"], ["The server answered {n}.", "Ответ сервера: {n}."], ["the service answered {n}", "ответ службы: {n}"], ["the key was not accepted", "ключ не принят"], ["no key is set", "ключ не задан"],
    ["Forecast step +{n} h", "Шаг прогноза +{n} ч"], ["Strongest {n} of {n2} detections. Includes gas flares and volcanoes", "{n} самых сильных из {n2} обнаружений. Включая газовые факелы и вулканы"], ["{a} has no data for that time.", "{a}: нет данных на это время."], ["{a} starts on {b}.", "{a}: данные начинаются с {b}."], ["Not answering: {a}", "Не отвечает: {a}"],
    ["User already registered", "Учётная запись с этой почтой уже есть."], ["Password should be at least {n} characters.", "Пароль должен быть не короче {n} символов."], ["Unable to validate email address: invalid format", "Адрес почты написан неверно."], ["email rate limit exceeded", "Отправлено слишком много писем. Попробуйте позже."],
    ["{a}?", "{a}?"],
  ],
};
export default ru;
