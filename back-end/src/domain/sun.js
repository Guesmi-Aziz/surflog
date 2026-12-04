/**
 * Sunrise and sunset (NOAA simplified algorithm, about ±2 minutes), as local
 * "hh:mm" in the given time zone. Used as evidence: nobody surfs in the dark.
 */
const rad = Math.PI / 180;
const ZENITH = 90.833; // official sunrise/sunset, with refraction

function utcHour(date, lat, lon, rising) {
  const d = new Date(`${date}T00:00:00Z`);
  const n = Math.floor((d - Date.UTC(d.getUTCFullYear(), 0, 0)) / 86_400_000);
  const lngHour = lon / 15;
  const t = n + ((rising ? 6 : 18) - lngHour) / 24;
  const M = 0.9856 * t - 3.289;
  let L = M + 1.916 * Math.sin(M * rad) + 0.02 * Math.sin(2 * M * rad) + 282.634;
  L = ((L % 360) + 360) % 360;
  let RA = Math.atan(0.91764 * Math.tan(L * rad)) / rad;
  RA = ((RA % 360) + 360) % 360;
  RA += Math.floor(L / 90) * 90 - Math.floor(RA / 90) * 90;
  RA /= 15;
  const sinDec = 0.39782 * Math.sin(L * rad);
  const cosDec = Math.cos(Math.asin(sinDec));
  const cosH = (Math.cos(ZENITH * rad) - sinDec * Math.sin(lat * rad)) / (cosDec * Math.cos(lat * rad));
  if (cosH > 1 || cosH < -1) return null; // polar day or night
  const H = (rising ? 360 - Math.acos(cosH) / rad : Math.acos(cosH) / rad) / 15;
  const T = H + RA - 0.06571 * t - 6.622;
  return (((T - lngHour) % 24) + 24) % 24;
}

function toLocal(date, hourUtc, timeZone) {
  if (hourUtc === null) return null;
  const ms = Date.parse(`${date}T00:00:00Z`) + Math.round(hourUtc * 60) * 60_000;
  return new Intl.DateTimeFormat('fr-FR', { timeZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(ms));
}

export function daylight(date, lat, lon, timeZone = 'Europe/Paris') {
  return {
    sunrise: toLocal(date, utcHour(date, lat, lon, true), timeZone),
    sunset: toLocal(date, utcHour(date, lat, lon, false), timeZone),
  };
}
