import { cleanupExpiredVotingRooms, getD1 } from "../../../../db";

const CUISINES = ["pizza", "american", "italian", "mexican", "kebab", "asian", "japanese", "vietnamese", "indian", "georgian", "polish", "vege"] as const;
type CuisineId = typeof CUISINES[number];
type RoomRow = { id: string; location: string; latitude: number | null; longitude: number | null; radius_km: number; created_at: number; expires_at: number };
type VoteRow = { participant_id: string; participant_name: string; first_choice: CuisineId; second_choice: CuisineId | null; updated_at: number };

export async function GET(request: Request, context: { params: Promise<{ roomId: string }> }) {
  try {
    const { roomId } = await context.params;
    await cleanupExpiredVotingRooms();
    const d1 = await getD1();
    const room = await d1.prepare(`SELECT id, location, latitude, longitude, radius_km, created_at, expires_at
      FROM voting_rooms WHERE id = ?`).bind(roomId).first<RoomRow>();

    if (!room) {
      return Response.json({ error: "To głosowanie nie istnieje albo już wygasło." }, { status: 404 });
    }

    const voteResult = await d1.prepare(`SELECT participant_id, participant_name, first_choice, second_choice, updated_at
      FROM voting_votes WHERE room_id = ? ORDER BY updated_at ASC`).bind(roomId).all<VoteRow>();
    const votes = voteResult.results ?? [];
    const ranking = CUISINES.map((cuisine) => {
      const firstVotes = votes.filter((vote) => vote.first_choice === cuisine).length;
      const secondVotes = votes.filter((vote) => vote.second_choice === cuisine).length;
      return { cuisine, score: firstVotes * 2 + secondVotes, firstVotes, secondVotes };
    }).sort((a, b) => b.score - a.score || b.firstVotes - a.firstVotes || CUISINES.indexOf(a.cuisine) - CUISINES.indexOf(b.cuisine));
    const topScore = ranking[0]?.score ?? 0;
    const leaders = topScore > 0 ? ranking.filter((item) => item.score === topScore).map((item) => item.cuisine) : [];
    const participantId = new URL(request.url).searchParams.get("participantId");
    const ownVote = participantId ? votes.find((vote) => vote.participant_id === participantId) ?? null : null;

    return Response.json({
      room: {
        id: room.id,
        location: room.location,
        coordinates: room.latitude !== null && room.longitude !== null ? { lat: room.latitude, lon: room.longitude } : null,
        radiusKm: room.radius_km,
        createdAt: room.created_at,
        expiresAt: room.expires_at,
      },
      votesCount: votes.length,
      participantNames: votes.map((vote) => vote.participant_name),
      ranking,
      leaders,
      ownVote: ownVote ? {
        participantName: ownVote.participant_name,
        firstChoice: ownVote.first_choice,
        secondChoice: ownVote.second_choice,
      } : null,
    }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return Response.json({ error: "Nie udało się pobrać wyników głosowania." }, { status: 500 });
  }
}
