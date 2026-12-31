/** Names the part of the world in the middle of the window. */

type Place = readonly [name: string, lat: number, lon: number]

const PLACES: readonly Place[] = [
  ['Western Europe', 47, 3], ['the British Isles', 54, -4], ['Spain and Portugal', 40, -4], ['Italy', 43, 12.5],
  ['Scandinavia', 62, 15], ['Eastern Europe', 50, 26], ['Greece and the Aegean', 38.5, 24], ['Turkey', 39, 35],
  ['the Black Sea', 43.5, 34], ['the Mediterranean', 34.5, 18], ['the Mediterranean', 38, 6], ['western Russia', 57, 42],
  ['the Caspian Sea', 42, 51], ['Siberia', 61, 80], ['Siberia', 61, 110], ['eastern Siberia', 60, 140], ['Kazakhstan', 48, 67],
  ['Morocco and Algeria', 32, -3], ['the Sahara', 23, 0], ['the Sahara', 23, 15], ['Egypt and the Nile', 27, 30],
  ['Sudan', 15, 30], ['the Red Sea', 20, 38.5], ['the Arabian Peninsula', 24, 46], ['West Africa', 10, -5],
  ['Nigeria and Cameroon', 8, 9], ['the Congo Basin', -2, 22], ['the Horn of Africa', 8, 44], ['East Africa', -4, 36],
  ['southern Africa', -22, 24], ['South Africa', -31, 23], ['Madagascar', -19, 47], ['Iran', 33, 54], ['the Persian Gulf', 27, 51.5],
  ['Afghanistan and Pakistan', 32, 68], ['India', 22, 79], ['southern India', 13, 77.5], ['the Himalayas', 29, 86], ['the Tibetan Plateau', 34, 88],
  ['the Bay of Bengal', 14, 88], ['the Arabian Sea', 15, 63], ['Mongolia', 47, 104], ['western China', 40, 85], ['eastern China', 31, 113],
  ['northern China', 39, 112], ['Korea', 37, 127.5], ['Japan', 36.5, 138.5], ['Southeast Asia', 16, 102], ['the South China Sea', 13, 114],
  ['the Philippines', 13, 122], ['Borneo', 1, 114], ['Sumatra and Java', -4, 104], ['New Guinea', -6, 142], ['western Australia', -25, 121],
  ['eastern Australia', -26, 145], ['southern Australia', -34, 139], ['the Tasman Sea', -39, 159], ['New Zealand', -42, 173],
  ['Alaska', 63, -152], ['the Bering Sea', 57, -178], ['western Canada', 55, -118], ['central Canada', 54, -98], ['Hudson Bay', 59, -85],
  ['Quebec', 52, -72], ['Greenland', 65, -42], ['Iceland', 64.5, -18], ['the Pacific Northwest', 46, -121], ['California', 37, -120],
  ['the Rocky Mountains', 41, -109], ['the Great Plains', 41, -99], ['the Great Lakes', 45, -85], ['the American South', 33, -87],
  ['the East Coast', 40, -76], ['Texas', 31, -99], ['Florida', 28, -81.5], ['the Gulf of Mexico', 25, -90], ['Mexico', 22, -102],
  ['Central America', 13, -87], ['the Caribbean', 17, -72], ['Colombia and Venezuela', 6, -70], ['the Amazon', -5, -62], ['eastern Brazil', -11, -43],
  ['Peru and the Andes', -12, -74], ['southern Brazil', -25, -51], ['Argentina', -35, -65], ['Patagonia', -47, -70], ['Chile', -30, -71],
  ['the North Atlantic', 45, -35], ['the North Atlantic', 32, -45], ['the North Atlantic', 52, -25], ['the central Atlantic', 12, -35],
  ['the central Atlantic', 0, -20], ['the South Atlantic', -20, -15], ['the South Atlantic', -38, -20], ['the South Atlantic', -42, -45], ['the South Atlantic', -40, 5],
  ['the Indian Ocean', -8, 75], ['the Indian Ocean', -25, 75], ['the Indian Ocean', -20, 95], ['the Indian Ocean', -5, 60], ['the southern Indian Ocean', -42, 60], ['the southern Indian Ocean', -43, 95],
  ['the North Pacific', 42, 165], ['the North Pacific', 40, -165], ['the North Pacific', 42, -140], ['the North Pacific', 24, 150], ['Hawaii and the Pacific', 21, -158], ['the North Pacific', 25, -135],
  ['the central Pacific', 5, 165], ['the central Pacific', 3, -170], ['the central Pacific', 5, -140], ['the central Pacific', 5, -110], ['the South Pacific', -20, -175], ['the South Pacific', -20, -145],
  ['the South Pacific', -22, -110], ['the South Pacific', -25, -88], ['the South Pacific', -42, -150], ['the South Pacific', -45, -115], ['the South Pacific', -45, -88], ['the Southern Ocean', -57, 20], ['the Southern Ocean', -57, 110], ['the Southern Ocean', -57, -130], ['the Southern Ocean', -57, -30],
]

const RAD = Math.PI / 180

export function placeName(lat: number, lon: number): string {
  let best = 'Earth'
  let closest = -2
  for (const [name, plat, plon] of PLACES) {
    const c = Math.sin(lat * RAD) * Math.sin(plat * RAD) + Math.cos(lat * RAD) * Math.cos(plat * RAD) * Math.cos((lon - plon) * RAD)
    if (c > closest) {
      closest = c
      best = name
    }
  }
  return best
}
