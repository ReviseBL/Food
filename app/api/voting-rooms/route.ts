import { cleanupExpiredVotingRooms, getD1 } from "../../../db";

type CreateRoomPayload = {
  location?: string;
  coordinates?: { lat?: number; lon?: number } | null;
  radiusKm?: number;
};

const ROOM_LIFETIME_MS = 48 * 60 * 60 * 1000;

function createRoomId() {
  return crypto.randomUUID().replaceAll("-", "").slice(0, 20);
}

export async function POST(request: Request) {
  try {
    const payload = await request.json() as CreateRoomPayload;
    const location = payload.location?.trim() ?? "";
    const radiusKm = [1, 3, 5, 10].includes(Number(payload.radiusKm)) ? Number(payload.radiusKm) : 3;
    const lat = Number(payload.coordinates?.lat);
    const lon = Number(payload.coordinates?.lon);

    if (location.length < 3 || location.length > 300) {
      return Response.json({ error: "Wpisz poprawny adres lub nazwę miejsca." }, { status: 400 });
    }

    await cleanupExpiredVotingRooms();
    const d1 = await getD1();
    const id = createRoomId();
    const createdAt = Date.now();
    const expiresAt = createdAt + ROOM_LIFETIME_MS;

    await d1.prepare(`INSERT INTO voting_rooms
      (id, location, latitude, longitude, radius_km, created_at, expires_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)`)
      .bind(
        id,
        location,
        Number.isFinite(lat) ? lat : null,
        Number.isFinite(lon) ? lon : null,
        radiusKm,
        createdAt,
        expiresAt,
      )
      .run();

    return Response.json({ roomId: id, expiresAt }, { status: 201 });
  } catch {
    return Response.json({ error: "Nie udało się utworzyć głosowania. Spróbuj ponownie." }, { status: 500 });
  }
}
