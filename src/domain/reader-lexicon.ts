import { lemmaKey } from "./reading.ts";

// Authored for Vokai. These short glosses are deliberately labelled as preliminary.
const glosses: Record<string, string> = {
  hesitate: "dudar, vacilar",
  hesitated: "dudar, vacilar",
  warehouse: "almacén",
  supplies: "suministros",
  supply: "suministro; suministrar",
  threshold: "umbral",
  recover: "recuperar",
  recovered: "recuperar",
  objection: "objeción",
  route: "ruta",
  troops: "tropas",
  shortage: "escasez",
  abundant: "abundante",
  concern: "preocupación",
  doubtful: "dudoso",
  equipment: "equipo",
  reluctant: "reacio",
  whispered: "susurrar",
  whisper: "susurrar",
  keep: "guardar; mantener",
  kept: "guardar; mantener",
  leave: "dejar; marcharse",
  struggle: "luchar; esforzarse",
  "take down": "derribar",
  "took down": "derribar",
  "give up": "rendirse; abandonar",
  "gave up": "rendirse; abandonar",
  "break into": "entrar por la fuerza",
  "broke into": "entrar por la fuerza",
  "look after": "cuidar",
  "make out": "distinguir; entender",
  "set off": "ponerse en camino; activar",
  "head for": "dirigirse a",
  "back up": "respaldar; retroceder",
};

export function preliminaryGloss(form: string) {
  return glosses[lemmaKey(form)];
}
