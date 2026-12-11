import Image from "next/image";

export const worlds = [
  {
    id: "tejados",
    name: "Fantasía",
    title: "La ciudad sobre los tejados",
    image: "Tejados de Rothenburg",
    term: "rooftop",
    meaning: "azotea, tejado",
    quote: "The cat leapt onto the rooftop.",
  },
  {
    id: "historia",
    name: "Historia",
    title: "Al otro lado de la niebla",
    image: "Columna en un camino cerca de Verdún, 1918",
    term: "reinforcements",
    meaning: "refuerzos",
    quote: "The reinforcements arrived at dawn.",
  },
  {
    id: "travesia",
    name: "Aventura",
    title: "El camino de vuelta",
    image: "Vehículo Renault FT en un terreno de tierra",
    term: "take cover",
    meaning: "ponerse a cubierto",
    quote: "They took cover as stones fell from the ridge.",
  },
  {
    id: "engranajes",
    name: "Invención",
    title: "La hora imposible",
    image: "Grabado de un mecanismo de reloj",
    term: "wind up",
    meaning: "dar cuerda",
    quote: "She wound up the clock before leaving.",
  },
  {
    id: "abismo",
    name: "Ciencia ficción",
    title: "Cartas desde el abismo",
    image: "Medusa iluminada en aguas oscuras",
    term: "faint glow",
    meaning: "resplandor tenue",
    quote: "A faint glow appeared beyond the glass.",
  },
] as const;

type World = (typeof worlds)[number];
export type WorldId = World["id"];

export function WorldCover({
  world,
  privateEdition,
  priority = false,
  sizes,
}: {
  world: World;
  privateEdition: boolean;
  priority?: boolean;
  sizes: string;
}) {
  return (
    <span
      className="world-cover"
      data-world={world.id}
      data-private={privateEdition || undefined}
    >
      <Image
        src={
          privateEdition
            ? `/api/portada/${world.id}`
            : `/editorial/${world.id}.webp`
        }
        alt={
          privateEdition ? `Portada de referencia · ${world.name}` : world.image
        }
        fill
        sizes={sizes}
        unoptimized={privateEdition}
        preload={priority}
      />
      {!privateEdition && (
        <span className="world-cover-titling" aria-hidden="true">
          {world.title}
        </span>
      )}
    </span>
  );
}
