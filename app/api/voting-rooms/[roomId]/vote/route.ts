import { cleanupExpiredVotingRooms, getD1 } from "../../../../../db";

const CUISINES = new Set(["pizza", "american", "italian", "mexican", "kebab", "asian", "japanese", "vietnamese", "indian", "georgian", "polish", "vege"]);
type VotePayload = { participantId?: string; participantName?: string; firstChoice?: string; secondChoice?: string | null };

export async function POST(request: Request, context: { params: Promise<{ roomId: string }> }) {
  try {
    const { roomId } = await context.params;
    const payload = await request.json() as VotePayload;
    const participantId = payload.participantId?.trim() ?? "";
    const participantName = payload.participantName?.trim().replace(/\s+/g, " ") ?? "";
    const firstChoice = payload.firstChoice ?? "";
    const secondChoice = payload.secondChoice || null;

    if (participantId.length < 8 || participantId.length > 100) {
      return Response.json({ error: "Nieprawidłowy identyfikator uczestnika." }, { status: 400 });
    }
    if (participantName.length < 1 || participantName.length > 40) {
      return Response.json({ error: "Wpisz imię lub pseudonim (maksymalnie 40 znaków)." }, { status: 400 });
    }
    if (!CUISINES.has(firstChoice) || (secondChoice && !CUISINES.has(secondChoice)) || firstChoice === secondChoice) {
      return Response.json({ error: "Wybierz jedną albo dwie różne kuchnie." }, { status: 400 });
    }

    await cleanupExpiredVotingRooms();
    const d1 = await getD1();
    const room = await d1.prepare("SELECT id FROM voting_rooms WHERE id = ?").bind(roomId).first<{ id: string }>();
    if (!room) {
      return Response.json({ error: "To głosowanie nie istnieje albo już wygasło." }, { status: 404 });
    }

    await d1.prepare(`INSERT INTO voting_votes
      (id, room_id, participant_id, participant_name, first_choice, second_choice, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT (room_id, participant_id) DO UPDATE SET
        participant_name = excluded.participant_name,
        first_choice = excluded.first_choice,
        second_choice = excluded.second_choice,
        updated_at = excluded.updated_at`)
      .bind(`${roomId}:${participantId}`, roomId, participantId, participantName, firstChoice, secondChoice, Date.now())
      .run();

    return Response.json({ ok: true });
  } catch {
    return Response.json({ error: "Nie udało się zapisać głosu. Spróbuj ponownie." }, { status: 500 });
  }
}
