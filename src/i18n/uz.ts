import type { Language } from "./text";
import text from "./uz.json";
import cities from "./uz-cities.json";
import countries from "./uz-countries.json";
import places from "./uz-places.json";

const SIDES: [string, string][] = [["northeast", "shimoli-sharq"], ["northwest", "shimoli-gʻarb"], ["southeast", "janubi-sharq"], ["southwest", "janubi-gʻarb"], ["north", "shimol"], ["south", "janub"], ["east", "sharq"], ["west", "gʻarb"]];

const uz: Language = {
  text, places, countries, cities,
  dates: {
    months: ["yanvar", "fevral", "mart", "aprel", "may", "iyun", "iyul", "avgust", "sentabr", "oktabr", "noyabr", "dekabr"],
    short: ["yan", "fev", "mar", "apr", "may", "iyn", "iyl", "avg", "sen", "okt", "noy", "dek"],
    days: ["Yak", "Dush", "Sesh", "Chor", "Pay", "Jum", "Shan"],
  },
  placePatterns: [
    ["{a} Region", "{a} viloyati"], ["{a} region", "{a} viloyati"], ["{a} Province", "{a} viloyati"], ["{a} province", "{a} viloyati"], ["{a} District", "{a} tumani"], ["{a} district", "{a} tumani"], ["{a} Street", "{a} koʻchasi"], ["{a} street", "{a} koʻchasi"], ["{a} mahalla", "{a} mahallasi"],
    ["{a} Desert", "{a} choʻli"], ["{a} Sea", "{a} dengizi"], ["Sea of {a}", "{a} dengizi"], ["Gulf of {a}", "{a} qoʻltigʻi"], ["Bay of {a}", "{a} qoʻltigʻi"], ["{a} Bay", "{a} qoʻltigʻi"], ["{a} Gulf", "{a} qoʻltigʻi"], ["{a} Strait", "{a} boʻgʻozi"], ["Strait of {a}", "{a} boʻgʻozi"], ["{a} Channel", "{a} boʻgʻozi"],
    ["{a} Mountains", "{a} togʻlari"], ["{a} Mts.", "{a} togʻlari"], ["{a} Range", "{a} tizmasi"], ["{a} Ra.", "{a} tizmasi"], ["{a} Ranges", "{a} tizmalari"], ["{a} Hills", "{a} qirlari"], ["{a} Highlands", "{a} togʻligi"], ["{a} Upland", "{a} balandligi"], ["{a} Plateau", "{a} platosi"], ["{a} Plat.", "{a} platosi"], ["Plateau of {a}", "{a} platosi"],
    ["{a} Plain", "{a} tekisligi"], ["{a} Plains", "{a} tekisliklari"], ["{a} Lowland", "{a} pasttekisligi"], ["{a} Basin", "{a} havzasi"], ["{a} Valley", "{a} vodiysi"], ["{a} Depression", "{a} botigʻi"], ["{a} Steppe", "{a} dashti"], ["{a} Tundra", "{a} tundrasi"], ["{a} Delta", "{a} deltasi"], ["{a} Peninsula", "{a} yarim oroli"], ["{a} Coast", "{a} sohili"],
    ["{a} Islands", "{a} orollari"], ["{a} Is.", "{a} orollari"], ["{a} Island", "{a} oroli"], ["{a} I.", "{a} oroli"], ["{a} Archipelago", "{a} arxipelagi"], ["{a} Arch.", "{a} arxipelagi"], ["Cape {a}", "{a} burni"], ["Lake {a}", "{a} koʻli"], ["{a} Lake", "{a} koʻli"], ["{a} Reservoir", "{a} suv ombori"], ["{a} River", "{a} daryosi"], ["Mount {a}", "{a} togʻi"], ["Mt. {a}", "{a} togʻi"], ["{a} Glacier", "{a} muzligi"],
  ],
  units: { h: "soat", min: "daqiqa", cm: "sm", "km/h": "km/soat", mph: "mil/soat", kn: "uzel", in: "dyuym", "in/h": "dyuym/soat", ft: "fut", mi: "mil", "mi²": "mil²", "ft³/s": "fut³/s", "mm/h": "mm/soat", "million km²": "mln km²", "grains/m³": "dona/m³", "protons/cm³": "proton/sm³" },
  compass: ["shimol", "shimoli-sharq", "sharq", "janubi-sharq", "janub", "janubi-gʻarb", "gʻarb", "shimoli-gʻarb"],
  compassShort: ["Sh", "ShSh", "Shq", "JSh", "J", "JGʻ", "Gʻ", "ShGʻ"],
  sides: ["sh.k.", "j.k.", "shq.u.", "gʻ.u."],
  patterns: [
    // Earthquake places as USGS writes them
    ["{n} km {d} of {a}", "{a}: {n} km {d}da"],
    ...SIDES.flatMap(([en, own]): [string, string][] => [[`${en} of the {a}`, `{a}: ${own}da`], [`${en} of {a}`, `{a}: ${own}da`], [`near the ${en} coast of the {a}`, `{a}: ${own} sohili yaqinida`], [`near the ${en} coast of {a}`, `{a}: ${own} sohili yaqinida`], [`off the ${en} coast of the {a}`, `{a}: ${own} sohili oldida`], [`off the ${en} coast of {a}`, `{a}: ${own} sohili oldida`]]),
    ["near the coast of {a}", "{a}: sohil yaqinida"], ["off the coast of {a}", "{a}: sohil oldida"], ["{a} border region", "{a} chegara hududi"], ["{a} region", "{a} hududi"],
    ["northern {a}", "{a}ning shimoli"], ["southern {a}", "{a}ning janubi"], ["eastern {a}", "{a}ning sharqi"], ["western {a}", "{a}ning gʻarbi"], ["central {a}", "{a}ning markazi"],
    ["northern Mid-Atlantic Ridge", "Oʻrta Atlantika tizmasining shimoli"], ["southern Mid-Atlantic Ridge", "Oʻrta Atlantika tizmasining janubi"],
    // GDACS
    ["Forest fires in {a}", "Oʻrmon yongʻinlari: {a}"], ["Flood in {a}", "Toshqin: {a}"], ["Floods in {a}", "Toshqinlar: {a}"], ["Drought in {a}", "Qurgʻoqchilik: {a}"], ["Earthquake in {a}", "Zilzila: {a}"], ["Eruption {a}", "Otilish: {a}"], ["Volcanic eruption in {a}", "Vulqon otilishi: {a}"],
    ["Green impact for forestfire in {n} ha", "Yongʻin maydoni {n} ga, taʼsiri past"], ["Orange impact for forestfire in {n} ha", "Yongʻin maydoni {n} ga, taʼsiri oʻrtacha"], ["Red impact for forestfire in {n} ha", "Yongʻin maydoni {n} ga, taʼsiri katta"],
    ["{a} impact for agricultural drought in {n} km2", "Qurgʻoqchilik maydoni {n} km²"], ["Magnitude {n}M, Depth:{n2}km", "Magnituda {n}, chuqurligi {n2} km"], ["Magnitude {n}", "Magnituda {n}"],
    ["{a} (maximum wind speed of {n} km/h)", "{a}, shamol {n} km/soat gacha"], ["Hurricane/Typhoon > {n} mph", "Dovul yoki tayfun"], ["Violent Storm", "Kuchli boʻron"],
    // NHC and EONET
    ["Tropical Cyclone {a}", "{a} tropik sikloni"], ["Post-tropical cyclone {a}", "{a} sobiq tropik sikloni"], ["Potential tropical cyclone {a}", "{a} ehtimoliy tropik sikloni"], ["Subtropical storm {a}", "{a} subtropik boʻroni"], ["Subtropical depression {a}", "{a} subtropik depressiyasi"], ["Tropical Storm {a}", "{a} tropik boʻroni"], ["Tropical Depression {a}", "{a} tropik depressiyasi"], ["Super Typhoon {a}", "{a} supertayfuni"], ["Hurricane {a}", "{a} dovuli"], ["Typhoon {a}", "{a} tayfuni"],
    ["Iceberg {a}", "{a} aysbergi"], ["Prescribed Fire {a}", "Rejali yoqish: {a}"], ["Wildfire {a}", "Yongʻin: {a}"], ["{a} Wildfire", "Yongʻin: {a}"], ["{a} Wildfire, {b}", "Yongʻin: {a}, {b}"], ["{a} Volcano, {b}", "{a} vulqoni, {b}"], ["Landslide in {a}", "Koʻchki: {a}"],
    ["{n} acres", "{n} akr"], ["{n} NM^2", "{n} kv. dengiz mili"], ["{n} kts", "{n} uzel"], ["{n} kt sustained wind", "doimiy shamol {n} uzel"], ["{n} hectare", "{n} ga"],
    // Our server
    ["The data provider did not respond ({e}).", "Maʼlumot manbasi javob bermadi ({e})."], ["Could not connect", "ulanib boʻlmadi"], ["The server answered {n}.", "Server javobi: {n}."], ["the service answered {n}", "xizmat javobi: {n}"], ["the key was not accepted", "kalit qabul qilinmadi"], ["no key is set", "kalit kiritilmagan"],
    ["Forecast step +{n} h", "Prognoz qadami +{n} soat"], ["Strongest {n} of {n2} detections. Includes gas flares and volcanoes", "{n2} ta aniqlashdan eng kuchli {n} tasi. Gaz mashʼalalari va vulqonlar ham kiradi"], ["{a} has no data for that time.", "{a}: bu vaqt uchun maʼlumot yoʻq."], ["{a} starts on {b}.", "{a}: {b} dan boshlanadi."], ["Not answering: {a}", "Javob bermayapti: {a}"],
    ["User already registered", "Bu pochta bilan hisob allaqachon ochilgan."], ["Password should be at least {n} characters.", "Parol kamida {n} belgidan iborat boʻlsin."], ["Unable to validate email address: invalid format", "Pochta manzili notoʻgʻri yozilgan."], ["email rate limit exceeded", "Hozir juda koʻp xat yuborildi. Keyinroq urinib koʻring."],
    ["{a}?", "{a}?"],
    // Official names of countries
    ["United States of America", "Amerika Qoʻshma Shtatlari"], ["United Kingdom of Great Britain and Northern Ireland", "Buyuk Britaniya va Shimoliy Irlandiya Birlashgan Qirolligi"], ["Russian Federation", "Rossiya Federatsiyasi"], ["French Republic", "Fransiya Respublikasi"], ["Italian Republic", "Italiya Respublikasi"], ["Portuguese Republic", "Portugaliya Respublikasi"], ["Hellenic Republic", "Gretsiya Respublikasi"], ["Slovak Republic", "Slovakiya Respublikasi"], ["Lebanese Republic", "Livan Respublikasi"], ["Argentine Republic", "Argentina Respublikasi"], ["Gabonese Republic", "Gabon Respublikasi"], ["Togolese Republic", "Togo Respublikasi"], ["Dominican Republic", "Dominikana Respublikasi"], ["Kyrgyz Republic", "Qirgʻiz Respublikasi"], ["Swiss Confederation", "Shveysariya Konfederatsiyasi"], ["United Mexican States", "Meksika Qoʻshma Shtatlari"], ["Syrian Arab Republic", "Suriya Arab Respublikasi"], ["Arab Republic of Egypt", "Misr Arab Respublikasi"], ["Hashemite Kingdom of Jordan", "Iordaniya Hoshimiylar Qirolligi"], ["State of the Vatican City", "Vatikan shahar-davlati"], ["Lao People's Democratic Republic", "Laos Xalq Demokratik Respublikasi"], ["Democratic People's Republic of Korea", "Koreya Xalq Demokratik Respublikasi"], ["Plurinational State of Bolivia", "Boliviya Koʻpmillatli Davlati"],
    ["Islamic Republic of {a}", "{a} Islom Respublikasi"], ["Federal Republic of {a}", "{a} Federativ Respublikasi"], ["Federal Democratic Republic of {a}", "{a} Federativ Demokratik Respublikasi"], ["Democratic Socialist Republic of {a}", "{a} Demokratik Sotsialistik Respublikasi"], ["People's Democratic Republic of {a}", "{a} Xalq Demokratik Respublikasi"], ["People's Republic of {a}", "{a} Xalq Respublikasi"], ["Democratic Republic of the {a}", "{a} Demokratik Respublikasi"], ["Democratic Republic of {a}", "{a} Demokratik Respublikasi"], ["Socialist Republic of {a}", "{a} Sotsialistik Respublikasi"], ["Bolivarian Republic of {a}", "{a} Bolivar Respublikasi"], ["United Republic of {a}", "{a} Birlashgan Respublikasi"], ["Oriental Republic of {a}", "{a} Sharqiy Respublikasi"], ["Republic of the {a}", "{a} Respublikasi"], ["Republic of {a}", "{a} Respublikasi"],
    ["Kingdom of the {a}", "{a} Qirolligi"], ["Kingdom of {a}", "{a} Qirolligi"], ["Grand Duchy of {a}", "{a} Buyuk Gersogligi"], ["Principality of {a}", "{a} Knyazligi"], ["Sultanate of {a}", "{a} Sultonligi"], ["Independent State of {a}", "{a} Mustaqil Davlati"], ["State of {a}", "{a} Davlati"], ["Commonwealth of the {a}", "{a} Hamdoʻstligi"], ["Commonwealth of {a}", "{a} Hamdoʻstligi"], ["Territory of {a}", "{a} hududi"], ["Federation of {a}", "{a} Federatsiyasi"], ["Union of the {a}", "{a} Ittifoqi"],
  ],
};
export default uz;
