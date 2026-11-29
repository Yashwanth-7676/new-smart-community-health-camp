export interface EarthCampCoordinates {
  latitude: number;
  longitude: number;
}

export interface EarthCamp {
  id: string;
  name: string;
  date: string;
  coordinates: EarthCampCoordinates | null;
}

interface PublicCampRecord {
  id: string;
  title: string;
  dateLabel: string;
  isDemoPreview?: boolean;
  latitude?: unknown;
  longitude?: unknown;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isPublicCamp(value: unknown): value is PublicCampRecord {
  return (
    isRecord(value) &&
    typeof value.id === "string" &&
    typeof value.title === "string" &&
    typeof value.dateLabel === "string" &&
    (value.isDemoPreview === undefined || typeof value.isDemoPreview === "boolean") &&
    value.isDemoPreview !== true
  );
}

function readCoordinates(
  latitude: unknown,
  longitude: unknown
): EarthCampCoordinates | null {
  if (
    typeof latitude !== "number" ||
    !Number.isFinite(latitude) ||
    latitude < -90 ||
    latitude > 90 ||
    typeof longitude !== "number" ||
    !Number.isFinite(longitude) ||
    longitude < -180 ||
    longitude > 180
  ) {
    return null;
  }

  return { latitude, longitude };
}

export function normalizeEarthCamps(
  camps: readonly unknown[],
  isDemoData: boolean
): EarthCamp[] {
  if (isDemoData) return [];

  return camps.flatMap((candidate) => {
    if (!isPublicCamp(candidate)) return [];

    return [
      {
        id: candidate.id,
        name: candidate.title,
        date: candidate.dateLabel,
        coordinates: readCoordinates(candidate.latitude, candidate.longitude),
      },
    ];
  });
}
