const labels = {
  review: ["repaso", "repasos"],
  day: ["día", "días"],
  new: ["nueva", "nuevas"],
  studied: ["tarjeta nueva estudiada", "tarjetas nuevas estudiadas"],
} as const;

export function studyCount(count: number, unit: keyof typeof labels) {
  return `${count} ${labels[unit][count === 1 ? 0 : 1]}`;
}
