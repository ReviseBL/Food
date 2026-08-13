import { drizzle } from "drizzle-orm/d1";
import * as schema from "./schema";

export async function getDb() {
  const { env } = await import("cloudflare:workers");
  if (!env.DB) {
    throw new Error(
      "Cloudflare D1 binding `DB` is unavailable. Set the `d1` field in .openai/hosting.json to `DB` or let your control plane inject the real binding values before using the database."
    );
  }

  return drizzle(env.DB, { schema });
}

export function getD1() {
  return import("cloudflare:workers").then(({ env }) => {
  if (!env.DB) {
    throw new Error("Cloudflare D1 binding `DB` is unavailable.");
  }
  return env.DB;
  });
}

let votingSchemaReady: Promise<void> | null = null;

export function ensureVotingSchema() {
  if (!votingSchemaReady) {
    votingSchemaReady = getD1().then((d1) => d1.batch([
      d1.prepare(`CREATE TABLE IF NOT EXISTS voting_rooms (
        id TEXT PRIMARY KEY NOT NULL,
        location TEXT NOT NULL,
        latitude REAL,
        longitude REAL,
        radius_km INTEGER NOT NULL,
        created_at INTEGER NOT NULL,
        expires_at INTEGER NOT NULL
      )`),
      d1.prepare(`CREATE TABLE IF NOT EXISTS voting_votes (
        id TEXT PRIMARY KEY NOT NULL,
        room_id TEXT NOT NULL,
        participant_id TEXT NOT NULL,
        participant_name TEXT NOT NULL,
        first_choice TEXT NOT NULL,
        second_choice TEXT,
        updated_at INTEGER NOT NULL,
        FOREIGN KEY (room_id) REFERENCES voting_rooms(id) ON DELETE CASCADE,
        UNIQUE (room_id, participant_id)
      )`),
      d1.prepare("CREATE INDEX IF NOT EXISTS voting_rooms_expires_idx ON voting_rooms (expires_at)"),
      d1.prepare("CREATE UNIQUE INDEX IF NOT EXISTS voting_votes_room_participant_idx ON voting_votes (room_id, participant_id)"),
    ])).then(() => undefined).catch((error) => {
      votingSchemaReady = null;
      throw error;
    });
  }
  return votingSchemaReady;
}

export async function cleanupExpiredVotingRooms(now = Date.now()) {
  await ensureVotingSchema();
  const d1 = await getD1();
  await d1.batch([
    d1.prepare("DELETE FROM voting_votes WHERE room_id IN (SELECT id FROM voting_rooms WHERE expires_at <= ?)").bind(now),
    d1.prepare("DELETE FROM voting_rooms WHERE expires_at <= ?").bind(now),
  ]);
}
