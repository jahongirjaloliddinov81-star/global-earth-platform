import type { Lang } from "@/lib/store";

// English is the reference: every other language must have exactly these keys, checked by the compiler.
const en = {
  explore: "Explore", weather: "Weather", atmosphere: "Atmosphere", oceans: "Oceans", geology: "Geology", hydrology: "Hydrology",
  cryosphere: "Cryosphere", climate: "Climate", disasters: "Disasters", satellite: "Satellite", "space-weather": "Space weather",
  "time-machine": "Time machine", "data-center": "Data center", settings: "Settings",
  searchPlaceholder: "Search anything: city, district, street, school, shop", searchMore: "Not here? Search the whole map", noResults: "Nothing found. Try another spelling or enter coordinates like 41.3, 69.2.",
  recent: "Recent", saved: "Saved places", layers: "Layers", map: "Map", view: "View", globe: "Globe", flat: "Flat", overlays: "Show on the map",
  marble: "Earth", satelliteMap: "Daily satellite", terrain: "Terrain", topographic: "Topographic", political: "Political", physical: "Physical", night: "Night lights", scientific: "Plain",
  borders: "Borders", labels: "Names", relief: "Raised terrain", buildings: "3D buildings (tilted view)", roads: "Roads", tilt: "Tilt the view", rivers: "Rivers and lakes", daynight: "Day and night", graticule: "Grid, tropics and polar circles", glaciers: "Glaciers",
  plates: "Plate boundaries", quakes: "Earthquakes", volcanoes: "Volcanoes", events: "Disaster alerts", fires: "Active fires",
  now: "Now", play: "Play", pause: "Pause", back: "Back", forward: "Forward", speed: "Speed", noLayer: "No layer", opacity: "Opacity",
  share: "Copy link to this view", copied: "Link copied", fullscreen: "Full screen", zoomIn: "Zoom in", zoomOut: "Zoom out", reset: "Show the whole Earth",
  menu: "Menu", close: "Close", savePlace: "Save place", unsavePlace: "Remove from saved", alerts: "Alerts", sources: "Data sources", loading: "Loading", retry: "Try again",
  skip: "Skip to the information panel", particles: "Flow animation", density: "Density", trail: "Trail length",
};
export type Key = keyof typeof en;

const ru: Record<Key, string> = {
  explore: "Обзор", weather: "Погода", atmosphere: "Атмосфера", oceans: "Океаны", geology: "Геология", hydrology: "Гидрология",
  cryosphere: "Криосфера", climate: "Климат", disasters: "Бедствия", satellite: "Спутники", "space-weather": "Космическая погода",
  "time-machine": "Машина времени", "data-center": "Центр данных", settings: "Настройки",
  searchPlaceholder: "Поиск: город, район, улица, школа, магазин", searchMore: "Нет в списке? Искать по всей карте", noResults: "Ничего не найдено. Измените запрос или введите координаты, например 41.3, 69.2.",
  recent: "Недавние", saved: "Сохранённые места", layers: "Слои", map: "Карта", view: "Вид", globe: "Глобус", flat: "Плоская", overlays: "Показать на карте",
  marble: "Земля", satelliteMap: "Снимок за день", terrain: "Рельеф", topographic: "Топографическая", political: "Политическая", physical: "Физическая", night: "Ночные огни", scientific: "Простая",
  borders: "Границы", labels: "Названия", relief: "Объёмный рельеф", buildings: "3D-здания (при наклоне)", roads: "Дороги", tilt: "Наклонить вид", rivers: "Реки и озёра", daynight: "День и ночь", graticule: "Сетка, тропики и полярные круги", glaciers: "Ледники",
  plates: "Границы плит", quakes: "Землетрясения", volcanoes: "Вулканы", events: "Предупреждения о бедствиях", fires: "Действующие пожары",
  now: "Сейчас", play: "Пуск", pause: "Пауза", back: "Назад", forward: "Вперёд", speed: "Скорость", noLayer: "Без слоя", opacity: "Непрозрачность",
  share: "Скопировать ссылку на этот вид", copied: "Ссылка скопирована", fullscreen: "Во весь экран", zoomIn: "Приблизить", zoomOut: "Отдалить", reset: "Показать всю Землю",
  menu: "Меню", close: "Закрыть", savePlace: "Сохранить место", unsavePlace: "Убрать из сохранённых", alerts: "Предупреждения", sources: "Источники данных", loading: "Загрузка", retry: "Повторить",
  skip: "Перейти к панели сведений", particles: "Анимация потоков", density: "Плотность", trail: "Длина следа",
};

const uz: Record<Key, string> = {
  explore: "Kashf etish", weather: "Ob-havo", atmosphere: "Atmosfera", oceans: "Okeanlar", geology: "Geologiya", hydrology: "Gidrologiya",
  cryosphere: "Kriosfera", climate: "Iqlim", disasters: "Ofatlar", satellite: "Sunʼiy yoʻldosh", "space-weather": "Kosmik ob-havo",
  "time-machine": "Vaqt mashinasi", "data-center": "Maʼlumotlar markazi", settings: "Sozlamalar",
  searchPlaceholder: "Qidiring: shahar, tuman, koʻcha, maktab, doʻkon", searchMore: "Roʻyxatda yoʻqmi? Butun xaritadan qidirish", noResults: "Hech narsa topilmadi. Boshqacha yozing yoki 41.3, 69.2 kabi koordinata kiriting.",
  recent: "Soʻnggi", saved: "Saqlangan joylar", layers: "Qatlamlar", map: "Xarita", view: "Koʻrinish", globe: "Globus", flat: "Yassi", overlays: "Xaritada koʻrsatish",
  marble: "Yer", satelliteMap: "Kunlik surat", terrain: "Relyef", topographic: "Topografik", political: "Siyosiy", physical: "Tabiiy", night: "Tungi chiroqlar", scientific: "Oddiy",
  borders: "Chegaralar", labels: "Nomlar", relief: "Boʻrtma relyef", buildings: "3D binolar (qiya koʻrinishda)", roads: "Yoʻllar", tilt: "Koʻrinishni qiyalatish", rivers: "Daryo va koʻllar", daynight: "Kun va tun", graticule: "Toʻr, tropiklar va qutb doiralari", glaciers: "Muzliklar",
  plates: "Plita chegaralari", quakes: "Zilzilalar", volcanoes: "Vulqonlar", events: "Ofat ogohlantirishlari", fires: "Faol yongʻinlar",
  now: "Hozir", play: "Ijro", pause: "Pauza", back: "Orqaga", forward: "Oldinga", speed: "Tezlik", noLayer: "Qatlamsiz", opacity: "Shaffofmaslik",
  share: "Shu koʻrinish havolasini nusxalash", copied: "Havola nusxalandi", fullscreen: "Toʻliq ekran", zoomIn: "Yaqinlashtirish", zoomOut: "Uzoqlashtirish", reset: "Butun Yerni koʻrsatish",
  menu: "Menyu", close: "Yopish", savePlace: "Joyni saqlash", unsavePlace: "Saqlanganlardan olib tashlash", alerts: "Ogohlantirishlar", sources: "Maʼlumot manbalari", loading: "Yuklanmoqda", retry: "Qayta urinish",
  skip: "Maʼlumot paneliga oʻtish", particles: "Oqim animatsiyasi", density: "Zichlik", trail: "Iz uzunligi",
};

export const DICTIONARIES: Record<Lang, Record<Key, string>> = { en, ru, uz };
export const LANGUAGES: { id: Lang; name: string }[] = [{ id: "en", name: "English" }, { id: "uz", name: "Oʻzbekcha" }, { id: "ru", name: "Русский" }];
