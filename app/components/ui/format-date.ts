/**
 * Dates rendered by both the server and the browser must format identically,
 * so every formatter pins the locale and the zone instead of using the host's.
 */
const ZONE = "America/Lima";

const day = new Intl.DateTimeFormat("es-PE", {
  dateStyle: "medium",
  timeZone: ZONE,
});
const dayAndTime = new Intl.DateTimeFormat("es-PE", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: ZONE,
});

export const formatDay = (value: string | number | Date) =>
  day.format(new Date(value));

export const formatDateTime = (value: string | number | Date) =>
  dayAndTime.format(new Date(value));
